# 局域网文件传输 (LAN File Transfer)

一款安全、高效的局域网文件互传桌面端软件，基于 Electron + React + TypeScript 开发。

## ✨ 核心特性

- 🔒 **安全可控**：不经过任何服务器，纯P2P 直连传输
- 🔐 **端对端加密**：AES-256-GCM/CBC 加密，RSA-2048 密钥交换
- 🔍 **自动发现**：UDP 广播自动发现局域网设备
- 📤 **拖拽传输**：拖拽文件即可发送
- ✋ **断点续传**：传输中断后自动继续
- 📢 **广播发送**：支持向多台设备广播文件
- ⏸️ **传输管理**：暂停、继续、取消传输
- ⚙️ **灵活配置**：丰富的设置选项

## 🛠️ 技术栈

### 后端（主进程）
- **Electron** - 跨平台桌面应用框架
- **Node.js** - 网络传输、加密
- **TypeScript** - 类型安全
- **UDP** - 设备发现
- **TCP** - 文件传输

### 前端（渲染进程）
- **React 18** - UI 框架
- **TypeScript** - 类型安全
- **Zustand** - 状态管理
- **Vite** - 构建工具
- **CSS3** - 现代化 UI

### 加密算法
- **RSA-2048** - 密钥交换与签名
- **AES-256-GCM** - 数据加密（默认）
- **AES-256-CBC** - 数据加密（可选）
- **SHA-256** - 文件完整性校验

## 📦 安装与运行

### 环境要求
- Node.js >= 18.0+
- npm >= 9.0+

### 安装依赖

```bash
cd lan-file-transfer
npm install
```

### 开发模式

```bash
npm run dev
```

这将同时启动：
- 主进程 TypeScript 编译（监听模式）
- 预加载脚本 TypeScript 编译（监听模式）
- Vite 开发服务器（渲染进程）

### 生产构建

```bash
npm run build
```

### 启动应用

```bash
npm run start
```

### 打包发布

```bash
# 打包当前平台
npm run dist

# 仅打包不安装
npm run pack
```

## 📁 项目结构

```
lan-file-transfer/
├── src/
│   ├── main/                 # 主进程（Electron）
│   │   ├── main.ts          # 主进程入口
│   │   ├── services/        # 业务服务
│   │   │   ├── DiscoveryService.ts   # 设备发现服务
│   │   │   ├── TransferService.ts   # 文件传输服务
│   │   │   └── SettingsService.ts   # 设置管理服务
│   │   └── ipc/
│   │       └── index.ts       # IPC 通信处理器
│   ├── preload/              # 预加载脚本
│   │   └── preload.ts       # 暴露 API 给渲染进程
│   ├── renderer/             # 渲染进程（React）
│   │   ├── index.html
│   │   └── src/
│   │       ├── main.tsx     # React 入口
│   │       ├── App.tsx      # 主应用组件
│   │       ├── store/        # 状态管理
│   │       │   └── useAppStore.ts
│   │       ├── components/   # UI 组件
│   │       │   ├── Header.tsx
│   │       │   ├── DeviceList.tsx
│   │       │   ├── TransferList.tsx
│   │       │   ├── Settings.tsx
│   │       │   ├── Notifications.tsx
│   │       │   └── TransferRequestModal.tsx
│   │       ├── styles/
│   │       │   └── global.css
│   │       └── types/
│   │           └── electron.d.ts
│   └── shared/               # 共享代码
│       ├── types.ts          # 类型定义
│       ├── constants.ts      # 常量定义
│       ├── crypto.ts       # 加密工具
│       └── utils.ts        # 工具函数
├── dist/                       # 编译输出
├── release/                    # 打包输出
├── package.json
├── tsconfig.main.json
├── tsconfig.preload.json
├── tsconfig.renderer.json
└── vite.config.ts
└── README.md
```

## 🚀 使用说明

### 1. **启动软件**
   - 两台或多台电脑在同一局域网内分别启动本软件

### 2. **设备发现**
   - 软件启动后自动通过 UDP 广播自动发现局域网内的其他设备
   - 设备列表会实时显示在线设备

### 3. **发送文件**
   - 点击选择设备卡片选中目标设备
   - 按住 Shift 可多选设备进行广播
   - 拖拽文件到拖拽区域，或点击"选择文件"
   - 对方确认后开始传输

### 4. **接收文件**
   - 收到传输请求后弹窗提示
   - 点击"接受"开始接收
   - 点击"拒绝"则拒绝传输

### 5. **传输管理**
   - 在"传输管理"页面查看所有传输任务
   - 可暂停、继续、取消传输
   - 查看传输进度、速度、状态

### 6. **设置**
   - 设备名称、下载目录
   - 加密算法选择
   - 自动接受、断点续传等

## 🔒 安全设计

### 加密流程：

1. **密钥交换**
   - 每台设备启动时生成 RSA-2048 密钥对
   - 公钥随设备信息通过 UDP 广播
   - 发送文件前生成随机 AES-256 密钥
   - AES 密钥用接收方公钥加密后发送

2. **数据传输**
   - 文件分片（4MB/片）
   - 每片使用 AES-256-GCM 加密
   - 包含完整性校验（GCM 模式）
   - 每片 SHA-256 哈希校验

3. **完整性校验**
   - 传输完成后整体文件哈希校验
   - 确保文件完整无误

## 📝 开发说明

### 主要功能模块：

| 模块 | 说明 |
|------|------|
| 设备发现 | UDP 广播发现、心跳检测、超时清理 |
| 文件发送 | TCP 连接、文件分片、加密传输 |
| 文件接收 | 请求确认、分片接收、解密写入 |
| 传输管理 | 队列管理、进度跟踪、状态控制 |
| 广播发送 | 多设备并行传输 |
| 断点续传 | 分片确认、重传机制 |
| 传输加密 | RSA 密钥交换、AES 加密、GCM 完整性校验 |
| 基本设置 | 设备配置、网络配置、安全配置 |

### 端口说明

- **UDP 58888** - 设备发现（可配置）
- **TCP 58889** - 文件传输（可配置）

## ⚠️ 注意事项

1. **防火墙设置**：确保防火墙允许本软件访问网络
2. **同一网段**：设备需在同一局域网网段内
3. **权限**：首次运行可能需要管理员权限
4. **大文件**：建议 4GB 以上大文件使用较大分片

## 📄 许可证

MIT License

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！
