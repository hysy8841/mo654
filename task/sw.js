const DEADLINE_TAG = 'task-deadline-check';
const APP_URL = new URL('./', self.registration.scope).href;
const DB_NAME = 'mo654-task-pwa';
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('settings');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function getDeviceId() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readwrite');
    const store = tx.objectStore('settings');
    const request = store.get('deviceId');
    request.onsuccess = () => {
      let id = request.result;
      if (!id) {
        id = (crypto.randomUUID ? crypto.randomUUID() : 'dev-' + Date.now() + '-' + Math.random().toString(36).slice(2));
        store.put(id, 'deviceId');
      }
      resolve(id);
    };
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}
async function checkDeadlines() {
  if (Notification.permission !== 'granted') return;
  const deviceId = await getDeviceId();
  const endpoint = new URL('api/pwa_deadlines.php?device=' + encodeURIComponent(deviceId), self.registration.scope);
  const response = await fetch(endpoint, {credentials: 'include', cache: 'no-store'});
  if (response.status === 401) return;
  if (!response.ok) throw new Error('Deadline check failed: ' + response.status);
  const data = await response.json();
  for (const item of (data.notifications || [])) {
    await self.registration.showNotification(item.title, {
      body: item.body,
      icon: new URL('icon.svg', self.registration.scope).href,
      badge: new URL('icon.svg', self.registration.scope).href,
      tag: item.tag,
      renotify: false,
      data: {url: APP_URL}
    });
  }
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('periodicsync', event => {
  if (event.tag === DEADLINE_TAG) event.waitUntil(checkDeadlines());
});
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'CHECK_DEADLINES') event.waitUntil(checkDeadlines());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const client of windows) {
      if (client.url.startsWith(APP_URL) && 'focus' in client) return client.focus();
    }
    return self.clients.openWindow(APP_URL);
  })());
});