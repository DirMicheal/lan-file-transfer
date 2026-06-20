import React, { useState, useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';
import { Device } from '@shared/types';

const DeviceList: React.FC = () => {
  const {
    devices,
    selectedDevice,
    setSelectedDevice,
    isDragging,
    setIsDragging,
    sendFile,
    broadcastFile,
    addNotification,
    refreshDevices,
  } = useAppStore();
  const [selectedDevices, setSelectedDevices] = useState<Set<string>>(new Set());

  const handleDeviceClick = (device: Device, e: React.MouseEvent) => {
    if (e.shiftKey) {
      const newSelected = new Set(selectedDevices);
      if (newSelected.has(device.id)) {
        newSelected.delete(device.id);
      } else {
        newSelected.add(device.id);
      }
      setSelectedDevices(newSelected);
    } else {
      setSelectedDevice(selectedDevice?.id === device.id ? null : device);
      setSelectedDevices(new Set());
    }
  };

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragging(false);
    }
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);

      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) return;

      const filePath = files[0].path;
      if (!filePath) {
        addNotification('error', '请从文件管理器拖拽文件');
        return;
      }

      if (selectedDevices.size > 0) {
        const targetDevices = devices.filter((d) => selectedDevices.has(d.id));
        await broadcastFile(filePath, targetDevices);
      } else if (selectedDevice) {
        await sendFile(filePath, selectedDevice);
      } else {
        addNotification('info', '请先选择一个或多个设备（按住Shift多选）');
      }
    },
    [selectedDevice, selectedDevices, devices, sendFile, broadcastFile, addNotification]
  );

  const handleSelectFiles = async () => {
    const filePaths = await window.lanTransferAPI.selectFiles();
    if (filePaths.length > 0) {
      if (selectedDevices.size > 0) {
        const targetDevices = devices.filter((d) => selectedDevices.has(d.id));
        for (const filePath of filePaths) {
          await broadcastFile(filePath, targetDevices);
        }
      } else if (selectedDevice) {
        for (const filePath of filePaths) {
          await sendFile(filePath, selectedDevice);
        }
      } else {
        addNotification('info', '请先选择一个或多个设备（按住Shift多选）');
      }
    }
  };

  const handleBroadcastAll = async () => {
    if (devices.length === 0) {
      addNotification('info', '当前没有发现其他设备');
      return;
    }

    const filePaths = await window.lanTransferAPI.selectFiles();
    if (filePaths.length > 0) {
      for (const filePath of filePaths) {
        await broadcastFile(filePath, devices);
      }
    }
  };

  const handleRefresh = async () => {
    await refreshDevices();
  };

  const getDeviceIcon = (os?: string) => {
    if (!os) return '💻';
    if (os.includes('win')) return '🪟';
    if (os.includes('mac')) return '🍎';
    if (os.includes('linux')) return '🐧';
    return '💻';
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">在线设备</h1>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button className="btn btn-secondary" onClick={handleRefresh}>
            🔄 刷新列表
          </button>
          <button className="btn btn-secondary" onClick={handleSelectFiles}>
            📁 选择文件
          </button>
          <button className="btn btn-primary" onClick={handleBroadcastAll}>
            📢 广播发送
          </button>
        </div>
      </div>

      <div
        className={`drop-zone ${isDragging ? 'drag-over' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleSelectFiles}
      >
        <div className="drop-zone-icon">📁</div>
        <div className="drop-zone-title">
          {isDragging ? '释放文件开始传输' : '拖拽文件到此处'}
        </div>
        <div className="drop-zone-desc">
          {selectedDevice
            ? `将发送到: ${selectedDevice.name}`
            : selectedDevices.size > 0
            ? `将广播到: ${selectedDevices.size} 台设备`
            : '先选择设备，然后拖拽文件或点击选择文件'}
        </div>
      </div>

      {selectedDevices.size > 0 && (
        <div style={{ marginBottom: '20px', padding: '12px 16px', background: 'var(--bg-tertiary)', borderRadius: '8px' }}>
          已选择 {selectedDevices.size} 台设备（按住 Shift 点击设备多选）
        </div>
      )}

      {devices.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">🔍</div>
          <div className="empty-state-title">正在搜索局域网设备...</div>
          <div className="empty-state-desc">
            请确保其他设备也打开了本软件，并且在同一局域网内
          </div>
        </div>
      ) : (
        <div className="device-list">
          {devices.map((device) => (
            <div
              key={device.id}
              className={`device-card ${selectedDevice?.id === device.id || selectedDevices.has(device.id) ? 'selected' : ''}`}
              onClick={(e) => handleDeviceClick(device, e)}
            >
              <div className="device-status" />
              <div className="device-icon">{getDeviceIcon(device.os)}</div>
              <div className="device-name">{device.name}</div>
              <div className="device-ip">{device.ip}</div>
              <span className="device-os">{device.os || 'Unknown'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default DeviceList;
