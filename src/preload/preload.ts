import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../shared/constants';
import { Device, TransferTask, AppSettings, TransferRequest } from '../shared/types';

const api = {
  getSettings: (): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_SETTINGS),

  updateSettings: (settings: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_SETTINGS, settings),

  getDevices: (): Promise<Device[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_DEVICES),

  startDiscovery: (): Promise<Device[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.START_DISCOVERY),

  stopDiscovery: (): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.STOP_DISCOVERY),

  sendFile: (filePath: string, targetDevice: Device): Promise<TransferTask> =>
    ipcRenderer.invoke(IPC_CHANNELS.SEND_FILE, filePath, targetDevice),

  broadcastFile: (filePath: string, devices: Device[]): Promise<TransferTask[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.BROADCAST_FILE, filePath, devices),

  acceptTransfer: (taskId: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.ACCEPT_TRANSFER, taskId),

  rejectTransfer: (taskId: string, reason?: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.REJECT_TRANSFER, taskId, reason),

  pauseTransfer: (taskId: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.PAUSE_TRANSFER, taskId),

  resumeTransfer: (taskId: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.RESUME_TRANSFER, taskId),

  pauseAllTransfers: (): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.PAUSE_ALL_TRANSFERS),

  resumeAllTransfers: (): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.RESUME_ALL_TRANSFERS),

  refreshDevices: (): Promise<Device[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.REFRESH_DEVICES),

  cancelTransfer: (taskId: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.CANCEL_TRANSFER, taskId),

  getTransfers: (): Promise<TransferTask[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_TRANSFERS),

  clearTransfers: (): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.CLEAR_TRANSFERS),

  openDownloadDir: (): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.OPEN_DOWNLOAD_DIR),

  selectDownloadDir: (): Promise<string | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.SELECT_DOWNLOAD_DIR),

  selectFiles: (): Promise<string[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.SELECT_FILES),

  onDeviceUpdated: (callback: (devices: Device[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, devices: Device[]) => callback(devices);
    ipcRenderer.on(IPC_CHANNELS.DEVICE_UPDATED, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.DEVICE_UPDATED, listener);
  },

  onTransferUpdated: (callback: (task: TransferTask | TransferTask[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, task: TransferTask | TransferTask[]) => callback(task);
    ipcRenderer.on(IPC_CHANNELS.TRANSFER_UPDATED, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.TRANSFER_UPDATED, listener);
  },

  onTransferRequest: (callback: (request: TransferRequest) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, request: TransferRequest) => callback(request);
    ipcRenderer.on(IPC_CHANNELS.TRANSFER_REQUEST, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.TRANSFER_REQUEST, listener);
  },

  onError: (callback: (error: { message: string; source: string }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, error: { message: string; source: string }) => callback(error);
    ipcRenderer.on(IPC_CHANNELS.ERROR, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.ERROR, listener);
  },

  onSettingsUpdated: (callback: (settings: AppSettings) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: AppSettings) => callback(settings);
    ipcRenderer.on(IPC_CHANNELS.GET_SETTINGS, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.GET_SETTINGS, listener);
  },

  removeAllListeners: (channel: string) => {
    ipcRenderer.removeAllListeners(channel);
  },
};

contextBridge.exposeInMainWorld('lanTransferAPI', api);

export type LanTransferAPI = typeof api;
