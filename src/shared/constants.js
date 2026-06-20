"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MESSAGE_TYPES = exports.IPC_CHANNELS = exports.MAX_RETRIES = exports.REQUEST_TIMEOUT = exports.TRANSFER_TIMEOUT = exports.DEVICE_TIMEOUT = exports.DISCOVERY_INTERVAL = exports.DEFAULT_SETTINGS = void 0;
exports.DEFAULT_SETTINGS = {
    deviceName: `LAN-Transfer-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
    downloadDir: '',
    autoAccept: false,
    encryptionEnabled: true,
    encryptionAlgorithm: 'aes-256-gcm',
    autoResume: true,
    maxConcurrentTransfers: 3,
    chunkSize: 1024 * 1024 * 4,
    discoveryPort: 58888,
    transferPort: 58889,
    broadcastEnabled: true,
    requireConfirmation: true,
};
exports.DISCOVERY_INTERVAL = 5000;
exports.DEVICE_TIMEOUT = 15000;
exports.TRANSFER_TIMEOUT = 30000;
exports.REQUEST_TIMEOUT = 60000;
exports.MAX_RETRIES = 3;
exports.IPC_CHANNELS = {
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
    CANCEL_TRANSFER: 'cancel-transfer',
    GET_TRANSFERS: 'get-transfers',
    CLEAR_TRANSFERS: 'clear-transfers',
    OPEN_DOWNLOAD_DIR: 'open-download-dir',
    SELECT_DOWNLOAD_DIR: 'select-download-dir',
    SELECT_FILES: 'select-files',
    DEVICE_UPDATED: 'device-updated',
    TRANSFER_UPDATED: 'transfer-updated',
    TRANSFER_REQUEST: 'transfer-request',
    ERROR: 'error',
    LOG: 'log',
};
exports.MESSAGE_TYPES = {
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
};
//# sourceMappingURL=constants.js.map