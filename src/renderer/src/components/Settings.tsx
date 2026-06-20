import React, { useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { AppSettings } from '@shared/types';

const Settings: React.FC = () => {
  const { settings, updateSettings, addNotification } = useAppStore();
  const [localSettings, setLocalSettings] = useState<AppSettings | null>(settings);

  if (!localSettings || !settings) {
    return (
      <div className="empty-state">
        <div className="loading-spinner" />
      </div>
    );
  }

  const handleChange = (key: keyof AppSettings, value: any) => {
    setLocalSettings({ ...localSettings, [key]: value });
  };

  const handleSave = async () => {
    try {
      await window.lanTransferAPI.updateSettings(localSettings);
      updateSettings(localSettings);
      addNotification('success', '设置已保存');
    } catch (err) {
      addNotification('error', '保存设置失败');
    }
  };

  const handleReset = () => {
    setLocalSettings(settings);
  };

  const handleSelectDownloadDir = async () => {
    const dir = await window.lanTransferAPI.selectDownloadDir();
    if (dir) {
      handleChange('downloadDir', dir);
    }
  };

  const ToggleSwitch = ({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) => (
    <div
      className={`toggle-switch ${value ? 'active' : ''}`}
      onClick={() => onChange(!value)}
    />
  );

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">设置</h1>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button className="btn btn-secondary" onClick={handleReset}>
            🔄 重置
          </button>
          <button className="btn btn-primary" onClick={handleSave}>
            💾 保存设置
          </button>
        </div>
      </div>

      <div className="settings-section">
        <h3 className="settings-section-title">⚙️ 基本设置</h3>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">设备名称</div>
            <div className="setting-desc">局域网中显示的设备名称</div>
          </div>
          <input
            type="text"
            value={localSettings.deviceName}
            onChange={(e) => handleChange('deviceName', e.target.value)}
            style={{ width: '200px' }}
          />
        </div>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">下载目录</div>
            <div className="setting-desc">{localSettings.downloadDir || '未设置'}</div>
          </div>
          <button className="btn btn-secondary" onClick={handleSelectDownloadDir}>
            📁 选择目录
          </button>
        </div>
      </div>

      <div className="settings-section">
        <h3 className="settings-section-title">🔒 安全设置</h3>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">启用传输加密</div>
            <div className="setting-desc">使用AES-256端对端加密传输文件</div>
          </div>
          <ToggleSwitch
            value={localSettings.encryptionEnabled}
            onChange={(v) => handleChange('encryptionEnabled', v)}
          />
        </div>
        {localSettings.encryptionEnabled && (
          <div className="setting-item">
            <div className="setting-label">
              <div className="setting-name">加密算法</div>
              <div className="setting-desc">GCM模式提供完整性校验，更安全</div>
            </div>
            <select
              value={localSettings.encryptionAlgorithm}
              onChange={(e) => handleChange('encryptionAlgorithm', e.target.value)}
              style={{ width: '200px' }}
            >
              <option value="aes-256-gcm">AES-256-GCM (推荐)</option>
              <option value="aes-256-cbc">AES-256-CBC</option>
            </select>
          </div>
        )}
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">需要确认接收</div>
            <div className="setting-desc">接收文件前需要手动确认</div>
          </div>
          <ToggleSwitch
            value={localSettings.requireConfirmation}
            onChange={(v) => {
              handleChange('requireConfirmation', v);
              handleChange('autoAccept', !v);
            }}
          />
        </div>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">自动接受传输</div>
            <div className="setting-desc">自动接受所有传输请求（不推荐）</div>
          </div>
          <ToggleSwitch
            value={localSettings.autoAccept}
            onChange={(v) => {
              handleChange('autoAccept', v);
              handleChange('requireConfirmation', !v);
            }}
          />
        </div>
      </div>

      <div className="settings-section">
        <h3 className="settings-section-title">📤 传输设置</h3>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">断点续传</div>
            <div className="setting-desc">传输中断后自动继续</div>
          </div>
          <ToggleSwitch
            value={localSettings.autoResume}
            onChange={(v) => handleChange('autoResume', v)}
          />
        </div>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">最大并发传输数</div>
            <div className="setting-desc">同时进行的传输任务数量</div>
          </div>
          <select
            value={localSettings.maxConcurrentTransfers}
            onChange={(e) => handleChange('maxConcurrentTransfers', parseInt(e.target.value))}
            style={{ width: '120px' }}
          >
            <option value={1}>1</option>
            <option value={3}>3</option>
            <option value={5}>5</option>
            <option value={10}>10</option>
          </select>
        </div>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">文件分片大小</div>
            <div className="setting-desc">较大的分片可以提高大文件传输效率</div>
          </div>
          <select
            value={localSettings.chunkSize}
            onChange={(e) => handleChange('chunkSize', parseInt(e.target.value))}
            style={{ width: '150px' }}
          >
            <option value={1024 * 1024}>1 MB</option>
            <option value={1024 * 1024 * 4}>4 MB</option>
            <option value={1024 * 1024 * 8}>8 MB</option>
            <option value={1024 * 1024 * 16}>16 MB</option>
          </select>
        </div>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">允许广播发送</div>
            <div className="setting-desc">允许向所有在线设备广播文件</div>
          </div>
          <ToggleSwitch
            value={localSettings.broadcastEnabled}
            onChange={(v) => handleChange('broadcastEnabled', v)}
          />
        </div>
      </div>

      <div className="settings-section">
        <h3 className="settings-section-title">🌐 网络设置</h3>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">设备发现端口</div>
            <div className="setting-desc">UDP端口，用于设备发现</div>
          </div>
          <input
            type="number"
            value={localSettings.discoveryPort}
            onChange={(e) => handleChange('discoveryPort', parseInt(e.target.value))}
            style={{ width: '120px' }}
            min={1024}
            max={65535}
          />
        </div>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">文件传输端口</div>
            <div className="setting-desc">TCP端口，用于文件传输</div>
          </div>
          <input
            type="number"
            value={localSettings.transferPort}
            onChange={(e) => handleChange('transferPort', parseInt(e.target.value))}
            style={{ width: '120px' }}
            min={1024}
            max={65535}
          />
        </div>
      </div>

      <div className="settings-section">
        <h3 className="settings-section-title">ℹ️ 关于</h3>
        <div className="setting-item">
          <div className="setting-label">
            <div className="setting-name">局域网文件传输</div>
            <div className="setting-desc">版本 1.0.0</div>
            <div className="setting-desc" style={{ marginTop: '8px', color: 'var(--text-secondary)' }}>
              端对端加密 · 不经过服务器 · 安全可控
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Settings;
