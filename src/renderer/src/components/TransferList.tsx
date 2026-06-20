import React from 'react';
import { useAppStore } from '../store/useAppStore';
import { TransferTask } from '@shared/types';
import { formatBytes, formatSpeed } from '@shared/utils';

const TransferList: React.FC = () => {
  const { transfers, clearTransfers, addNotification, pauseAllTransfers, resumeAllTransfers } = useAppStore();

  const handlePause = async (taskId: string) => {
    await window.lanTransferAPI.pauseTransfer(taskId);
  };

  const handleResume = async (taskId: string) => {
    await window.lanTransferAPI.resumeTransfer(taskId);
  };

  const handleCancel = async (taskId: string) => {
    await window.lanTransferAPI.cancelTransfer(taskId);
  };

  const handleClear = async () => {
    await window.lanTransferAPI.clearTransfers();
    clearTransfers();
    addNotification('success', '已清除历史记录');
  };

  const handleOpenDownloads = async () => {
    try {
      await window.lanTransferAPI.openDownloadDir();
    } catch (err) {
      addNotification('error', '打开下载目录失败');
    }
  };

  const handlePauseAll = async () => {
    await pauseAllTransfers();
  };

  const handleResumeAll = async () => {
    await resumeAllTransfers();
  };

  const hasTransferring = transfers.some((t) => t.status === 'transferring');
  const hasPaused = transfers.some((t) => t.status === 'paused');

  const getStatusText = (status: TransferTask['status']) => {
    const map: Record<string, string> = {
      pending: '等待确认',
      waiting: '等待对方响应',
      transferring: '传输中',
      paused: '已暂停',
      completed: '已完成',
      failed: '失败',
      cancelled: '已取消',
      rejected: '已拒绝',
    };
    return map[status] || status;
  };

  const getFileIcon = (type: string) => {
    if (type.startsWith('image/')) return '🖼️';
    if (type.startsWith('video/')) return '🎬';
    if (type.startsWith('audio/')) return '🎵';
    if (type.includes('pdf')) return '📄';
    if (type.includes('word') || type.includes('document')) return '📝';
    if (type.includes('excel') || type.includes('spreadsheet')) return '📊';
    if (type.includes('zip') || type.includes('rar') || type.includes('compressed')) return '📦';
    return '📁';
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">传输管理</h1>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={handleOpenDownloads}>
            📂 打开下载目录
          </button>
          {hasTransferring && (
            <button className="btn btn-secondary" onClick={handlePauseAll}>
              ⏸️ 暂停所有
            </button>
          )}
          {hasPaused && (
            <button className="btn btn-secondary" onClick={handleResumeAll}>
              ▶️ 继续所有
            </button>
          )}
          <button className="btn btn-secondary" onClick={handleClear}>
            🗑️ 清除历史
          </button>
        </div>
      </div>

      {transfers.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">📭</div>
          <div className="empty-state-title">暂无传输记录</div>
          <div className="empty-state-desc">选择设备并发送文件开始传输</div>
        </div>
      ) : (
        <div className="transfer-list">
          {transfers.map((task) => (
            <div key={task.id} className="transfer-item">
              <div className="transfer-icon">{getFileIcon(task.file.type)}</div>
              <div className="transfer-info">
                <div className="transfer-name">
                  {task.file.name}
                  {task.resumed && (
                    <span style={{ fontSize: '11px', color: 'var(--accent-warning)', marginLeft: '8px' }}>
                      ⏯️ 断点续传
                    </span>
                  )}
                </div>
                <div className="transfer-meta">
                  <span>{formatBytes(task.transferredBytes)} / {formatBytes(task.totalBytes)}</span>
                  <span>{task.type === 'send' ? '📤 发送到' : '📥 接收自'}: {task.targetDevice.name}</span>
                  {task.speed > 0 && <span>{formatSpeed(task.speed)}</span>}
                  <span className={`status-badge ${task.status}`}>
                    {getStatusText(task.status)}
                  </span>
                  {task.error && (
                    <span style={{ color: 'var(--accent-danger)', fontSize: '11px' }}>
                      ⚠️ {task.error}
                    </span>
                  )}
                </div>
                {task.status === 'transferring' && (
                  <div className="transfer-progress-bar">
                    <div
                      className="transfer-progress-fill"
                      style={{ width: `${task.progress}%` }}
                    />
                  </div>
                )}
              </div>
              <div className="transfer-actions">
                {task.status === 'transferring' && (
                  <button
                    className="action-btn"
                    onClick={() => handlePause(task.id)}
                    title="暂停"
                  >
                    ⏸️
                  </button>
                )}
                {task.status === 'paused' && (
                  <button
                    className="action-btn"
                    onClick={() => handleResume(task.id)}
                    title="继续"
                  >
                    ▶️
                  </button>
                )}
                {['transferring', 'paused', 'waiting', 'pending'].includes(task.status) && (
                  <button
                    className="action-btn"
                    onClick={() => handleCancel(task.id)}
                    title="取消"
                  >
                    ❌
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default TransferList;
