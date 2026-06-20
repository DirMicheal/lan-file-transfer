import type { LanTransferAPI } from '../../preload/preload';

declare global {
  interface Window {
    lanTransferAPI: LanTransferAPI;
  }

  interface File {
    path: string;
  }
}

export {};
