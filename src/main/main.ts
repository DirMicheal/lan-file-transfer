import { app, BrowserWindow, Menu, shell } from 'electron';
import * as path from 'path';
import { DiscoveryService } from './services/DiscoveryService';
import { TransferService } from './services/TransferService';
import { SettingsService } from './services/SettingsService';
import { setupIpcHandlers } from './ipc';

let mainWindow: BrowserWindow | null = null;
let discoveryService: DiscoveryService | null = null;
let transferService: TransferService | null = null;
let settingsService: SettingsService | null = null;

const isDev = process.env.NODE_ENV === 'development';

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#1a1a2e',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
    frame: true,
    titleBarStyle: 'default',
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173/src/renderer/index.html');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../renderer/src/renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  setupIpcHandlers(discoveryService!, transferService!, settingsService!, mainWindow);
}

function createMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: '文件',
      submenu: [
        {
          label: '选择文件发送',
          accelerator: 'Ctrl+O',
          click: () => {
            mainWindow?.webContents.send('menu-select-files');
          },
        },
        {
          label: '打开下载目录',
          accelerator: 'Ctrl+D',
          click: () => {
            mainWindow?.webContents.send('menu-open-downloads');
          },
        },
        { type: 'separator' },
        {
          label: '退出',
          accelerator: 'Ctrl+Q',
          click: () => {
            app.quit();
          },
        },
      ],
    },
    {
      label: '传输',
      submenu: [
        {
          label: '暂停所有传输',
          click: () => {
            mainWindow?.webContents.send('menu-pause-all');
          },
        },
        {
          label: '继续所有传输',
          click: () => {
            mainWindow?.webContents.send('menu-resume-all');
          },
        },
        {
          label: '清除历史记录',
          click: () => {
            mainWindow?.webContents.send('menu-clear-history');
          },
        },
      ],
    },
    {
      label: '查看',
      submenu: [
        {
          label: '刷新设备列表',
          accelerator: 'F5',
          click: () => {
            mainWindow?.webContents.send('menu-refresh-devices');
          },
        },
        { type: 'separator' },
        {
          label: '开发者工具',
          accelerator: 'F12',
          click: () => {
            mainWindow?.webContents.toggleDevTools();
          },
        },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于',
          click: () => {
            mainWindow?.webContents.send('menu-about');
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

async function initializeServices(): Promise<void> {
  settingsService = new SettingsService();
  const settings = settingsService.getSettings();

  discoveryService = new DiscoveryService(settings);
  transferService = new TransferService(
    settings,
    discoveryService.getPrivateKey(),
    discoveryService.getPublicKey()
  );

  await discoveryService.start();
  await transferService.start();
}

async function cleanupServices(): Promise<void> {
  if (transferService) {
    await transferService.stop();
  }
  if (discoveryService) {
    await discoveryService.stop();
  }
}

app.whenReady().then(async () => {
  try {
    await initializeServices();
    createWindow();
    createMenu();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  } catch (err) {
    console.error('Failed to initialize services:', err);
    app.quit();
  }
});

app.on('window-all-closed', async () => {
  await cleanupServices();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async (event) => {
  event.preventDefault();
  try {
    await cleanupServices();
  } finally {
    app.exit(0);
  }
});

process.on('SIGINT', async () => {
  await cleanupServices();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await cleanupServices();
  process.exit(0);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled rejection at:', promise, 'reason:', reason);
});
