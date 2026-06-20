import * as net from 'net';
import * as fs from 'fs';
import * as path from 'path';
import { EventEmitter } from 'events';
import { Device, FileInfo, TransferTask, AppSettings, ChunkInfo, TransferRequest, TransferProgress, ResumeOffer, ResumeConfirm } from '../../shared/types';
import { MESSAGE_TYPES, MAX_RETRIES, TRANSFER_TIMEOUT, REQUEST_TIMEOUT } from '../../shared/constants';
import {
  generateId,
  getFileInfo,
  ensureDir,
  fileExists,
  getTempFilePath,
  deleteFile,
  getProgressFilePath,
  saveTransferProgress,
  loadTransferProgress,
  deleteTransferProgress,
  getCompletedChunks,
  canResumeTransfer,
} from '../../shared/utils';
import {
  generateAESKey,
  encryptWithPublicKey,
  decryptWithPrivateKey,
  encryptAES,
  decryptAES,
  computeFileHash,
  computeChunkHash,
} from '../../shared/crypto';

interface PendingRequest {
  task: TransferTask;
  timer: NodeJS.Timeout;
  encryptionKey: string;
  resumeNegotiating?: boolean;
  canResume?: boolean;
}

interface TransferSession {
  taskId: string;
  socket: net.Socket;
  task: TransferTask;
  fileStream?: fs.WriteStream | fs.ReadStream;
  fileDescriptor?: number;
  currentChunk: number;
  totalChunks: number;
  completedChunks: Set<number>;
  timer: NodeJS.Timeout;
  isPaused: boolean;
  encryptionKey: string;
  startTime: number;
  lastTransferredBytes: number;
  isResuming: boolean;
  resumeNegotiated: boolean;
  progressFilePath: string;
  filePath: string;
}

export class TransferService extends EventEmitter {
  private server: net.Server | null = null;
  private settings: AppSettings;
  private privateKey: string;
  private publicKey: string;
  private tasks: Map<string, TransferTask> = new Map();
  private pendingRequests: Map<string, PendingRequest> = new Map();
  private sessions: Map<string, TransferSession> = new Map();
  private activeTransfers: Set<string> = new Set();
  private resumeInfo: Map<string, { bytes: number; chunks: Set<number> }> = new Map();

  constructor(settings: AppSettings, privateKey: string, publicKey: string) {
    super();
    this.settings = settings;
    this.privateKey = privateKey;
    this.publicKey = publicKey;
  }

  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.server = net.createServer(this.handleConnection.bind(this));

        this.server.on('error', (err) => {
          this.emit('error', err);
        });

        this.server.listen(this.settings.transferPort, '0.0.0.0', () => {
          resolve();
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async stop(): Promise<void> {
    for (const session of this.sessions.values()) {
      this.cleanupSession(session.taskId);
    }

    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timer);
    }

    this.pendingRequests.clear();
    this.activeTransfers.clear();

    if (this.server) {
      return new Promise((resolve) => {
        this.server!.close(() => {
          this.server = null;
          resolve();
        });
      });
    }
  }

  async sendFile(filePath: string, targetDevice: Device): Promise<TransferTask> {
    const fileInfo = await getFileInfo(filePath);

    const task: TransferTask = {
      id: generateId(),
      type: 'send',
      file: fileInfo,
      targetDevice,
      status: 'waiting',
      progress: 0,
      transferredBytes: 0,
      totalBytes: fileInfo.size,
      speed: 0,
    };

    const encryptionKey = generateAESKey();
    this.tasks.set(task.id, task);
    this.emit('transfer-updated', task);

    const encryptedKey = this.settings.encryptionEnabled
      ? encryptWithPublicKey(encryptionKey, targetDevice.publicKey)
      : encryptionKey;

    const requestMessage = {
      type: MESSAGE_TYPES.TRANSFER_REQUEST,
      data: {
        taskId: task.id,
        file: fileInfo,
        encryptionKey: encryptedKey,
        encryptionEnabled: this.settings.encryptionEnabled,
        encryptionAlgorithm: this.settings.encryptionAlgorithm,
        chunkSize: this.settings.chunkSize,
      },
      timestamp: Date.now(),
    };

    const socket = net.createConnection(targetDevice.port, targetDevice.ip, () => {
      socket.write(JSON.stringify(requestMessage) + '\n');
    });

    socket.on('data', (data) => {
      this.handleResponse(task.id, data.toString(), socket, encryptionKey);
    });

    socket.on('error', (err) => {
      this.updateTaskStatus(task.id, 'failed', err.message);
      socket.destroy();
    });

    socket.on('close', () => {
      if (!this.sessions.has(task.id) && !this.pendingRequests.has(task.id)) {
        // Connection closed before completion
      }
    });

    const timer = setTimeout(() => {
      if (this.pendingRequests.has(task.id)) {
        this.pendingRequests.delete(task.id);
        this.updateTaskStatus(task.id, 'failed', 'Request timeout');
        socket.destroy();
      }
    }, REQUEST_TIMEOUT);

    this.pendingRequests.set(task.id, { task, timer, encryptionKey });

    return task;
  }

  async broadcastFile(filePath: string, devices: Device[]): Promise<TransferTask[]> {
    const tasks: TransferTask[] = [];
    for (const device of devices) {
      try {
        const task = await this.sendFile(filePath, device);
        tasks.push(task);
      } catch (err) {
        // Ignore failed broadcasts for individual devices
      }
    }
    return tasks;
  }

  async acceptTransfer(taskId: string): Promise<void> {
    const pending = this.pendingRequests.get(taskId);
    if (!pending) {
      const session = this.sessions.get(taskId);
      if (session) {
        session.isPaused = false;
        this.processNextChunk(taskId);
      }
      return;
    }

    clearTimeout(pending.timer);
    this.pendingRequests.delete(taskId);

    const task = pending.task;
    task.status = 'transferring';
    task.startTime = Date.now();
    this.emit('transfer-updated', task);

    const socket = net.createConnection(task.targetDevice.port, task.targetDevice.ip, () => {
      const acceptMessage = {
        type: MESSAGE_TYPES.TRANSFER_ACCEPT,
        data: { taskId },
        timestamp: Date.now(),
      };
      socket.write(JSON.stringify(acceptMessage) + '\n');
    });

    this.createReceiveSession(task, socket, pending.encryptionKey);
  }

  async rejectTransfer(taskId: string, reason?: string): Promise<void> {
    const pending = this.pendingRequests.get(taskId);
    if (pending) {
      clearTimeout(pending.timer);
      this.pendingRequests.delete(taskId);
      this.updateTaskStatus(taskId, 'rejected', reason);
    }
  }

  async pauseTransfer(taskId: string): Promise<void> {
    const session = this.sessions.get(taskId);
    if (session) {
      session.isPaused = true;
      const task = this.tasks.get(taskId);
      if (task) {
        task.status = 'paused';
        this.emit('transfer-updated', task);
      }
    }
  }

  async pauseAllTransfers(): Promise<void> {
    const tasks = this.getTasks();
    for (const task of tasks) {
      if (task.status === 'transferring') {
        await this.pauseTransfer(task.id);
      }
    }
  }

  async resumeTransfer(taskId: string): Promise<void> {
    const session = this.sessions.get(taskId);
    if (session) {
      session.isPaused = false;
      const task = this.tasks.get(taskId);
      if (task) {
        task.status = 'transferring';
        task.resumed = true;
        this.emit('transfer-updated', task);
      }
      this.processNextChunk(taskId);
    }
  }

  async resumeAllTransfers(): Promise<void> {
    const tasks = this.getTasks();
    for (const task of tasks) {
      if (task.status === 'paused') {
        await this.resumeTransfer(task.id);
      }
    }
  }

  async cancelTransfer(taskId: string): Promise<void> {
    const session = this.sessions.get(taskId);
    if (session) {
      const cancelMessage = {
        type: MESSAGE_TYPES.TRANSFER_CANCEL,
        data: { taskId },
        timestamp: Date.now(),
      };
      session.socket.write(JSON.stringify(cancelMessage) + '\n');
      this.cleanupSession(taskId);
      this.updateTaskStatus(taskId, 'cancelled');
    }

    const pending = this.pendingRequests.get(taskId);
    if (pending) {
      clearTimeout(pending.timer);
      this.pendingRequests.delete(taskId);
      this.updateTaskStatus(taskId, 'cancelled');
    }
  }

  getTasks(): TransferTask[] {
    return Array.from(this.tasks.values()).sort((a, b) =>
      (b.startTime || 0) - (a.startTime || 0)
    );
  }

  clearCompletedTasks(): void {
    for (const [id, task] of this.tasks.entries()) {
      if (['completed', 'failed', 'cancelled', 'rejected'].includes(task.status)) {
        this.tasks.delete(id);
      }
    }
    this.emit('transfers-updated', this.getTasks());
  }

  private handleConnection(socket: net.Socket): void {
    let buffer = '';

    socket.on('data', (data) => {
      buffer += data.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.trim()) {
          this.handleIncomingMessage(line, socket);
        }
      }
    });

    socket.on('error', (err) => {
      // Handle socket errors
    });

    socket.on('close', () => {
      // Handle socket close
    });
  }

  private handleIncomingMessage(messageStr: string, socket: net.Socket): void {
    try {
      const message = JSON.parse(messageStr);

      switch (message.type) {
        case MESSAGE_TYPES.TRANSFER_REQUEST:
          this.handleTransferRequest(message, socket);
          break;
        case MESSAGE_TYPES.TRANSFER_ACCEPT:
          this.handleTransferAccept(message, socket);
          break;
        case MESSAGE_TYPES.TRANSFER_REJECT:
          this.handleTransferReject(message);
          break;
        case MESSAGE_TYPES.TRANSFER_CANCEL:
          this.handleTransferCancel(message);
          break;
        case MESSAGE_TYPES.CHUNK_RESPONSE:
          this.handleChunkResponse(message);
          break;
        case MESSAGE_TYPES.CHUNK_ACK:
          this.handleChunkAck(message);
          break;
        case MESSAGE_TYPES.RESUME_OFFER:
          this.handleResumeOffer(message, socket);
          break;
        case MESSAGE_TYPES.RESUME_CONFIRM:
          this.handleResumeConfirm(message);
          break;
        case MESSAGE_TYPES.RESUME_REJECT:
          this.handleResumeReject(message);
          break;
        default:
          break;
      }
    } catch (err) {
      // Invalid message
    }
  }

  private handleTransferRequest(message: any, socket: net.Socket): void {
    const { taskId, file, encryptionKey, encryptionEnabled, encryptionAlgorithm, chunkSize } = message.data;

    let decryptedKey = encryptionKey;
    if (encryptionEnabled) {
      try {
        decryptedKey = decryptWithPrivateKey(encryptionKey, this.privateKey);
      } catch (err) {
        socket.write(
          JSON.stringify({
            type: MESSAGE_TYPES.TRANSFER_REJECT,
            data: { taskId, reason: 'Encryption key decryption failed' },
            timestamp: Date.now(),
          }) + '\n'
        );
        return;
      }
    }

    const task: TransferTask = {
      id: taskId,
      type: 'receive',
      file,
      targetDevice: message.data.fromDevice || { id: 'unknown', name: 'Unknown', ip: socket.remoteAddress!, port: socket.remotePort! },
      status: 'pending',
      progress: 0,
      transferredBytes: 0,
      totalBytes: file.size,
      speed: 0,
    };

    this.tasks.set(taskId, task);
    this.emit('transfer-updated', task);

    const timer = setTimeout(() => {
      if (this.pendingRequests.has(taskId)) {
        this.pendingRequests.delete(taskId);
        this.updateTaskStatus(taskId, 'rejected', 'No response');
      }
    }, REQUEST_TIMEOUT);

    this.pendingRequests.set(taskId, { task, timer, encryptionKey: decryptedKey });

    if (this.settings.autoAccept) {
      this.acceptTransfer(taskId);
    } else {
      const request: TransferRequest = {
        id: taskId,
        file,
        fromDevice: task.targetDevice,
        timestamp: Date.now(),
        expiresAt: Date.now() + REQUEST_TIMEOUT,
      };
      this.emit('transfer-request', request);
    }
  }

  private handleTransferAccept(message: any, socket: net.Socket): void {
    const { taskId } = message.data;
    const pending = this.pendingRequests.get(taskId);

    if (!pending) return;

    clearTimeout(pending.timer);
    this.pendingRequests.delete(taskId);

    const task = pending.task;
    task.status = 'transferring';
    task.startTime = Date.now();
    this.emit('transfer-updated', task);

    if (this.settings.autoResume) {
      this.sendResumeOffer(task, socket, pending.encryptionKey);
    } else {
      this.createSendSession(task, socket, pending.encryptionKey, new Set());
    }
  }

  private async sendResumeOffer(task: TransferTask, socket: net.Socket, encryptionKey: string): Promise<void> {
    try {
      const filePath = task.file.path!;
      const existingProgress = await loadTransferProgress(filePath);

      const totalChunks = Math.ceil(task.totalBytes / this.settings.chunkSize);
      const completedChunks = getCompletedChunks(existingProgress);
      const transferredBytes = completedChunks.size * this.settings.chunkSize;

      const resumeOffer: ResumeOffer = {
        taskId: task.id,
        fileId: task.file.id,
        fileName: task.file.name,
        fileSize: task.file.size,
        fileHash: task.file.hash || '',
        chunkSize: this.settings.chunkSize,
        completedChunks: Array.from(completedChunks),
        transferredBytes: Math.min(transferredBytes, task.totalBytes),
      };

      const offerMessage = {
        type: MESSAGE_TYPES.RESUME_OFFER,
        data: resumeOffer,
        timestamp: Date.now(),
      };

      const pending: PendingRequest = {
        task,
        timer: setTimeout(() => {
          this.createSendSession(task, socket, encryptionKey, new Set());
        }, REQUEST_TIMEOUT),
        encryptionKey,
        resumeNegotiating: true,
      };

      this.pendingRequests.set(task.id, pending);
      socket.write(JSON.stringify(offerMessage) + '\n');
    } catch (err) {
      this.createSendSession(task, socket, encryptionKey, new Set());
    }
  }

  private handleTransferReject(message: any): void {
    const { taskId, reason } = message.data;
    const pending = this.pendingRequests.get(taskId);

    if (pending) {
      clearTimeout(pending.timer);
      this.pendingRequests.delete(taskId);
      this.updateTaskStatus(taskId, 'rejected', reason);
    }
  }

  private handleTransferCancel(message: any): void {
    const { taskId } = message.data;
    this.cleanupSession(taskId);
    this.updateTaskStatus(taskId, 'cancelled');
  }

  private async handleResumeOffer(message: any, socket: net.Socket): Promise<void> {
    const offer: ResumeOffer = message.data;
    const { taskId, fileId, fileSize, fileHash, chunkSize, completedChunks } = offer;

    const pending = this.pendingRequests.get(taskId);
    if (!pending) return;

    clearTimeout(pending.timer);
    pending.resumeNegotiating = true;

    try {
      const downloadDir = this.settings.downloadDir || require('../../shared/utils').getDefaultDownloadDir();
      const filePath = path.join(downloadDir, offer.fileName);
      const exists = await fileExists(filePath);

      let localCompletedChunks: Set<number> = new Set();
      let canResume = false;

      if (exists && this.settings.autoResume) {
        const existingProgress = await loadTransferProgress(filePath);
        canResume = canResumeTransfer(
          existingProgress,
          fileId,
          fileSize,
          fileHash,
          chunkSize
        );
        if (canResume && existingProgress) {
          localCompletedChunks = new Set(existingProgress.completedChunks);
        }
      }

      const commonCompleted = new Set<number>();
      const senderCompleted = new Set(completedChunks);
      for (const chunk of localCompletedChunks) {
        if (senderCompleted.has(chunk)) {
          commonCompleted.add(chunk);
        }
      }

      const confirm: ResumeConfirm = {
        taskId,
        canResume: commonCompleted.size > 0,
        completedChunks: Array.from(commonCompleted),
        reason: commonCompleted.size > 0 ? undefined : 'No common completed chunks',
      };

      const confirmMessage = {
        type: MESSAGE_TYPES.RESUME_CONFIRM,
        data: confirm,
        timestamp: Date.now(),
      };

      socket.write(JSON.stringify(confirmMessage) + '\n');

      pending.canResume = confirm.canResume;
      pending.timer = setTimeout(() => {
        this.pendingRequests.delete(taskId);
      }, REQUEST_TIMEOUT);

      setTimeout(() => {
        if (this.pendingRequests.has(taskId)) {
          this.finalizeAcceptTransfer(taskId, commonCompleted);
        }
      }, 500);
    } catch (err) {
      const rejectMessage = {
        type: MESSAGE_TYPES.RESUME_REJECT,
        data: { taskId, reason: 'Error processing resume offer' },
        timestamp: Date.now(),
      };
      socket.write(JSON.stringify(rejectMessage) + '\n');
      this.finalizeAcceptTransfer(taskId, new Set());
    }
  }

  private handleResumeConfirm(message: any): void {
    const confirm: ResumeConfirm = message.data;
    const { taskId, canResume, completedChunks } = confirm;

    const pending = this.pendingRequests.get(taskId);
    if (!pending || !pending.resumeNegotiating) return;

    clearTimeout(pending.timer);
    this.pendingRequests.delete(taskId);

    const sessionSocket = this.findSocketByTaskId(taskId);
    if (!sessionSocket) return;

    this.createSendSession(
      pending.task,
      sessionSocket,
      pending.encryptionKey,
      new Set(completedChunks)
    );

    if (canResume && completedChunks.length > 0) {
      pending.task.resumed = true;
      pending.task.transferredBytes = completedChunks.length * this.settings.chunkSize;
      pending.task.progress = Math.min((pending.task.transferredBytes / pending.task.totalBytes) * 100, 100);
      this.emit('transfer-updated', pending.task);
    }
  }

  private handleResumeReject(message: any): void {
    const { taskId } = message.data;
    const pending = this.pendingRequests.get(taskId);
    if (!pending || !pending.resumeNegotiating) return;

    clearTimeout(pending.timer);
    this.pendingRequests.delete(taskId);

    const sessionSocket = this.findSocketByTaskId(taskId);
    if (sessionSocket) {
      this.createSendSession(pending.task, sessionSocket, pending.encryptionKey, new Set());
    }
  }

  private findSocketByTaskId(taskId: string): net.Socket | null {
    for (const session of this.sessions.values()) {
      if (session.taskId === taskId) {
        return session.socket;
      }
    }
    return null;
  }

  private finalizeAcceptTransfer(taskId: string, completedChunks: Set<number>): void {
    const pending = this.pendingRequests.get(taskId);
    if (!pending) return;

    clearTimeout(pending.timer);
    this.pendingRequests.delete(taskId);

    const task = pending.task;
    task.status = 'transferring';
    task.startTime = Date.now();

    if (completedChunks.size > 0) {
      task.resumed = true;
      task.transferredBytes = completedChunks.size * this.settings.chunkSize;
      task.progress = Math.min((task.transferredBytes / task.totalBytes) * 100, 100);
    }

    this.emit('transfer-updated', task);

    const socket = this.findSocketByTaskId(taskId);
    if (!socket) return;

    this.createReceiveSession(task, socket, pending.encryptionKey, completedChunks);
  }

  private handleChunkResponse(message: any): void {
    const { taskId, chunkIndex, data, hash, iv, authTag } = message.data;
    const session = this.sessions.get(taskId);

    if (!session || session.isPaused) return;

    if (session.completedChunks.has(chunkIndex)) {
      this.requestNextMissingChunk(taskId);
      return;
    }

    try {
      let chunkData: Buffer = Buffer.from(data, 'base64');

      if (this.settings.encryptionEnabled && session.encryptionKey) {
        chunkData = decryptAES(
          chunkData,
          session.encryptionKey,
          iv,
          this.settings.encryptionAlgorithm,
          authTag
        ) as Buffer;
      }

      const computedHash = computeChunkHash(chunkData);
      if (computedHash !== hash) {
        this.requestChunk(taskId, chunkIndex);
        return;
      }

      const offset = chunkIndex * this.settings.chunkSize;
      this.writeChunkToFile(session, chunkIndex, offset, chunkData)
        .then(() => {
          session.completedChunks.add(chunkIndex);

          const task = this.tasks.get(taskId)!;
          task.transferredBytes = Math.min(session.completedChunks.size * this.settings.chunkSize, task.totalBytes);
          task.progress = Math.min((task.transferredBytes / task.totalBytes) * 100, 100);

          const now = Date.now();
          const elapsed = (now - session.startTime) / 1000;
          if (elapsed > 0) {
            task.speed = (task.transferredBytes - session.lastTransferredBytes) / elapsed;
          }
          session.lastTransferredBytes = task.transferredBytes;

          this.emit('transfer-updated', task);

          this.saveSessionProgress(taskId).catch(() => {});

          const ackMessage = {
            type: MESSAGE_TYPES.CHUNK_ACK,
            data: { taskId, chunkIndex, bytesReceived: task.transferredBytes },
            timestamp: Date.now(),
          };
          session.socket.write(JSON.stringify(ackMessage) + '\n');

          if (session.completedChunks.size >= session.totalChunks) {
            this.completeReceive(taskId);
          } else {
            this.requestNextMissingChunk(taskId);
          }
        })
        .catch((err) => {
          this.updateTaskStatus(taskId, 'failed', err.message);
          this.cleanupSession(taskId);
        });

      clearTimeout(session.timer);
      session.timer = setTimeout(() => {
        this.updateTaskStatus(taskId, 'failed', 'Transfer timeout');
        this.cleanupSession(taskId);
      }, TRANSFER_TIMEOUT);
    } catch (err) {
      this.updateTaskStatus(taskId, 'failed', (err as Error).message);
      this.cleanupSession(taskId);
    }
  }

  private writeChunkToFile(session: TransferSession, chunkIndex: number, offset: number, data: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      if (session.fileDescriptor !== undefined) {
        fs.write(session.fileDescriptor, data, 0, data.length, offset, (err) => {
          if (err) reject(err);
          else resolve();
        });
      } else {
        reject(new Error('No file descriptor available'));
      }
    });
  }

  private requestNextMissingChunk(taskId: string): void {
    const session = this.sessions.get(taskId);
    if (!session || session.isPaused) return;

    for (let i = 0; i < session.totalChunks; i++) {
      if (!session.completedChunks.has(i)) {
        this.requestChunk(taskId, i);
        return;
      }
    }
  }

  private async saveSessionProgress(taskId: string): Promise<void> {
    const session = this.sessions.get(taskId);
    if (!session) return;

    const task = this.tasks.get(taskId);
    if (!task) return;

    const progress: TransferProgress = {
      taskId,
      fileId: task.file.id,
      fileName: session.filePath,
      fileSize: task.file.size,
      fileHash: task.file.hash || '',
      chunkSize: this.settings.chunkSize,
      totalChunks: session.totalChunks,
      completedChunks: Array.from(session.completedChunks),
      transferredBytes: task.transferredBytes,
      encryptionEnabled: this.settings.encryptionEnabled,
      encryptionAlgorithm: this.settings.encryptionAlgorithm,
      lastModified: Date.now(),
    };

    try {
      await saveTransferProgress(progress);
    } catch (err) {
      // Ignore progress save errors
    }
  }

  private handleChunkAck(message: any): void {
    const { taskId, chunkIndex, bytesReceived } = message.data;
    const session = this.sessions.get(taskId);

    if (!session || session.isPaused) return;

    session.completedChunks.add(chunkIndex);

    const task = this.tasks.get(taskId)!;
    task.transferredBytes = bytesReceived;
    task.progress = Math.min((task.transferredBytes / task.totalBytes) * 100, 100);

    const now = Date.now();
    const elapsed = (now - session.startTime) / 1000;
    if (elapsed > 0) {
      task.speed = (task.transferredBytes - session.lastTransferredBytes) / elapsed;
    }
    session.lastTransferredBytes = task.transferredBytes;

    this.emit('transfer-updated', task);

    this.saveSessionProgress(taskId).catch(() => {});

    if (session.completedChunks.size >= session.totalChunks) {
      this.completeSend(taskId);
    } else {
      this.processNextChunk(taskId);
    }
  }

  private createSendSession(task: TransferTask, socket: net.Socket, encryptionKey: string, completedChunks: Set<number> = new Set()): void {
    const totalChunks = Math.ceil(task.totalBytes / this.settings.chunkSize);
    const filePath = task.file.path!;

    const session: TransferSession = {
      taskId: task.id,
      socket,
      task,
      currentChunk: 0,
      totalChunks,
      completedChunks: new Set(completedChunks),
      timer: setTimeout(() => {
        this.updateTaskStatus(task.id, 'failed', 'Transfer timeout');
        this.cleanupSession(task.id);
      }, TRANSFER_TIMEOUT),
      isPaused: false,
      encryptionKey,
      startTime: Date.now(),
      lastTransferredBytes: task.transferredBytes || 0,
      isResuming: completedChunks.size > 0,
      resumeNegotiated: true,
      progressFilePath: getProgressFilePath(filePath),
      filePath,
    };

    try {
      session.fileStream = fs.createReadStream(filePath, {
        highWaterMark: this.settings.chunkSize,
      });

      session.fileStream.on('error', (err) => {
        this.updateTaskStatus(task.id, 'failed', err.message);
        this.cleanupSession(task.id);
      });

      this.sessions.set(task.id, session);
      this.activeTransfers.add(task.id);
      this.processNextChunk(task.id);
    } catch (err) {
      this.updateTaskStatus(task.id, 'failed', (err as Error).message);
    }
  }

  private createReceiveSession(task: TransferTask, socket: net.Socket, encryptionKey: string, completedChunks: Set<number> = new Set()): void {
    const totalChunks = Math.ceil(task.totalBytes / this.settings.chunkSize);
    const downloadDir = this.settings.downloadDir || require('../../shared/utils').getDefaultDownloadDir();
    const filePath = path.join(downloadDir, task.file.name);

    const session: TransferSession = {
      taskId: task.id,
      socket,
      task,
      currentChunk: 0,
      totalChunks,
      completedChunks: new Set(completedChunks),
      timer: setTimeout(() => {
        this.updateTaskStatus(task.id, 'failed', 'Transfer timeout');
        this.cleanupSession(task.id);
      }, TRANSFER_TIMEOUT),
      isPaused: false,
      encryptionKey,
      startTime: Date.now(),
      lastTransferredBytes: task.transferredBytes || 0,
      isResuming: completedChunks.size > 0,
      resumeNegotiated: true,
      progressFilePath: getProgressFilePath(filePath),
      filePath,
    };

    ensureDir(downloadDir)
      .then(async () => {
        const fileExists = await new Promise<boolean>((resolve) => {
          fs.access(filePath, fs.constants.F_OK, (err) => resolve(!err));
        });

        const flags = fileExists ? 'r+' : 'w';
        session.fileDescriptor = fs.openSync(filePath, flags);

        if (!fileExists && totalChunks > 0) {
          try {
            fs.ftruncateSync(session.fileDescriptor, task.file.size);
          } catch (err) {
            // Ignore ftruncate errors, will write sequentially
          }
        }

        this.sessions.set(task.id, session);
        this.activeTransfers.add(task.id);

        if (completedChunks.size > 0 && completedChunks.size < totalChunks) {
          this.requestNextMissingChunk(task.id);
        } else {
          this.requestChunk(task.id, 0);
        }
      })
      .catch((err) => {
        this.updateTaskStatus(task.id, 'failed', err.message);
      });
  }

  private processNextChunk(taskId: string): void {
    const session = this.sessions.get(taskId);
    if (!session || session.isPaused) return;

    if (session.task.type === 'send') {
      this.sendNextChunk(taskId);
    }
  }

  private sendNextChunk(taskId: string): void {
    const session = this.sessions.get(taskId);
    if (!session || session.isPaused || !session.fileStream) return;

    const nextChunk = this.findNextUnacknowledgedChunk(session);
    if (nextChunk >= session.totalChunks) return;

    const offset = nextChunk * this.settings.chunkSize;
    const readStream = session.fileStream as fs.ReadStream;

    this.readChunkFromFile(session, offset, nextChunk)
      .then((chunk) => {
        if (!chunk) {
          this.sendNextChunk(taskId);
          return;
        }

        let dataToSend = chunk;
        let iv: string | undefined;
        let authTag: string | undefined;

        if (this.settings.encryptionEnabled && session.encryptionKey) {
          const encrypted = encryptAES(chunk, session.encryptionKey, this.settings.encryptionAlgorithm);
          dataToSend = encrypted.encrypted;
          iv = encrypted.iv;
          authTag = encrypted.authTag;
        }

        const hash = computeChunkHash(chunk);

        const chunkMessage = {
          type: MESSAGE_TYPES.CHUNK_RESPONSE,
          data: {
            taskId,
            chunkIndex: nextChunk,
            data: dataToSend.toString('base64'),
            hash,
            iv,
            authTag,
          },
          timestamp: Date.now(),
        };

        session.socket.write(JSON.stringify(chunkMessage) + '\n', (err) => {
          if (err) {
            this.updateTaskStatus(taskId, 'failed', err.message);
            this.cleanupSession(taskId);
          } else {
            session.currentChunk = nextChunk + 1;
            this.processNextChunk(taskId);
          }
        });
      })
      .catch((err) => {
        this.updateTaskStatus(taskId, 'failed', err.message);
        this.cleanupSession(taskId);
      });
  }

  private readChunkFromFile(session: TransferSession, offset: number, chunkIndex: number): Promise<Buffer | null> {
    return new Promise((resolve, reject) => {
      const readStream = session.fileStream as fs.ReadStream;
      const fd = (readStream as any).fd;

      if (fd !== undefined) {
        const buffer = Buffer.alloc(this.settings.chunkSize);
        fs.read(fd, buffer, 0, this.settings.chunkSize, offset, (err, bytesRead) => {
          if (err) reject(err);
          else if (bytesRead === 0) resolve(null);
          else resolve(buffer.slice(0, bytesRead));
        });
      } else {
        readStream.once('open', (fileFd) => {
          const buffer = Buffer.alloc(this.settings.chunkSize);
          fs.read(fileFd, buffer, 0, this.settings.chunkSize, offset, (err, bytesRead) => {
            if (err) reject(err);
            else if (bytesRead === 0) resolve(null);
            else resolve(buffer.slice(0, bytesRead));
          });
        });
      }
    });
  }

  private requestChunk(taskId: string, chunkIndex: number): void {
    const session = this.sessions.get(taskId);
    if (!session || session.isPaused) return;

    const requestMessage = {
      type: MESSAGE_TYPES.CHUNK_REQUEST,
      data: { taskId, chunkIndex },
      timestamp: Date.now(),
    };

    session.socket.write(JSON.stringify(requestMessage) + '\n');
  }

  private findNextUnacknowledgedChunk(session: TransferSession): number {
    for (let i = 0; i < session.totalChunks; i++) {
      if (!session.completedChunks.has(i)) {
        return i;
      }
    }
    return session.totalChunks;
  }

  private completeSend(taskId: string): void {
    const session = this.sessions.get(taskId);
    if (!session) return;

    const completeMessage = {
      type: MESSAGE_TYPES.TRANSFER_COMPLETE,
      data: { taskId },
      timestamp: Date.now(),
    };
    session.socket.write(JSON.stringify(completeMessage) + '\n');

    this.updateTaskStatus(taskId, 'completed');

    deleteTransferProgress(session.filePath).catch(() => {});

    this.cleanupSession(taskId);
  }

  private async completeReceive(taskId: string): Promise<void> {
    const session = this.sessions.get(taskId);
    if (!session) return;

    try {
      if (session.fileDescriptor !== undefined) {
        fs.closeSync(session.fileDescriptor);
        session.fileDescriptor = undefined;
      }

      if (session.fileStream && session.fileStream instanceof fs.WriteStream) {
        session.fileStream.end();
      }
    } catch (err) {
      // Ignore file close errors
    }

    try {
      const actualHash = await computeFileHash(session.filePath);
      if (session.task.file.hash && actualHash !== session.task.file.hash) {
        this.updateTaskStatus(taskId, 'failed', 'File integrity check failed');
        await deleteFile(session.filePath);
        await deleteTransferProgress(session.filePath);
      } else {
        this.updateTaskStatus(taskId, 'completed');
        await deleteTransferProgress(session.filePath);
      }
    } catch (err) {
      this.updateTaskStatus(taskId, 'failed', (err as Error).message);
    }

    this.cleanupSession(taskId);
  }

  private cleanupSession(taskId: string): void {
    const session = this.sessions.get(taskId);
    if (session) {
      clearTimeout(session.timer);

      this.saveSessionProgress(taskId).catch(() => {});

      try {
        if (session.fileDescriptor !== undefined) {
          fs.closeSync(session.fileDescriptor);
          session.fileDescriptor = undefined;
        }
      } catch (err) {
        // Ignore file close errors
      }

      if (session.fileStream) {
        try {
          session.fileStream.close();
        } catch (err) {
          // Ignore
        }
      }

      if (session.socket && !session.socket.destroyed) {
        try {
          session.socket.destroy();
        } catch (err) {
          // Ignore
        }
      }

      this.sessions.delete(taskId);
      this.activeTransfers.delete(taskId);
    }
  }

  private updateTaskStatus(taskId: string, status: TransferTask['status'], error?: string): void {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = status;
      if (error) {
        task.error = error;
      }
      if (['completed', 'failed', 'cancelled', 'rejected'].includes(status)) {
        task.endTime = Date.now();
      }
      this.emit('transfer-updated', task);
    }
  }

  private handleResponse(taskId: string, data: string, socket: net.Socket, encryptionKey: string): void {
    const lines = data.split('\n');
    for (const line of lines) {
      if (line.trim()) {
        try {
          const message = JSON.parse(line);
          if (message.type === MESSAGE_TYPES.TRANSFER_ACCEPT) {
            this.handleTransferAccept(message, socket);
          } else if (message.type === MESSAGE_TYPES.TRANSFER_REJECT) {
            this.handleTransferReject(message);
          } else if (message.type === MESSAGE_TYPES.CHUNK_ACK) {
            this.handleChunkAck(message);
          } else if (message.type === MESSAGE_TYPES.TRANSFER_CANCEL) {
            this.handleTransferCancel(message);
          }
        } catch (err) {
          // Skip invalid messages
        }
      }
    }
  }

  updateSettings(settings: AppSettings): void {
    this.settings = settings;
  }
}
