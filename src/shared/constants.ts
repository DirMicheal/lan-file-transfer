export const DEFAULT_SETTINGS = {
  deviceName: `LAN-Transfer-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
  downloadDir: '',
  autoAccept: false,
  encryptionEnabled: true,
  encryptionAlgorithm: 'aes-256-gcm' as const,
  autoResume: true,
  maxConcurrentTransfers: 3,
  chunkSize: 1024 * 1024 * 4,
  discoveryPort: 58888,
  transferPort: 58889,
  broadcastEnabled: true,
  requireConfirmation: true,
};

export const DISCOVERY_INTERVAL = 5000;
export const DEVICE_TIMEOUT = 15000;
export const TRANSFER_TIMEOUT = 30000;
export const REQUEST_TIMEOUT = 60000;
export const MAX_RETRIES = 3;

export const IPC_CHANNELS = {
  GET_SETTINGS: 'get-settings',
  UPDATE_SETTINGS: 'update-settings',
  GET_DEVICES: 'get-devices',
  START_DISCOVERY: 'start-discovery',
  STOP_DISCOVERY: 'stop-discovery',
  SEND_FILE: 'send-file',
  BROADCAST_FILE: 'broadcast-file',
  ACCEPT_TRANSFER: 'accept-transfer',
  REJECT_TRANSFER: 'reject-transfer',
  PAUSE_TRANSFER: 'pause-transfer',
  RESUME_TRANSFER: 'resume-transfer',
  PAUSE_ALL_TRANSFERS: 'pause-all-transfers',
  RESUME_ALL_TRANSFERS: 'resume-all-transfers',
  CANCEL_TRANSFER: 'cancel-transfer',
  GET_TRANSFERS: 'get-transfers',
  CLEAR_TRANSFERS: 'clear-transfers',
  OPEN_DOWNLOAD_DIR: 'open-download-dir',
  SELECT_DOWNLOAD_DIR: 'select-download-dir',
  SELECT_FILES: 'select-files',
  REFRESH_DEVICES: 'refresh-devices',
  DEVICE_UPDATED: 'device-updated',
  TRANSFER_UPDATED: 'transfer-updated',
  TRANSFER_REQUEST: 'transfer-request',
  ERROR: 'error',
  LOG: 'log',
} as const;

export const MESSAGE_TYPES = {
  DISCOVERY: 'discovery',
  DISCOVERY_RESPONSE: 'discovery-response',
  TRANSFER_REQUEST: 'transfer-request',
  TRANSFER_ACCEPT: 'transfer-accept',
  TRANSFER_REJECT: 'transfer-reject',
  TRANSFER_CANCEL: 'transfer-cancel',
  TRANSFER_PAUSE: 'transfer-pause',
  TRANSFER_RESUME: 'transfer-resume',
  TRANSFER_COMPLETE: 'transfer-complete',
  CHUNK_REQUEST: 'chunk-request',
  CHUNK_RESPONSE: 'chunk-response',
  CHUNK_ACK: 'chunk-ack',
  HEARTBEAT: 'heartbeat',
  RESUME_OFFER: 'resume-offer',
  RESUME_CONFIRM: 'resume-confirm',
  RESUME_REJECT: 'resume-reject',
} as const;
