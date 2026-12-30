import type { DesktopUpdateState } from '@braintrust/shared';

export interface BrainTrustDesktopBridge {
  isDesktop: true;
  platform: string;
  openMiniWindow: () => Promise<boolean>;
  closeMiniWindow: () => Promise<boolean>;
  toggleMiniWindow: () => Promise<boolean>;
  isMiniWindowOpen: () => Promise<boolean>;
  focusMainWindow: () => Promise<boolean>;
  getZoomFactor: () => Promise<number>;
  setZoomFactor: (factor: number) => Promise<number>;
  resetZoom: () => Promise<number>;
  openDataFolder: () => Promise<boolean>;
  pickDirectory: () => Promise<string | null>;
  getAutoLaunch: () => Promise<{ supported: boolean; enabled: boolean }>;
  setAutoLaunch: (enabled: boolean) => Promise<{ supported: boolean; enabled: boolean }>;
  notify: (title: string, body: string) => Promise<boolean>;
  getUpdateState: () => Promise<DesktopUpdateState>;
  checkForUpdates: () => Promise<DesktopUpdateState>;
  downloadUpdate: () => Promise<DesktopUpdateState>;
  installUpdate: () => Promise<boolean>;
  openExternal: (url: string) => Promise<boolean>;
  onMiniWindowChanged: (callback: (isOpen: boolean) => void) => () => void;
  onOpenQuickCapture: (callback: () => void) => () => void;
  onZoomChanged: (callback: (factor: number) => void) => () => void;
  onUpdateStateChanged: (callback: (state: DesktopUpdateState) => void) => () => void;
}

export function getDesktopBridge(): BrainTrustDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { braintrustDesktop?: BrainTrustDesktopBridge }).braintrustDesktop;
  return candidate && candidate.isDesktop === true ? candidate : null;
}
