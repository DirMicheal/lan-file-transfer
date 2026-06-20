import React from 'react';
import { useAppStore } from '../store/useAppStore';
import { formatBytes } from '@shared/utils';

const TransferRequestModal: React.FC = () => {
  const { pendingRequests, acceptRequest, rejectRequest } = useAppStore();

  if (pendingRequests.length === 0) return null;

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <h2 className="modal-title">📥 传输请求</h2>
        </div>

        <div>
          {pendingRequests.map((request) => (
            <div key={request.id} className="file-request-item">
              <div className="file-request-header">
                <div className="file-request-info">
                  <h4>{request.file.name}</h4>
                  <p>
                    来自: {request.fromDevice.name} ({request.fromDevice.ip})
                  </p>
                  <p>大小: {formatBytes(request.file.size)}</p>
                </div>
              </div>
              <div className="file-request-actions">
                <button
                  className="btn btn-success"
                  onClick={() => acceptRequest(request.id)}
                >
                  ✅ 接受
                </button>
                <button
                  className="btn btn-danger"
                  onClick={() => rejectRequest(request.id)}
                >
                  ❌ 拒绝
                </button>
              </div>
            </div>
          ))}
        </div>

        {pendingRequests.length > 1 && (
          <div style={{ marginTop: '20px', display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
            <button
              className="btn btn-secondary"
              onClick={async () => {
                for (const req of pendingRequests) {
                  await rejectRequest(req.id);
                }
              }}
            >
              全部拒绝
            </button>
            <button
              className="btn btn-primary"
              onClick={async () => {
                for (const req of pendingRequests) {
                  await acceptRequest(req.id);
                }
              }}
            >
              全部接受
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default TransferRequestModal;
