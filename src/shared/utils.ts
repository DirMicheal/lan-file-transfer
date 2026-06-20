import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import { nanoid } from 'nanoid';
import { FileInfo, TransferProgress } from './types';

export function getLocalIP(): string {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]!) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

export function getBroadcastAddress(ip: string, subnet: string = '255.255.255.0'): string {
  const ipParts = ip.split('.').map(Number);
  const subnetParts = subnet.split('.').map(Number);
  return ipParts.map((part, i) => (part | (~subnetParts[i] & 255))).join('.');
}

export function getOSInfo(): string {
  return `${os.platform()}-${os.arch()}`;
}

export function getHostname(): string {
  return os.hostname();
}

export function generateId(): string {
  return nanoid(21);
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export function formatSpeed(bytesPerSecond: number): string {
  return formatBytes(bytesPerSecond) + '/s';
}

export function formatTime(seconds: number): string {
  if (seconds < 60) return `${Math.floor(seconds)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

export function getFileInfo(filePath: string): Promise<FileInfo> {
  return new Promise((resolve, reject) => {
    fs.stat(filePath, (err, stats) => {
      if (err) return reject(err);
      resolve({
        id: generateId(),
        name: path.basename(filePath),
        size: stats.size,
        type: getFileType(filePath),
        path: filePath,
      });
    });
  });
}

export function getFileType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase().slice(1);
  const types: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    bmp: 'image/bmp',
    webp: 'image/webp',
    mp4: 'video/mp4',
    avi: 'video/x-msvideo',
    mov: 'video/quicktime',
    mkv: 'video/x-matroska',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    flac: 'audio/flac',
    zip: 'application/zip',
    rar: 'application/x-rar-compressed',
    '7z': 'application/x-7z-compressed',
    tar: 'application/x-tar',
    gz: 'application/gzip',
    txt: 'text/plain',
    json: 'application/json',
    xml: 'application/xml',
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    ts: 'text/typescript',
  };
  return types[ext] || 'application/octet-stream';
}

export function getDefaultDownloadDir(): string {
  const home = os.homedir();
  const downloads = path.join(home, 'Downloads');
  if (fs.existsSync(downloads)) {
    return downloads;
  }
  return home;
}

export function ensureDir(dirPath: string): Promise<void> {
  return new Promise((resolve) => {
    fs.mkdir(dirPath, { recursive: true }, () => resolve());
  });
}

export function fileExists(filePath: string): Promise<boolean> {
  return new Promise((resolve) => {
    fs.access(filePath, fs.constants.F_OK, (err) => resolve(!err));
  });
}

export function getTempFilePath(fileId: string): string {
  return path.join(os.tmpdir(), `lan-transfer-${fileId}.part`);
}

export function deleteFile(filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    fs.unlink(filePath, (err) => (err ? reject(err) : resolve()));
  });
}

export function calculateChecksum(buffer: Buffer): string {
  return require('crypto').createHash('md5').update(buffer).digest('hex');
}

export function parseJsonSafe<T>(str: string, defaultValue: T): T {
  try {
    return JSON.parse(str) as T;
  } catch {
    return defaultValue;
  }
}

export function getProgressFilePath(filePath: string): string {
  return `${filePath}.progress`;
}

export function saveTransferProgress(progress: TransferProgress): Promise<void> {
  return new Promise((resolve, reject) => {
    const progressPath = getProgressFilePath(progress.fileName);
    const data = JSON.stringify(progress, null, 2);
    fs.writeFile(progressPath, data, 'utf8', (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export function loadTransferProgress(filePath: string): Promise<TransferProgress | null> {
  return new Promise((resolve) => {
    const progressPath = getProgressFilePath(filePath);
    fs.readFile(progressPath, 'utf8', (err, data) => {
      if (err) resolve(null);
      else {
        const parsed = parseJsonSafe(data, null) as TransferProgress | null;
        resolve(parsed);
      }
    });
  });
}

export function deleteTransferProgress(filePath: string): Promise<void> {
  return new Promise((resolve) => {
    const progressPath = getProgressFilePath(filePath);
    fs.unlink(progressPath, () => resolve());
  });
}

export function getCompletedChunks(progress: TransferProgress | null): Set<number> {
  if (!progress) return new Set();
  return new Set(progress.completedChunks);
}

export function canResumeTransfer(
  existingProgress: TransferProgress | null,
  fileId: string,
  fileSize: number,
  fileHash: string,
  chunkSize: number
): boolean {
  if (!existingProgress) return false;
  if (existingProgress.fileId !== fileId) return false;
  if (existingProgress.fileSize !== fileSize) return false;
  if (existingProgress.fileHash && fileHash && existingProgress.fileHash !== fileHash) return false;
  if (existingProgress.chunkSize !== chunkSize) return false;
  return existingProgress.completedChunks.length > 0;
}
