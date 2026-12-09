import { afterEach, expect, it, vi } from 'vitest';
import { enablePush, disablePush, pushEnabled } from '../src/pwa';
import { fetchApi } from '../src/api/client';

vi.mock('../src/api/client', () => ({fetchApi: vi.fn()}));
afterEach(() => {vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks();});

function browser() {
  const subscription = {toJSON: () => ({endpoint: 'https://fcm.googleapis.com/test', keys: {}}), unsubscribe: vi.fn().mockResolvedValue(true)};
  const reg = {pushManager: {getSubscription: vi.fn().mockResolvedValue(null), subscribe: vi.fn().mockResolvedValue(subscription)}};
  Object.defineProperty(navigator, 'serviceWorker', {configurable: true, value: {
    register: vi.fn().mockResolvedValue(reg), ready: Promise.resolve(reg), getRegistration: vi.fn().mockResolvedValue(reg),
  }});
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', {permission: 'granted', requestPermission: vi.fn().mockResolvedValue('granted')});
  return {reg, subscription};
}

it('subscribes through the service worker and saves the device on the backend', async () => {
  const {reg} = browser();
  vi.mocked(fetchApi).mockResolvedValueOnce({enabled: true, public_key: 'BAECAw'}).mockResolvedValueOnce({ok: true});
  await enablePush();
  expect(reg.pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({userVisibleOnly: true}));
  expect(fetchApi).toHaveBeenLastCalledWith('/api/push/subscription/', expect.objectContaining({method: 'POST'}));
});

it('does not subscribe when permission is denied', async () => {
  const {reg} = browser();
  vi.mocked(Notification.requestPermission).mockResolvedValue('denied');
  await expect(enablePush()).rejects.toThrow('Allow notifications');
  expect(reg.pushManager.subscribe).not.toHaveBeenCalled();
});

it('removes backend delivery before unsubscribing the browser', async () => {
  const {reg, subscription} = browser();
  reg.pushManager.getSubscription.mockResolvedValue(subscription);
  await disablePush();
  expect(fetchApi).toHaveBeenLastCalledWith('/api/push/subscription/', expect.objectContaining({method: 'DELETE'}));
  expect(subscription.unsubscribe).toHaveBeenCalledOnce();
});

it('detects browser subscriptions without asking for permission', async () => {
  const {reg, subscription} = browser();
  reg.pushManager.getSubscription.mockResolvedValue(subscription);
  expect(await pushEnabled()).toBe(true);
  expect(Notification.requestPermission).not.toHaveBeenCalled();
});
