const CACHE_NAME = 'organiza-pwa-v5';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cacheKeys = await caches.keys();
        await Promise.all(
          cacheKeys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        );
      } catch {
        // Ignorar si CacheStorage no está disponible
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Recordatorio • Organiza',
    body: 'Tienes un recordatorio pendiente.',
    tag: 'organiza-reminder',
    url: '/reminders',
    taskId: null,
    evaluationId: null,
    actionToken: null,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  let actions = [];
  if (payload.evaluationId) {
    actions = [{ action: 'complete_university', title: '✓ Marcar realizada' }];
  } else if (payload.taskId) {
    actions = [
      { action: 'complete', title: '✓ Completar' },
      { action: 'snooze', title: '⏰ +1 hora' },
    ];
  }

  const fallbackTag = payload.evaluationId
    ? `university-eval-${payload.evaluationId}`
    : payload.taskId
      ? `reminder-${payload.taskId}`
      : 'organiza-reminder';

  const options = {
    body: payload.body,
    icon: '/icons/icon-192.png?v=2',
    badge: '/icons/icon-192.png?v=2',
    tag: payload.tag || fallbackTag,
    renotify: true,
    data: {
      url: payload.url || '/reminders',
      taskId: payload.taskId || null,
      evaluationId: payload.evaluationId || null,
      actionToken: payload.actionToken || null,
    },
    actions,
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  const action = event.action;

  notification.close();

  if (action === 'complete_university' && data.evaluationId) {
    event.waitUntil(
      (async () => {
        try {
          await fetch('/api/university/push-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              evaluationId: data.evaluationId,
              action: 'complete',
              actionToken: data.actionToken || undefined,
            }),
          });
        } catch {
          // Si falla sin red, al abrir la app se sincronizará
        }

        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of windowClients) {
          client.postMessage({
            type: 'UNIVERSITY_ACTION_APPLIED',
            evaluationId: data.evaluationId,
            action: 'complete',
          });
        }
      })()
    );
    return;
  }

  if ((action === 'complete' || action === 'snooze') && data.taskId) {
    event.waitUntil(
      (async () => {
        try {
          await fetch('/api/reminders/push-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              taskId: data.taskId,
              action,
              actionToken: data.actionToken || undefined,
            }),
          });
        } catch {
          // Si falla sin red, al abrir la app se sincronizará
        }

        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of windowClients) {
          client.postMessage({
            type: 'REMINDER_ACTION_APPLIED',
            taskId: data.taskId,
            action,
          });
        }
      })()
    );
    return;
  }

  const targetUrl = data.url || '/reminders';
  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
            try {
              await client.navigate(targetUrl);
            } catch {
              // Ignorar si ya está en la misma SPA
            }
          }
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
