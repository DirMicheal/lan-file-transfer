import * as net from 'net';
import * as fs from 'fs';
import * as path from 'path';
import { EventEmitter } from 'events';
import { Device, FileInfo, TransferTask, AppSettings, ChunkInfo, TransferRequest } from '../../shared/types';
import { MESSAGE_TYPES, MAX_RETRIES, TRANSFER_TIMEOUT, REQUEST_TIMEOUT } from '../../shared/constants';
import { generateId, getFileInfo, ensureDir, fileExists, getTempFilePath, deleteFile } from '../../shared/utils';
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
}

interface TransferSession {
  taskId: string;
  socket: net.Socket;
  task: TransferTask;
  fileStream?: fs.WriteStream | fs.ReadStream;
  currentChunk: number;
  totalChunks: number;
  ackQueue: Set<number>;
  timer: NodeJS.Timeout;
  isPaused: boolean;
  encryptionKey: string;
  iv?: string;
  authTag?: string;
  startTime: number;
  lastTransferredBytes: number;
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
        default:
          // Unknown message type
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

    this.createSendSession(task, socket, pending.encryptionKey);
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

  private handleChunkResponse(message: any): void {
    const { taskId, chunkIndex, data, hash, iv, authTag } = message.data;
    const session = this.sessions.get(taskId);

    if (!session || session.isPaused) return;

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
        // Retry this chunk
        this.requestChunk(taskId, chunkIndex);
        return;
      }

      if (session.fileStream && session.fileStream instanceof fs.WriteStream) {
        const offset = chunkIndex * this.settings.chunkSize;
        session.fileStream.write(chunkData, (err) => {
          if (err) {
            this.updateTaskStatus(taskId, 'failed', err.message);
            this.cleanupSession(taskId);
          } else {
            session.ackQueue.add(chunkIndex);

            const task = this.tasks.get(taskId)!;
            task.transferredBytes = Math.min(task.transferredBytes + chunkData.length, task.totalBytes);
            task.progress = Math.min((task.transferredBytes / task.totalBytes) * 100, 100);

            const now = Date.now();
            const elapsed = (now - session.startTime) / 1000;
            if (elapsed > 0) {
              task.speed = (task.transferredBytes - session.lastTransferredBytes) / elapsed;
            }

            this.emit('transfer-updated', task);

            const ackMessage = {
              type: MESSAGE_TYPES.CHUNK_ACK,
              data: { taskId, chunkIndex, bytesReceived: task.transferredBytes },
              timestamp: Date.now(),
            };
            session.socket.write(JSON.stringify(ackMessage) + '\n');

            if (session.ackQueue.size >= session.totalChunks) {
              this.completeReceive(taskId);
            } else {
              this.processNextChunk(taskId);
            }
          }
        });
      }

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

  private handleChunkAck(message: any): void {
    const { taskId, chunkIndex, bytesReceived } = message.data;
    const session = this.sessions.get(taskId);

    if (!session || session.isPaused) return;

    session.ackQueue.add(chunkIndex);

    const task = this.tasks.get(taskId)!;
    task.transferredBytes = bytesReceived;
    task.progress = Math.min((task.transferredBytes / task.totalBytes) * 100, 100);

    const now = Date.now();
    const elapsed = (now - session.startTime) / 1000;
    if (elapsed > 0) {
      task.speed = (task.transferredBytes - session.lastTransferredBytes) / elapsed;
    }

    this.emit('transfer-updated', task);

    if (session.ackQueue.size >= session.totalChunks) {
      this.completeSend(taskId);
    } else {
      this.processNextChunk(taskId);
    }
  }

  private createSendSession(task: TransferTask, socket: net.Socket, encryptionKey: string): void {
    const totalChunks = Math.ceil(task.totalBytes / this.settings.chunkSize);

    const session: TransferSession = {
      taskId: task.id,
      socket,
      task,
      currentChunk: 0,
      totalChunks,
      ackQueue: new Set(),
      timer: setTimeout(() => {
        this.updateTaskStatus(task.id, 'failed', 'Transfer timeout');
        this.cleanupSession(task.id);
      }, TRANSFER_TIMEOUT),
      isPaused: false,
      encryptionKey,
      startTime: Date.now(),
      lastTransferredBytes: 0,
    };

    try {
      session.fileStream = fs.createReadStream(task.file.path!, {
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

  private createReceiveSession(task: TransferTask, socket: net.Socket, encryptionKey: string): void {
    const totalChunks = Math.ceil(task.totalBytes / this.settings.chunkSize);
    const downloadDir = this.settings.downloadDir || require('../../shared/utils').getDefaultDownloadDir();
    const filePath = path.join(downloadDir, task.file.name);

    const session: TransferSession = {
      taskId: task.id,
      socket,
      task,
      currentChunk: 0,
      totalChunks,
      ackQueue: new Set(),
      timer: setTimeout(() => {
        this.updateTaskStatus(task.id, 'failed', 'Transfer timeout');
        this.cleanupSession(task.id);
      }, TRANSFER_TIMEOUT),
      isPaused: false,
      encryptionKey,
      startTime: Date.now(),
      lastTransferredBytes: 0,
    };

    ensureDir(downloadDir)
      .then(() => {
        session.fileStream = fs.createWriteStream(filePath);

        session.fileStream.on('error', (err) => {
          this.updateTaskStatus(task.id, 'failed', err.message);
          this.cleanupSession(task.id);
        });

        this.sessions.set(task.id, session);
        this.activeTransfers.add(task.id);

        this.requestChunk(task.id, 0);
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

    const readStream = session.fileStream as fs.ReadStream;
    const chunk = readStream.read(this.settings.chunkSize);

    if (chunk === null) {
      readStream.once('readable', () => {
        this.sendNextChunk(taskId);
      });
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
        chunkIndex: session.currentChunk,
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
        session.currentChunk++;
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
      if (!session.ackQueue.has(i)) {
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
    this.cleanupSession(taskId);
  }

  private async completeReceive(taskId: string): Promise<void> {
    const session = this.sessions.get(taskId);
    if (!session) return;

    const downloadDir = this.settings.downloadDir || require('../../shared/utils').getDefaultDownloadDir();
    const filePath = path.join(downloadDir, session.task.file.name);

    if (session.fileStream && session.fileStream instanceof fs.WriteStream) {
      session.fileStream.end();
    }

    try {
      const actualHash = await computeFileHash(filePath);
      if (session.task.file.hash && actualHash !== session.task.file.hash) {
        this.updateTaskStatus(taskId, 'failed', 'File integrity check failed');
        await deleteFile(filePath);
      } else {
        this.updateTaskStatus(taskId, 'completed');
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

      if (session.fileStream) {
        session.fileStream.close();
      }

      if (session.socket && !session.socket.destroyed) {
        session.socket.destroy();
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
