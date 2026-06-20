export interface Device {
  id: string;
  name: string;
  ip: string;
  port: number;
  publicKey: string;
  lastSeen: number;
  os?: string;
}

export interface FileInfo {
  id: string;
  name: string;
  size: number;
  type: string;
  path?: string;
  hash?: string;
}

export interface TransferTask {
  id: string;
  type: 'send' | 'receive';
  file: FileInfo;
  targetDevice: Device;
  status: 'pending' | 'waiting' | 'transferring' | 'paused' | 'completed' | 'failed' | 'cancelled' | 'rejected';
  progress: number;
  transferredBytes: number;
  totalBytes: number;
  speed: number;
  startTime?: number;
  endTime?: number;
  error?: string;
  encryptionKey?: string;
  resumed?: boolean;
}

export interface TransferRequest {
  id: string;
  file: FileInfo;
  fromDevice: Device;
  timestamp: number;
  expiresAt: number;
}

export interface AppSettings {
  deviceName: string;
  downloadDir: string;
  autoAccept: boolean;
  encryptionEnabled: boolean;
  encryptionAlgorithm: 'aes-256-cbc' | 'aes-256-gcm';
  autoResume: boolean;
  maxConcurrentTransfers: number;
  chunkSize: number;
  discoveryPort: number;
  transferPort: number;
  broadcastEnabled: boolean;
  requireConfirmation: boolean;
}

export interface NetworkMessage {
  type: string;
  data: any;
  timestamp: number;
  signature?: string;
}

export interface DiscoveryMessage extends NetworkMessage {
  type: 'discovery' | 'discovery-response';
  data: Device;
}

export interface TransferControlMessage extends NetworkMessage {
  type: 'transfer-request' | 'transfer-accept' | 'transfer-reject' | 'transfer-cancel' | 'transfer-pause' | 'transfer-resume' | 'transfer-complete';
  data: {
    taskId: string;
    file?: FileInfo;
    reason?: string;
  };
}

export interface ChunkInfo {
  index: number;
  size: number;
  hash: string;
  data?: Buffer;
}

export interface TransferProgress {
  taskId: string;
  fileId: string;
  fileName: string;
  fileSize: number;
  fileHash: string;
  chunkSize: number;
  totalChunks: number;
  completedChunks: number[];
  transferredBytes: number;
  encryptionEnabled: boolean;
  encryptionAlgorithm: string;
  lastModified: number;
}

export interface ResumeOffer {
  taskId: string;
  fileId: string;
  fileName: string;
  fileSize: number;
  fileHash: string;
  chunkSize: number;
  completedChunks: number[];
  transferredBytes: number;
}

export interface ResumeConfirm {
  taskId: string;
  canResume: boolean;
  completedChunks: number[];
  reason?: string;
}
