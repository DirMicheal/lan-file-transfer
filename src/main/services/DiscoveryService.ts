import * as dgram from 'dgram';
import { EventEmitter } from 'events';
import { Device, AppSettings } from '../../shared/types';
import { DISCOVERY_INTERVAL, DEVICE_TIMEOUT, MESSAGE_TYPES } from '../../shared/constants';
import { getLocalIP, getBroadcastAddress, generateId, getOSInfo, getHostname } from '../../shared/utils';
import { generateKeyPair, signData, KeyPair } from '../../shared/crypto';

export class DiscoveryService extends EventEmitter {
  private socket: dgram.Socket | null = null;
  private devices: Map<string, Device> = new Map();
  private discoveryInterval: NodeJS.Timeout | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;
  private settings: AppSettings;
  private keyPair: KeyPair;
  private isRunning: boolean = false;

  constructor(settings: AppSettings) {
    super();
    this.settings = settings;
    this.keyPair = generateKeyPair();
  }

  async start(): Promise<void> {
    if (this.isRunning) return;

    return new Promise((resolve, reject) => {
      try {
        this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

        this.socket.on('error', (err) => {
          this.emit('error', err);
        });

        this.socket.on('message', this.handleMessage.bind(this));

        this.socket.bind(this.settings.discoveryPort, '0.0.0.0', () => {
          this.socket!.setBroadcast(true);
          this.isRunning = true;
          this.startDiscoveryLoop();
          this.startCleanupLoop();
          resolve();
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.discoveryInterval) {
      clearInterval(this.discoveryInterval);
      this.discoveryInterval = null;
    }

    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }

    if (this.socket) {
      return new Promise((resolve) => {
        this.socket!.close(() => {
          this.socket = null;
          resolve();
        });
      });
    }
  }

  private startDiscoveryLoop(): void {
    this.sendDiscoveryMessage();
    this.discoveryInterval = setInterval(() => {
      if (this.isRunning) {
        this.sendDiscoveryMessage();
      }
    }, DISCOVERY_INTERVAL);
  }

  private startCleanupLoop(): void {
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, device] of this.devices.entries()) {
        if (now - device.lastSeen > DEVICE_TIMEOUT) {
          this.devices.delete(id);
          changed = true;
        }
      }
      if (changed) {
        this.emit('devices-updated', this.getDevices());
      }
    }, DEVICE_TIMEOUT);
  }

  private sendDiscoveryMessage(): void {
    if (!this.socket || !this.isRunning) return;

    const localIP = getLocalIP();
    const broadcastAddr = getBroadcastAddress(localIP);
    const myDevice: Device = {
      id: this.getMyDeviceId(),
      name: this.settings.deviceName,
      ip: localIP,
      port: this.settings.transferPort,
      publicKey: this.keyPair.publicKey,
      lastSeen: Date.now(),
      os: getOSInfo(),
    };

    const message = {
      type: MESSAGE_TYPES.DISCOVERY,
      data: myDevice,
      timestamp: Date.now(),
    };

    const messageStr = JSON.stringify(message);
    const signature = signData(messageStr, this.keyPair.privateKey);
    const signedMessage = JSON.stringify({ ...message, signature });

    this.socket.send(
      signedMessage,
      this.settings.discoveryPort,
      broadcastAddr,
      (err) => {
        if (err) {
          this.emit('error', err);
        }
      }
    );
  }

  private handleMessage(buffer: Buffer, rinfo: dgram.RemoteInfo): void {
    try {
      const message = JSON.parse(buffer.toString());

      if (message.type === MESSAGE_TYPES.DISCOVERY || message.type === MESSAGE_TYPES.DISCOVERY_RESPONSE) {
        const device: Device = message.data;

        if (device.id === this.getMyDeviceId()) return;

        device.lastSeen = Date.now();

        const existingDevice = this.devices.get(device.id);
        this.devices.set(device.id, device);

        if (message.type === MESSAGE_TYPES.DISCOVERY) {
          this.sendDiscoveryResponse(device.ip);
        }

        if (!existingDevice || existingDevice.ip !== device.ip || existingDevice.name !== device.name) {
          this.emit('devices-updated', this.getDevices());
        } else {
          this.emit('device-seen', device);
        }
      }
    } catch (err) {
      // Ignore invalid messages
    }
  }

  private sendDiscoveryResponse(targetIP: string): void {
    if (!this.socket || !this.isRunning) return;

    const myDevice: Device = {
      id: this.getMyDeviceId(),
      name: this.settings.deviceName,
      ip: getLocalIP(),
      port: this.settings.transferPort,
      publicKey: this.keyPair.publicKey,
      lastSeen: Date.now(),
      os: getOSInfo(),
    };

    const message = {
      type: MESSAGE_TYPES.DISCOVERY_RESPONSE,
      data: myDevice,
      timestamp: Date.now(),
    };

    const messageStr = JSON.stringify(message);
    const signature = signData(messageStr, this.keyPair.privateKey);
    const signedMessage = JSON.stringify({ ...message, signature });

    this.socket.send(
      signedMessage,
      this.settings.discoveryPort,
      targetIP,
      (err) => {
        if (err) {
          this.emit('error', err);
        }
      }
    );
  }

  getDevices(): Device[] {
    return Array.from(this.devices.values());
  }

  getMyDeviceId(): string {
    const hostname = getHostname();
    return `device-${hostname}-${this.settings.deviceName}`;
  }

  getMyDevice(): Device {
    return {
      id: this.getMyDeviceId(),
      name: this.settings.deviceName,
      ip: getLocalIP(),
      port: this.settings.transferPort,
      publicKey: this.keyPair.publicKey,
      lastSeen: Date.now(),
      os: getOSInfo(),
    };
  }

  getPublicKey(): string {
    return this.keyPair.publicKey;
  }

  getPrivateKey(): string {
    return this.keyPair.privateKey;
  }

  updateSettings(settings: AppSettings): void {
    this.settings = settings;
  }
}
