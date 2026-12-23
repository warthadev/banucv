// src/react/hook/usecloudscreensize.ts
import { useState, useEffect, useRef, useCallback } from 'react';

export type ScreenSize = 'mobile' | 'tablet' | 'desktop';

const getBreakpoint = (): ScreenSize => {
  if (typeof window === 'undefined') return 'desktop';
  const width = window.innerWidth;
  const height = window.innerHeight;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
  if (coarsePointer && Math.min(width, height) < 600) return 'mobile';
  if (width < 600) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
};

const isCurrentlyFullscreen = () => {
  const documentWithWebkit = document as Document & { webkitFullscreenElement?: Element | null };
  return !!document.fullscreenElement || !!documentWithWebkit.webkitFullscreenElement;
};

export const useCloudScreenSize = (): ScreenSize => {
  const [screenSize, setScreenSize] = useState<ScreenSize>(() => getBreakpoint());
  const screenSizeRef = useRef(screenSize);

  useEffect(() => {
    screenSizeRef.current = screenSize;
  }, [screenSize]);

  const updateScreenSize = useCallback(() => {
    if (isCurrentlyFullscreen()) return;
    const next = getBreakpoint();
    if (screenSizeRef.current !== next) setScreenSize(next);
  }, []);

  useEffect(() => {
    updateScreenSize();

    const handleResize = () => updateScreenSize();
    const handleFullscreenChange = () => setTimeout(updateScreenSize, 350);
    const handleOrientationChange = () => setTimeout(updateScreenSize, 400);

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleOrientationChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleOrientationChange);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, [updateScreenSize]);

  return screenSize;
};

