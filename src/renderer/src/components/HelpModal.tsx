import React from 'react';
import { useAppStore } from '../store/useAppStore';

const HelpModal: React.FC = () => {
  const { showHelp, setShowHelp } = useAppStore();

  if (!showHelp) return null;

  return (
    <div
      className="modal-overlay"
      onClick={() => setShowHelp(false)}
    >
      <div
        className="modal-content help-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">❓ 使用帮助</h2>
          <button
            className="modal-close"
            onClick={() => setShowHelp(false)}
          >
            ✕
          </button>
        </div>
        <div className="modal-body">
          <div className="help-section">
            <h3>📡 设备发现</h3>
            <ul>
              <li>软件启动后会自动搜索局域网中的其他设备</li>
              <li>请确保两台电脑在同一局域网内</li>
              <li>如果找不到设备，可点击"🔄 刷新列表"重新搜索</li>
              <li>确保防火墙没有阻止本软件的网络访问</li>
            </ul>
          </div>

          <div className="help-section">
            <h3>📤 发送文件</h3>
            <ul>
              <li>在设备列表中点击选择目标设备</li>
              <li>方式一：将文件拖拽到中央的虚线框内</li>
              <li>方式二：点击"📁 选择文件"按钮选择文件</li>
              <li>按住 <kbd>Shift</kbd> 点击多个设备可以多选广播发送</li>
              <li>也可以点击"📢 广播发送"直接向所有在线设备发送</li>
            </ul>
          </div>

          <div className="help-section">
            <h3>📥 接收文件</h3>
            <ul>
              <li>收到传输请求时会弹出确认窗口</li>
              <li>点击"✅ 接受"开始接收，点击"❌ 拒绝"取消</li>
              <li>在设置中可以开启"自动接受传输"</li>
              <li>文件默认保存在系统下载目录，可在设置中修改</li>
            </ul>
          </div>

          <div className="help-section">
            <h3>⏯️ 传输管理</h3>
            <ul>
              <li>在"传输管理"页面可以查看所有传输任务</li>
              <li>点击 <kbd>⏸️</kbd> 暂停单个传输，点击 <kbd>▶️</kbd> 继续</li>
              <li>可以批量"暂停所有"或"继续所有"传输</li>
              <li>支持断点续传：传输中断后重发会自动从断点继续</li>
            </ul>
          </div>

          <div className="help-section">
            <h3>🔒 安全说明</h3>
            <ul>
              <li>所有文件传输均为端对端加密，不经过任何服务器</li>
              <li>使用 RSA-2048 进行密钥交换</li>
              <li>使用 AES-256-GCM 加密文件数据</li>
              <li>每个分片进行 SHA-256 哈希校验，确保数据完整性</li>
              <li>可以在设置中关闭加密（不推荐）</li>
            </ul>
          </div>

          <div className="help-section">
            <h3>💡 常见问题</h3>
            <ul>
              <li><strong>Q:</strong> 找不到其他设备？<br /><strong>A:</strong> 检查是否在同一局域网，防火墙是否放行</li>
              <li><strong>Q:</strong> 传输速度慢？<br /><strong>A:</strong> 可以在设置中增大分片大小（大文件推荐8MB或16MB）</li>
              <li><strong>Q:</strong> 传输中断后如何续传？<br /><strong>A:</strong> 只要不清理历史记录，重新发送同一文件会自动续传</li>
              <li><strong>Q:</strong> 文件保存在哪里？<br /><strong>A:</strong> 默认在系统下载目录，可在设置-基本设置中修改</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HelpModal;
