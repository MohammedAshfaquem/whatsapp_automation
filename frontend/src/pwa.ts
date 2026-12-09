import { fetchApi } from './api/client';

export function registerPwa() {
  if ('serviceWorker' in navigator && window.isSecureContext) {
    return navigator.serviceWorker.register('/app/sw.js', {scope: '/app/'});
  }
  return Promise.reject(new Error('Use HTTPS in a browser that supports notifications.'));
}

async function registration() {
  await registerPwa();
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Open the app at /app/ and try again.')), 12000)),
  ]);
}

export async function pushEnabled() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration('/app/');
  return Boolean(await reg?.pushManager.getSubscription());
}

export async function enablePush() {
  if (!('Notification' in window) || !('PushManager' in window)) throw new Error('Push notifications are unavailable in this browser. Use Chrome on Android.');
  // Ask from the user's button tap, before network work (required by mobile browsers).
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Allow notifications in your browser’s site settings, then try again.');
  const config = await fetchApi<{enabled: boolean; public_key: string}>('/api/push/config/');
  if (!config.enabled) throw new Error('Notifications need to be configured on the server first.');
  const reg = await registration();
  const key = config.public_key.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(key + '='.repeat((4 - key.length % 4) % 4)), char => char.charCodeAt(0));
  const subscription = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: bytes});
  await fetchApi('/api/push/subscription/', {method: 'POST', body: JSON.stringify(subscription.toJSON())});
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration('/app/');
  const subscription = await reg?.pushManager.getSubscription();
  if (subscription) {
    await fetchApi('/api/push/subscription/', {method: 'DELETE', body: JSON.stringify(subscription.toJSON())});
    await subscription.unsubscribe();
  }
}

export async function syncPush() {
  if (!await pushEnabled()) return;
  const reg = await navigator.serviceWorker.getRegistration('/app/');
  const subscription = await reg?.pushManager.getSubscription();
  if (subscription) await fetchApi('/api/push/subscription/', {method: 'POST', body: JSON.stringify(subscription.toJSON())});
}
