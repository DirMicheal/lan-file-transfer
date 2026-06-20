import * as crypto from 'crypto';
import { AppSettings } from './types';

export interface KeyPair {
  publicKey: string;
  privateKey: string;
}

export function generateKeyPair(): KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKey, privateKey };
}

export function generateAESKey(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function encryptWithPublicKey(data: string, publicKey: string): string {
  const buffer = Buffer.from(data, 'utf8');
  const encrypted = crypto.publicEncrypt(
    { key: publicKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING },
    buffer
  );
  return encrypted.toString('base64');
}

export function decryptWithPrivateKey(encryptedData: string, privateKey: string): string {
  const buffer = Buffer.from(encryptedData, 'base64');
  const decrypted = crypto.privateDecrypt(
    { key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING },
    buffer
  );
  return decrypted.toString('utf8');
}

export function encryptAES(data: Buffer, key: string, algorithm: AppSettings['encryptionAlgorithm'] = 'aes-256-gcm'): {
  encrypted: Buffer;
  iv: string;
  authTag?: string;
} {
  const keyBuffer = Buffer.from(key, 'hex');
  const iv = crypto.randomBytes(16);

  if (algorithm === 'aes-256-gcm') {
    const cipher = crypto.createCipheriv('aes-256-gcm', keyBuffer, iv);
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
    const authTag = cipher.getAuthTag().toString('hex');
    return { encrypted, iv: iv.toString('hex'), authTag };
  } else {
    const cipher = crypto.createCipheriv('aes-256-cbc', keyBuffer, iv);
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
    return { encrypted, iv: iv.toString('hex') };
  }
}

export function decryptAES(
  encrypted: Buffer,
  key: string,
  iv: string,
  algorithm: AppSettings['encryptionAlgorithm'] = 'aes-256-gcm',
  authTag?: string
): Buffer {
  const keyBuffer = Buffer.from(key, 'hex');
  const ivBuffer = Buffer.from(iv, 'hex');

  if (algorithm === 'aes-256-gcm') {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuffer, ivBuffer);
    if (authTag) {
      decipher.setAuthTag(Buffer.from(authTag, 'hex'));
    }
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  } else {
    const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuffer, ivBuffer);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  }
}

export function computeFileHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = require('fs').createReadStream(filePath);
    stream.on('data', (data: Buffer) => hash.update(data));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

export function computeChunkHash(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function signData(data: string, privateKey: string): string {
  const sign = crypto.createSign('sha256');
  sign.update(data);
  return sign.sign(privateKey, 'base64');
}

export function verifySignature(data: string, signature: string, publicKey: string): boolean {
  const verify = crypto.createVerify('sha256');
  verify.update(data);
  return verify.verify(publicKey, signature, 'base64');
}

export function hashPassword(password: string, salt: string = crypto.randomBytes(16).toString('hex')): {
  hash: string;
  salt: string;
} {
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const verifyHash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return verifyHash === hash;
}
