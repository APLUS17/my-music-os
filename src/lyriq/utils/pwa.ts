'use client';

/**
 * PWA lifecycle helpers:
 * - Captures `beforeinstallprompt` so the app can surface an in-context Install action
 *   (never spamming on first visit).
 * - Registers `/sw.js` in production and exposes an explicit update trigger when a new
 *   service worker is waiting, instead of silently swapping code mid-recording.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;
let initialized = false;
let reloadingForSw = false;

const installListeners = new Set<() => void>();
const updateListeners = new Set<() => void>();

function notifyInstall() {
  installListeners.forEach((fn) => fn());
}

function notifyUpdate() {
  updateListeners.forEach((fn) => fn());
}

export function canInstallApp(): boolean {
  return deferredPrompt !== null;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  installListeners.add(listener);
  return () => {
    installListeners.delete(listener);
  };
}

export async function promptInstallApp(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notifyInstall();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    return choice.outcome;
  } catch {
    return 'dismissed';
  }
}

export function hasPendingSwUpdate(): boolean {
  return waitingWorker !== null;
}

export function subscribeSwUpdate(listener: () => void): () => void {
  updateListeners.add(listener);
  return () => {
    updateListeners.delete(listener);
  };
}

export function applySwUpdate(): void {
  if (!waitingWorker) return;
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}

function setWaitingWorker(worker: ServiceWorker | null) {
  waitingWorker = worker;
  notifyUpdate();
}

export function initPwaLifecycle(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notifyInstall();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyInstall();
  });

  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadingForSw) return;
    reloadingForSw = true;
    window.location.reload();
  });

  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((registration) => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        setWaitingWorker(registration.waiting);
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            setWaitingWorker(installing);
          }
        });
      });
    })
    .catch(() => {
      /* offline support is a bonus; the app works without it */
    });
}
