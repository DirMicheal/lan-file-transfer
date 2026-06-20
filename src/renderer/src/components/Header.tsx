import React from 'react';
import { useAppStore } from '../store/useAppStore';

const Header: React.FC = () => {
  const { settings, isLoading, setShowHelp } = useAppStore();

  const handleHelp = () => {
    setShowHelp(true);
  };

  return (
    <header className="header">
      <div className="header-title">
        <div className="header-icon">📡</div>
        <span>局域网文件传输</span>
        {settings && (
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: '8px' }}>
            ({settings.deviceName})
          </span>
        )}
      </div>
      <div className="header-actions">
        {isLoading && <div className="loading-spinner" style={{ width: '24px', height: '24px' }} />}
        <button
          className="btn btn-secondary"
          onClick={handleHelp}
          style={{ marginLeft: '8px', padding: '6px 12px', fontSize: '13px' }}
        >
          ❓ 帮助
        </button>
      </div>
    </header>
  );
};

export default Header;
