import React from 'react';
import { useAppStore } from '../store/useAppStore';

const Notifications: React.FC = () => {
  const { notifications, removeNotification } = useAppStore();

  const getIcon = (type: string) => {
    switch (type) {
      case 'success':
        return '✅';
      case 'error':
        return '❌';
      case 'info':
      default:
        return 'ℹ️';
    }
  };

  if (notifications.length === 0) return null;

  return (
    <div className="notification-container">
      {notifications.map((notification) => (
        <div
          key={notification.id}
          className={`notification ${notification.type}`}
          onClick={() => removeNotification(notification.id)}
        >
          <span style={{ fontSize: '18px' }}>{getIcon(notification.type)}</span>
          <span>{notification.message}</span>
        </div>
      ))}
    </div>
  );
};

export default Notifications;
