import React, { useState, useEffect } from 'react';
import { useAppStore } from './store/useAppStore';
import DeviceList from './components/DeviceList';
import TransferList from './components/TransferList';
import Settings from './components/Settings';
import Notifications from './components/Notifications';
import TransferRequestModal from './components/TransferRequestModal';
import HelpModal from './components/HelpModal';
import Header from './components/Header';
import { Device, TransferTask, AppSettings, TransferRequest } from '@shared/types';

type TabType = 'devices' | 'transfers' | 'settings';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabType>('devices');
  const {
    loadInitialData,
    setDevices,
    updateTransfer,
    addPendingRequest,
    setSettings,
    devices,
    pendingRequests,
  } = useAppStore();

  useEffect(() => {
    loadInitialData();

    const cleanupDeviceUpdated = window.lanTransferAPI.onDeviceUpdated((updatedDevices: Device[]) => {
      setDevices(updatedDevices);
    });

    const cleanupTransferUpdated = window.lanTransferAPI.onTransferUpdated((task: TransferTask | TransferTask[]) => {
      if (Array.isArray(task)) {
        task.forEach((t) => updateTransfer(t));
      } else {
        updateTransfer(task);
      }
    });

    const cleanupTransferRequest = window.lanTransferAPI.onTransferRequest((request: TransferRequest) => {
      addPendingRequest(request);
    });

    const cleanupSettingsUpdated = window.lanTransferAPI.onSettingsUpdated((settings: AppSettings) => {
      setSettings(settings);
    });

    return () => {
      cleanupDeviceUpdated();
      cleanupTransferUpdated();
      cleanupTransferRequest();
      cleanupSettingsUpdated();
    };
  }, []);

  const renderTabContent = () => {
    switch (activeTab) {
      case 'devices':
        return <DeviceList />;
      case 'transfers':
        return <TransferList />;
      case 'settings':
        return <Settings />;
      default:
        return null;
    }
  };

  return (
    <div className="app-container">
      <Header />
      <div className="main-content">
        <aside className="sidebar">
          <div
            className={`sidebar-item ${activeTab === 'devices' ? 'active' : ''}`}
            onClick={() => setActiveTab('devices')}
          >
            <span>🖥️</span>
            <span>设备列表</span>
            {devices.length > 0 && (
              <span style={{ marginLeft: 'auto', background: 'var(--accent-primary)', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', color: 'white' }}>
                {devices.length}
              </span>
            )}
          </div>
          <div
            className={`sidebar-item ${activeTab === 'transfers' ? 'active' : ''}`}
            onClick={() => setActiveTab('transfers')}
          >
            <span>📤</span>
            <span>传输管理</span>
            {pendingRequests.length > 0 && (
              <span style={{ marginLeft: 'auto', background: 'var(--accent-warning)', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', color: 'var(--bg-primary)' }}>
                {pendingRequests.length}
              </span>
            )}
          </div>
          <div
            className={`sidebar-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <span>⚙️</span>
            <span>设置</span>
          </div>
        </aside>

        <main className="content-area tab-content">{renderTabContent()}</main>
      </div>

      <TransferRequestModal />
      <HelpModal />
      <Notifications />
    </div>
  );
};

export default App;
