import { useCallback, useEffect, useState } from 'react';

const OCC_MOTION_STORAGE_KEY = 'fleetpulse_occ_motion_paused';

function readInitialPaused(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(OCC_MOTION_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function applyOccMotionPaused(paused: boolean): void {
  if (typeof document === 'undefined') return;
  if (paused) {
    document.documentElement.setAttribute('data-occ-motion', 'paused');
  } else {
    document.documentElement.removeAttribute('data-occ-motion');
  }
}

/**
 * 全域捷運行控 2D 動態效果開關 Hook（同步 HTML attribute 與 localStorage）
 */
export function useOccMotionPreference() {
  const [motionPaused, setMotionPaused] = useState<boolean>(readInitialPaused);

  useEffect(() => {
    applyOccMotionPaused(motionPaused);
  }, [motionPaused]);

  const toggleMotionPaused = useCallback(() => {
    setMotionPaused((prev) => {
      const next = !prev;
      applyOccMotionPaused(next);
      try {
        window.localStorage.setItem(OCC_MOTION_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // 忽略受限環境之儲存錯誤
      }
      return next;
    });
  }, []);

  return { motionPaused, toggleMotionPaused };
}
