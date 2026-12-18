"use client";
import { useEffect, useSyncExternalStore } from 'react';
import { WifiOff } from 'lucide-react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/**
 * Registers the service worker that makes the app open without a connection,
 * and shows a banner while offline so it's clear the lists are a saved copy and
 * that changes won't stick.
 */
export default function OfflineSupport() {
  const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);

  useEffect(() => {
    // Production only: in development a caching worker gets in the way of
    // hot reload and serves stale pages.
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      // Unsupported or blocked: the app simply stays online-only.
    });
  }, []);

  if (!offline) return null;
  return (
    <div
      role="status"
      style={{
        position: 'sticky', top: 0, zIndex: 45,
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        padding: 'calc(env(safe-area-inset-top) + 8px) 16px 8px',
        background: 'var(--warning-bg)', color: 'var(--warning-fg)', borderBottom: '1px solid var(--warning-border)',
        fontSize: '0.82rem', fontWeight: 600, textAlign: 'center',
      }}
    >
      <WifiOff size={15} style={{ flexShrink: 0 }} />
      Offline — showing your last saved lists. Changes won&apos;t save.
    </div>
  );
}
