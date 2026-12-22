import { useEffect, useState } from 'react';

declare global {
  interface Window { Capacitor?: { isNativePlatform?: () => boolean } }
}

const BREAKPOINT = 768; // px - below this, the compact native-style app shell replaces the website chrome

function computeIsAppMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.Capacitor?.isNativePlatform?.()) return true;
  return window.innerWidth < BREAKPOINT;
}

/**
 * True when running inside the Capacitor Android app, or when the viewport is narrow enough
 * that the person is almost certainly on a phone. Drives the switch between the marketing/desktop
 * chrome (Navbar + Footer + AssistantWidget) and the compact native-style AppShell
 * (top app bar + bottom tab bar, no footer).
 */
export function useIsAppMode(): boolean {
  const [appMode, setAppMode] = useState(computeIsAppMode);
  useEffect(() => {
    if (window.Capacitor?.isNativePlatform?.()) return; // native: never changes at runtime
    const onResize = () => setAppMode(computeIsAppMode());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return appMode;
}
