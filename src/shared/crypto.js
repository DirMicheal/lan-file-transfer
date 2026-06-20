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
exports.generateKeyPair = generateKeyPair;
exports.generateAESKey = generateAESKey;
exports.encryptWithPublicKey = encryptWithPublicKey;
exports.decryptWithPrivateKey = decryptWithPrivateKey;
exports.encryptAES = encryptAES;
exports.decryptAES = decryptAES;
exports.computeFileHash = computeFileHash;
exports.computeChunkHash = computeChunkHash;
exports.signData = signData;
exports.verifySignature = verifySignature;
exports.hashPassword = hashPassword;
exports.verifyPassword = verifyPassword;
const crypto = __importStar(require("crypto"));
function generateKeyPair() {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    return { publicKey, privateKey };
}
function generateAESKey() {
    return crypto.randomBytes(32).toString('hex');
}
function encryptWithPublicKey(data, publicKey) {
    const buffer = Buffer.from(data, 'utf8');
    const encrypted = crypto.publicEncrypt({ key: publicKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, buffer);
    return encrypted.toString('base64');
}
function decryptWithPrivateKey(encryptedData, privateKey) {
    const buffer = Buffer.from(encryptedData, 'base64');
    const decrypted = crypto.privateDecrypt({ key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, buffer);
    return decrypted.toString('utf8');
}
function encryptAES(data, key, algorithm = 'aes-256-gcm') {
    const keyBuffer = Buffer.from(key, 'hex');
    const iv = crypto.randomBytes(16);
    if (algorithm === 'aes-256-gcm') {
        const cipher = crypto.createCipheriv('aes-256-gcm', keyBuffer, iv);
        const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
        const authTag = cipher.getAuthTag().toString('hex');
        return { encrypted, iv: iv.toString('hex'), authTag };
    }
    else {
        const cipher = crypto.createCipheriv('aes-256-cbc', keyBuffer, iv);
        const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
        return { encrypted, iv: iv.toString('hex') };
    }
}
function decryptAES(encrypted, key, iv, algorithm = 'aes-256-gcm', authTag) {
    const keyBuffer = Buffer.from(key, 'hex');
    const ivBuffer = Buffer.from(iv, 'hex');
    if (algorithm === 'aes-256-gcm') {
        const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuffer, ivBuffer);
        if (authTag) {
            decipher.setAuthTag(Buffer.from(authTag, 'hex'));
        }
        return Buffer.concat([decipher.update(encrypted), decipher.final()]);
    }
    else {
        const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuffer, ivBuffer);
        return Buffer.concat([decipher.update(encrypted), decipher.final()]);
    }
}
function computeFileHash(filePath) {
    return new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        const stream = require('fs').createReadStream(filePath);
        stream.on('data', (data) => hash.update(data));
        stream.on('end', () => resolve(hash.digest('hex')));
        stream.on('error', reject);
    });
}
function computeChunkHash(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
}
function signData(data, privateKey) {
    const sign = crypto.createSign('sha256');
    sign.update(data);
    return sign.sign(privateKey, 'base64');
}
function verifySignature(data, signature, publicKey) {
    const verify = crypto.createVerify('sha256');
    verify.update(data);
    return verify.verify(publicKey, signature, 'base64');
}
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
    const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
    return { hash, salt };
}
function verifyPassword(password, hash, salt) {
    const verifyHash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
    return verifyHash === hash;
}
//# sourceMappingURL=crypto.js.map