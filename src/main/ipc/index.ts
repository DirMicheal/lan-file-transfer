import { ipcMain, dialog } from 'electron';
import { IPC_CHANNELS } from '../../shared/constants';
import { Device, TransferTask, TransferRequest } from '../../shared/types';
import { DiscoveryService } from '../services/DiscoveryService';
import { TransferService } from '../services/TransferService';
import { SettingsService } from '../services/SettingsService';

export function setupIpcHandlers(
  discoveryService: DiscoveryService,
  transferService: TransferService,
  settingsService: SettingsService,
  mainWindow: any
): void {
  ipcMain.handle(IPC_CHANNELS.GET_SETTINGS, () => {
    return settingsService.getSettings();
  });

  ipcMain.handle(IPC_CHANNELS.UPDATE_SETTINGS, (_event, newSettings) => {
    const settings = settingsService.updateSettings(newSettings);
    discoveryService.updateSettings(settings);
    transferService.updateSettings(settings);
    return settings;
  });

  ipcMain.handle(IPC_CHANNELS.GET_DEVICES, () => {
    return discoveryService.getDevices();
  });

  ipcMain.handle(IPC_CHANNELS.START_DISCOVERY, async () => {
    await discoveryService.start();
    return discoveryService.getDevices();
  });

  ipcMain.handle(IPC_CHANNELS.STOP_DISCOVERY, async () => {
    await discoveryService.stop();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SEND_FILE, async (_event, filePath: string, targetDevice: Device) => {
    return await transferService.sendFile(filePath, targetDevice);
  });

  ipcMain.handle(IPC_CHANNELS.BROADCAST_FILE, async (_event, filePath: string, devices: Device[]) => {
    return await transferService.broadcastFile(filePath, devices);
  });

  ipcMain.handle(IPC_CHANNELS.ACCEPT_TRANSFER, async (_event, taskId: string) => {
    await transferService.acceptTransfer(taskId);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.REJECT_TRANSFER, async (_event, taskId: string, reason?: string) => {
    await transferService.rejectTransfer(taskId, reason);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.PAUSE_TRANSFER, async (_event, taskId: string) => {
    await transferService.pauseTransfer(taskId);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.RESUME_TRANSFER, async (_event, taskId: string) => {
    await transferService.resumeTransfer(taskId);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.CANCEL_TRANSFER, async (_event, taskId: string) => {
    await transferService.cancelTransfer(taskId);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.PAUSE_ALL_TRANSFERS, async () => {
    await transferService.pauseAllTransfers();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.RESUME_ALL_TRANSFERS, async () => {
    await transferService.resumeAllTransfers();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.REFRESH_DEVICES, async () => {
    await discoveryService.stop();
    await discoveryService.start();
    return discoveryService.getDevices();
  });

  ipcMain.handle(IPC_CHANNELS.GET_TRANSFERS, () => {
    return transferService.getTasks();
  });

  ipcMain.handle(IPC_CHANNELS.CLEAR_TRANSFERS, () => {
    transferService.clearCompletedTasks();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.OPEN_DOWNLOAD_DIR, async () => {
    await settingsService.openDownloadDir();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SELECT_DOWNLOAD_DIR, async () => {
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: '选择下载目录',
    });

    if (!result.canceled && result.filePaths.length > 0) {
      const dir = result.filePaths[0];
      settingsService.updateSettings({ downloadDir: dir });
      return dir;
    }

    return null;
  });

  ipcMain.handle(IPC_CHANNELS.SELECT_FILES, async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile', 'multiSelections'],
      title: '选择文件',
    });

    if (!result.canceled) {
      return result.filePaths;
    }

    return [];
  });

  discoveryService.on('devices-updated', (devices: Device[]) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.DEVICE_UPDATED, devices);
    }
  });

  discoveryService.on('error', (error: Error) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.ERROR, {
        message: error.message,
        source: 'discovery',
      });
    }
  });

  transferService.on('transfer-updated', (task: TransferTask) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.TRANSFER_UPDATED, task);
    }
  });

  transferService.on('transfers-updated', (tasks: TransferTask[]) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.TRANSFER_UPDATED, tasks);
    }
  });

  transferService.on('transfer-request', (request: TransferRequest) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.TRANSFER_REQUEST, request);
    }
  });

  transferService.on('error', (error: Error) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.ERROR, {
        message: error.message,
        source: 'transfer',
      });
    }
  });

  settingsService.on('settings-updated', (settings) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.GET_SETTINGS, settings);
    }
  });

  settingsService.on('error', (error: Error) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.ERROR, {
        message: error.message,
        source: 'settings',
      });
    }
  });
}
