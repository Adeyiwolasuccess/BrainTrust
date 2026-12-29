import { useCallback, useEffect, useRef, useState } from 'react';
import type { Theme } from '@braintrust/shared';
import { getDesktopBridge } from '../lib/desktop.js';

interface DocumentPictureInPictureWindowOptions {
  width?: number;
  height?: number;
}

interface DocumentPictureInPictureApi {
  requestWindow: (options?: DocumentPictureInPictureWindowOptions) => Promise<Window>;
  window?: Window | null;
}

function getDocumentPip(): DocumentPictureInPictureApi | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi })
    .documentPictureInPicture;
  return candidate && typeof candidate.requestWindow === 'function' ? candidate : null;
}

function cloneStylesIntoWindow(targetDoc: Document): void {
  // Copy <link rel="stylesheet"> tags (Google Fonts + Vite CSS bundle)
  for (const link of Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))) {
    const clone = targetDoc.createElement('link');
    clone.rel = 'stylesheet';
    clone.href = link.href;
    targetDoc.head.appendChild(clone);
  }

  // Copy accessible inline/dev <style> rules (Tailwind v4 dev styles)
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.ownerNode instanceof HTMLLinkElement) continue;
    try {
      const rules = Array.from(sheet.cssRules).map((r) => r.cssText).join('\n');
      if (!rules) continue;
      const style = targetDoc.createElement('style');
      style.textContent = rules;
      targetDoc.head.appendChild(style);
    } catch {
      // Cross-origin stylesheet — already handled by <link> clone above
    }
  }
}

export function useMiniWindow({
  theme,
  onToast,
}: {
  theme: Theme;
  onToast: (message: string) => void;
}) {
  const desktop = getDesktopBridge();
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [isNativeMiniOpen, setIsNativeMiniOpen] = useState(false);
  const pipWindowRef = useRef<Window | null>(null);
  const popupWindowRef = useRef<Window | null>(null);
  const isPipSupported = desktop !== null || getDocumentPip() !== null;
  const isMiniOpen = desktop ? isNativeMiniOpen : (pipContainer !== null || isPopupOpen);

  // Sync native Electron mini window state
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    desktop.isMiniWindowOpen().then((open) => {
      if (active) setIsNativeMiniOpen(open);
    }).catch(() => {});
    const unsub = desktop.onMiniWindowChanged((open) => {
      setIsNativeMiniOpen(open);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [desktop]);

  // Keep PiP document theme synced live with White/Dark Mode
  useEffect(() => {
    const pipWin = pipWindowRef.current;
    if (pipWin && !pipWin.closed) {
      pipWin.document.documentElement.classList.toggle('dark', theme === 'dark');
    }
  }, [theme, pipContainer]);

  // Monitor fallback pop-out closure
  useEffect(() => {
    if (!isPopupOpen || desktop) return;
    const interval = window.setInterval(() => {
      if (!popupWindowRef.current || popupWindowRef.current.closed) {
        popupWindowRef.current = null;
        setIsPopupOpen(false);
      }
    }, 600);
    return () => window.clearInterval(interval);
  }, [isPopupOpen, desktop]);

  const closeMiniWindow = useCallback(() => {
    if (desktop) {
      void desktop.closeMiniWindow();
      return;
    }
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
    }
    pipWindowRef.current = null;
    setPipContainer(null);

    if (popupWindowRef.current && !popupWindowRef.current.closed) {
      popupWindowRef.current.close();
    }
    popupWindowRef.current = null;
    setIsPopupOpen(false);
  }, [desktop]);

  // Clean up any open PiP window if the main tab closes
  useEffect(() => {
    if (desktop) return;
    const handleUnload = () => {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [desktop]);

  const openPopupFallback = useCallback(() => {
    if (popupWindowRef.current && !popupWindowRef.current.closed) {
      popupWindowRef.current.focus();
      return;
    }
    const popup = window.open(
      '/?mini=1',
      'braintrust_mini_timer',
      'popup=yes,width=372,height=276,resizable=yes',
    );
    if (!popup) {
      onToast('Popup blocked — allow popups for localhost to open the Mini Timer window.');
      return;
    }
    popupWindowRef.current = popup;
    setIsPopupOpen(true);
    popup.focus();
    onToast('Opened Mini Timer pop-out window.');
  }, [onToast]);

  const openMiniWindow = useCallback(() => {
    if (desktop) {
      void desktop.openMiniWindow();
      return;
    }
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.focus();
      return;
    }
    if (popupWindowRef.current && !popupWindowRef.current.closed) {
      popupWindowRef.current.focus();
      return;
    }

    const docPip = getDocumentPip();
    if (!docPip) {
      openPopupFallback();
      return;
    }

    // Call requestWindow synchronously inside the user gesture handler
    docPip
      .requestWindow({ width: 364, height: 256 })
      .then((pipWin) => {
        pipWindowRef.current = pipWin;
        pipWin.document.title = 'BrainTrust — Mini Timer';
        pipWin.document.documentElement.classList.toggle('dark', theme === 'dark');
        pipWin.document.body.style.margin = '0';
        pipWin.document.body.style.overflow = 'hidden';

        cloneStylesIntoWindow(pipWin.document);

        const mount = pipWin.document.createElement('div');
        mount.id = 'bt-pip-root';
        mount.style.height = '100vh';
        pipWin.document.body.appendChild(mount);

        pipWin.addEventListener('pagehide', () => {
          pipWindowRef.current = null;
          setPipContainer(null);
        });

        setPipContainer(mount);
        onToast('Mini Timer pinned always-on-top!');
      })
      .catch(() => {
        openPopupFallback();
      });
  }, [desktop, theme, openPopupFallback, onToast]);

  const toggleMiniWindow = useCallback(() => {
    if (desktop) {
      void desktop.toggleMiniWindow();
      return;
    }
    if (isMiniOpen) {
      closeMiniWindow();
    } else {
      openMiniWindow();
    }
  }, [desktop, isMiniOpen, closeMiniWindow, openMiniWindow]);

  return {
    isMiniOpen,
    isPipSupported,
    pipContainer,
    openMiniWindow,
    closeMiniWindow,
    toggleMiniWindow,
  };
}
