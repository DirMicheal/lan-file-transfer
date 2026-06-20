import { create } from 'zustand';
import { Device, TransferTask, AppSettings, TransferRequest } from '@shared/types';

interface AppState {
  devices: Device[];
  transfers: TransferTask[];
  settings: AppSettings | null;
  pendingRequests: TransferRequest[];
  selectedDevice: Device | null;
  isDragging: boolean;
  isLoading: boolean;
  error: string | null;
  showHelp: boolean;
  notifications: Array<{ id: string; type: 'success' | 'error' | 'info'; message: string }>;

  setDevices: (devices: Device[]) => void;
  setTransfers: (transfers: TransferTask[]) => void;
  setSettings: (settings: AppSettings) => void;
  updateSettings: (settings: Partial<AppSettings>) => Promise<void>;
  setSelectedDevice: (device: Device | null) => void;
  setIsDragging: (isDragging: boolean) => void;
  setIsLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  setShowHelp: (show: boolean) => void;

  addTransfer: (task: TransferTask) => void;
  updateTransfer: (task: TransferTask) => void;
  clearTransfers: () => void;
  pauseAllTransfers: () => Promise<void>;
  resumeAllTransfers: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  addPendingRequest: (request: TransferRequest) => void;
  removePendingRequest: (taskId: string) => void;
  acceptRequest: (taskId: string) => Promise<void>;
  rejectRequest: (taskId: string, reason?: string) => Promise<void>;

  sendFile: (filePath: string, device: Device) => Promise<void>;
  broadcastFile: (filePath: string, devices: Device[]) => Promise<void>;

  addNotification: (type: 'success' | 'error' | 'info', message: string) => void;
  removeNotification: (id: string) => void;

  loadInitialData: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  devices: [],
  transfers: [],
  settings: null,
  pendingRequests: [],
  selectedDevice: null,
  isDragging: false,
  isLoading: false,
  error: null,
  showHelp: false,
  notifications: [],

  setDevices: (devices) => set({ devices }),
  setTransfers: (transfers) => set({ transfers }),
  setSettings: (settings) => set({ settings }),
  updateSettings: async (settings) => {
    try {
      const updatedSettings = await window.lanTransferAPI.updateSettings(settings);
      set({ settings: updatedSettings });
      get().addNotification('success', '设置已更新');
    } catch (err) {
      get().addNotification('error', '更新设置失败');
    }
  },
  clearTransfers: () => set({ transfers: [] }),
  setSelectedDevice: (selectedDevice) => set({ selectedDevice }),
  setIsDragging: (isDragging) => set({ isDragging }),
  setIsLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error }),
  setShowHelp: (show) => set({ showHelp: show }),

  pauseAllTransfers: async () => {
    try {
      await window.lanTransferAPI.pauseAllTransfers();
      get().addNotification('info', '已暂停所有传输');
    } catch (err) {
      get().addNotification('error', '暂停传输失败');
    }
  },

  resumeAllTransfers: async () => {
    try {
      await window.lanTransferAPI.resumeAllTransfers();
      get().addNotification('info', '已继续所有传输');
    } catch (err) {
      get().addNotification('error', '继续传输失败');
    }
  },

  refreshDevices: async () => {
    try {
      set({ isLoading: true });
      const devices = await window.lanTransferAPI.refreshDevices();
      set({ devices });
      get().addNotification('success', `已刷新，发现 ${devices.length} 台设备`);
    } catch (err) {
      get().addNotification('error', '刷新设备列表失败');
    } finally {
      set({ isLoading: false });
    }
  },

  addTransfer: (task) => {
    const transfers = [...get().transfers, task];
    set({ transfers });
  },

  updateTransfer: (task) => {
    const transfers = get().transfers.map((t) =>
      t.id === task.id ? { ...t, ...task } : t
    );
    if (!transfers.find((t) => t.id === task.id)) {
      transfers.push(task);
    }
    set({ transfers });
  },

  addPendingRequest: (request) => {
    const exists = get().pendingRequests.find((r) => r.id === request.id);
    if (!exists) {
      set({ pendingRequests: [...get().pendingRequests, request] });
      get().addNotification('info', `收到来自 ${request.fromDevice.name} 的文件传输请求`);
    }
  },

  removePendingRequest: (taskId) => {
    set({
      pendingRequests: get().pendingRequests.filter((r) => r.id !== taskId),
    });
  },

  acceptRequest: async (taskId) => {
    try {
      await window.lanTransferAPI.acceptTransfer(taskId);
      get().removePendingRequest(taskId);
      get().addNotification('success', '已接受传输请求');
    } catch (err) {
      get().addNotification('error', '接受请求失败');
    }
  },

  rejectRequest: async (taskId, reason) => {
    try {
      await window.lanTransferAPI.rejectTransfer(taskId, reason);
      get().removePendingRequest(taskId);
      get().addNotification('info', '已拒绝传输请求');
    } catch (err) {
      get().addNotification('error', '拒绝请求失败');
    }
  },

  sendFile: async (filePath, device) => {
    try {
      set({ isLoading: true });
      const task = await window.lanTransferAPI.sendFile(filePath, device);
      get().addTransfer(task);
      get().addNotification('success', `已向 ${device.name} 发送文件`);
    } catch (err) {
      get().addNotification('error', '发送文件失败');
    } finally {
      set({ isLoading: false });
    }
  },

  broadcastFile: async (filePath, devices) => {
    try {
      set({ isLoading: true });
      const tasks = await window.lanTransferAPI.broadcastFile(filePath, devices);
      tasks.forEach((task: TransferTask) => get().addTransfer(task));
      get().addNotification('success', `已向 ${devices.length} 台设备广播文件`);
    } catch (err) {
      get().addNotification('error', '广播文件失败');
    } finally {
      set({ isLoading: false });
    }
  },

  addNotification: (type, message) => {
    const id = Date.now().toString();
    set({
      notifications: [...get().notifications, { id, type, message }],
    });
    setTimeout(() => {
      get().removeNotification(id);
    }, 5000);
  },

  removeNotification: (id) => {
    set({
      notifications: get().notifications.filter((n) => n.id !== id),
    });
  },

  loadInitialData: async () => {
    try {
      set({ isLoading: true });
      const [settings, devices, transfers] = await Promise.all([
        window.lanTransferAPI.getSettings(),
        window.lanTransferAPI.getDevices(),
        window.lanTransferAPI.getTransfers(),
      ]);
      set({ settings, devices, transfers });
    } catch (err) {
      get().addNotification('error', '加载数据失败');
    } finally {
      set({ isLoading: false });
    }
  },
}));
