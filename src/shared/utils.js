"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.getLocalIP = getLocalIP;
exports.getBroadcastAddress = getBroadcastAddress;
exports.getOSInfo = getOSInfo;
exports.getHostname = getHostname;
exports.generateId = generateId;
exports.formatBytes = formatBytes;
exports.formatSpeed = formatSpeed;
exports.formatTime = formatTime;
exports.getFileInfo = getFileInfo;
exports.getFileType = getFileType;
exports.getDefaultDownloadDir = getDefaultDownloadDir;
exports.ensureDir = ensureDir;
exports.fileExists = fileExists;
exports.getTempFilePath = getTempFilePath;
exports.deleteFile = deleteFile;
exports.calculateChecksum = calculateChecksum;
exports.parseJsonSafe = parseJsonSafe;
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const nanoid_1 = require("nanoid");
function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}
function getBroadcastAddress(ip, subnet = '255.255.255.0') {
    const ipParts = ip.split('.').map(Number);
    const subnetParts = subnet.split('.').map(Number);
    return ipParts.map((part, i) => (part | (~subnetParts[i] & 255))).join('.');
}
function getOSInfo() {
    return `${os.platform()}-${os.arch()}`;
}
function getHostname() {
    return os.hostname();
}
function generateId() {
    return (0, nanoid_1.nanoid)(21);
}
function formatBytes(bytes) {
    if (bytes === 0)
        return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}
function formatSpeed(bytesPerSecond) {
    return formatBytes(bytesPerSecond) + '/s';
}
function formatTime(seconds) {
    if (seconds < 60)
        return `${Math.floor(seconds)}s`;
    if (seconds < 3600)
        return `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`;
    return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}
function getFileInfo(filePath) {
    return new Promise((resolve, reject) => {
        fs.stat(filePath, (err, stats) => {
            if (err)
                return reject(err);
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
function getFileType(filePath) {
    const ext = path.extname(filePath).toLowerCase().slice(1);
    const types = {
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
function getDefaultDownloadDir() {
    const home = os.homedir();
    const downloads = path.join(home, 'Downloads');
    if (fs.existsSync(downloads)) {
        return downloads;
    }
    return home;
}
function ensureDir(dirPath) {
    return new Promise((resolve) => {
        fs.mkdir(dirPath, { recursive: true }, () => resolve());
    });
}
function fileExists(filePath) {
    return new Promise((resolve) => {
        fs.access(filePath, fs.constants.F_OK, (err) => resolve(!err));
    });
}
function getTempFilePath(fileId) {
    return path.join(os.tmpdir(), `lan-transfer-${fileId}.part`);
}
function deleteFile(filePath) {
    return new Promise((resolve, reject) => {
        fs.unlink(filePath, (err) => (err ? reject(err) : resolve()));
    });
}
function calculateChecksum(buffer) {
    return require('crypto').createHash('md5').update(buffer).digest('hex');
}
function parseJsonSafe(str, defaultValue) {
    try {
        return JSON.parse(str);
    }
    catch {
        return defaultValue;
    }
}
//# sourceMappingURL=utils.js.map