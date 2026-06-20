import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import { EventEmitter } from 'events';
import { AppSettings } from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/constants';
import { getDefaultDownloadDir, ensureDir, parseJsonSafe } from '../../shared/utils';

export class SettingsService extends EventEmitter {
  private settings: AppSettings;
  private settingsPath: string;

  constructor() {
    super();
    this.settingsPath = path.join(app.getPath('userData'), 'settings.json');
    this.settings = this.loadSettings();
  }

  private loadSettings(): AppSettings {
    try {
      if (fs.existsSync(this.settingsPath)) {
        const data = fs.readFileSync(this.settingsPath, 'utf-8');
        const savedSettings = parseJsonSafe<Partial<AppSettings>>(data, {});
        return { ...DEFAULT_SETTINGS, ...savedSettings };
      }
    } catch (err) {
      // Ignore errors, use defaults
    }

    const defaultSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      downloadDir: getDefaultDownloadDir(),
    };

    this.saveSettings(defaultSettings);
    return defaultSettings;
  }

  private saveSettings(settings: AppSettings): void {
    try {
      const dataDir = path.dirname(this.settingsPath);
      ensureDir(dataDir);
      fs.writeFileSync(this.settingsPath, JSON.stringify(settings, null, 2), 'utf-8');
    } catch (err) {
      this.emit('error', err);
    }
  }

  getSettings(): AppSettings {
    return { ...this.settings };
  }

  updateSettings(newSettings: Partial<AppSettings>): AppSettings {
    this.settings = { ...this.settings, ...newSettings };
    this.saveSettings(this.settings);
    this.emit('settings-updated', this.settings);
    return this.getSettings();
  }

  async selectDownloadDir(): Promise<string | null> {
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: '选择下载目录',
    });

    if (!result.canceled && result.filePaths.length > 0) {
      const dir = result.filePaths[0];
      this.updateSettings({ downloadDir: dir });
      return dir;
    }

    return null;
  }

  async openDownloadDir(): Promise<void> {
    const { shell } = require('electron');
    const dir = this.settings.downloadDir || getDefaultDownloadDir();
    await ensureDir(dir);
    shell.openPath(dir);
  }
}
