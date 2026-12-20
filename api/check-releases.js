import { handleSchedule } from '@vercel/schedules';
import { metric } from '@vercel/functions';
import { fetchLatestRelease, mapConcurrent } from '../lib/github.js';
import {
  isStorageConfigured,
  listAllDeviceBlobs,
  extractDeviceIdFromKey,
  readDevice,
  writeDevice,
} from '../lib/store.js';
import { isPushConfigured, sendPushNotification } from '../lib/push.js';
import {
  resolveTelegramToken,
  formatReleaseTelegramMessage,
  sendTelegramMessage,
} from '../lib/telegram.js';

export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();

  if (!isStorageConfigured()) {
    console.error('check-releases skipped: storage not configured');
    return;
  }

  const pushReady = isPushConfigured();
  const blobs = await listAllDeviceBlobs();

  if (blobs.length === 0) {
    console.log(`[${metadata.name}] ${metadata.executionId}: no devices tracked`);
    return;
  }

  // Load devices
  const devices = [];
  await mapConcurrent(blobs, 5, async (blob) => {
    const deviceId = extractDeviceIdFromKey(blob.pathname);
    if (!deviceId) return;
    try {
      const doc = await readDevice(deviceId);
      if (doc && doc.repos.length > 0) {
        devices.push(doc);
      }
    } catch (err) {
      console.error(`Failed reading device ${deviceId}:`, err?.message || err);
    }
  });

  // Deduplicate repos across all devices
  const uniqueRepos = new Set();
  for (const doc of devices) {
    for (const item of doc.repos) {
      uniqueRepos.add(item.repo);
    }
  }

  const releaseCache = new Map();
  await mapConcurrent(Array.from(uniqueRepos), 5, async (repo) => {
    try {
      const fresh = await fetchLatestRelease(repo);
      if (fresh.exists) {
        releaseCache.set(repo, fresh);
      }
    } catch (err) {
      console.error(`Scheduled check failed for ${repo}:`, err?.message || err);
    }
  });

  const now = new Date().toISOString();
  let notificationsSent = 0;
  let notificationsFailed = 0;
  let telegramSent = 0;
  let telegramFailed = 0;
  let devicesUpdated = 0;

  for (const doc of devices) {
    let dirty = false;
    const expiredEndpoints = new Set();

    for (const item of doc.repos) {
      const fresh = releaseCache.get(item.repo);
      if (!fresh) continue;

      const prevTag = item.lastNotifiedTag || item.latestTag;
      const isNew = Boolean(fresh.latestTag && fresh.latestTag !== prevTag);

      item.checkedAt = now;

      if (isNew) {
        item.latestTag = fresh.latestTag;
        item.latestTitle = fresh.latestTitle;
        item.latestUrl = fresh.latestUrl;
        item.publishedAt = fresh.publishedAt;
        item.source = fresh.source;
        item.lastNotifiedTag = fresh.latestTag;
        item.unread = true;
        dirty = true;

        if (pushReady && doc.subscriptions.length > 0) {
          const payload = {
            title: `${item.repo} · ${fresh.latestTag}`,
            body:
              fresh.latestTitle && fresh.latestTitle !== fresh.latestTag
                ? fresh.latestTitle
                : 'New GitHub release published',
            url: fresh.latestUrl,
            tag: `gitracker-${item.repo}-${fresh.latestTag}`,
          };

          for (const sub of doc.subscriptions) {
            if (expiredEndpoints.has(sub.endpoint)) continue;
            const res = await sendPushNotification(sub, payload);
            if (res.ok) {
              notificationsSent++;
            } else {
              notificationsFailed++;
              if (res.expired) {
                expiredEndpoints.add(sub.endpoint);
              } else {
                console.error(`Push failed for ${doc.deviceId} (${item.repo}):`, res.error);
              }
            }
          }
        }

        if (doc.telegram && doc.telegram.chatId) {
          const tgToken = resolveTelegramToken(doc.telegram);
          if (tgToken) {
            const tgText = formatReleaseTelegramMessage({
              repo: item.repo,
              tag: fresh.latestTag,
              title: fresh.latestTitle,
              url: fresh.latestUrl,
            });
            const tgRes = await sendTelegramMessage(tgToken, doc.telegram.chatId, tgText);
            if (tgRes.ok) {
              telegramSent++;
            } else {
              telegramFailed++;
              console.error(`Telegram failed for ${doc.deviceId} (${item.repo}):`, tgRes.error);
            }
          }
        }
      } else if (!item.latestTag && fresh.latestTag) {
        // Initialize baseline without alerting on historic tag if repo previously had none
        item.latestTag = fresh.latestTag;
        item.latestTitle = fresh.latestTitle;
        item.latestUrl = fresh.latestUrl;
        item.publishedAt = fresh.publishedAt;
        item.source = fresh.source;
        item.lastNotifiedTag = fresh.latestTag;
        dirty = true;
      }
    }

    if (expiredEndpoints.size > 0) {
      doc.subscriptions = doc.subscriptions.filter((s) => !expiredEndpoints.has(s.endpoint));
      dirty = true;
    }

    if (dirty) {
      try {
        await writeDevice(doc.deviceId, doc);
        devicesUpdated++;
      } catch (err) {
        console.error(`Failed saving device ${doc.deviceId}:`, err?.message || err);
      }
    }
  }

  metric('gitracker.schedule.checked_repos', releaseCache.size);
  if (notificationsSent > 0) {
    metric('gitracker.push.sent', notificationsSent, { outcome: 'success' });
  }
  if (notificationsFailed > 0) {
    metric('gitracker.push.sent', notificationsFailed, { outcome: 'error' });
  }
  if (telegramSent > 0) {
    metric('gitracker.telegram.sent', telegramSent, { outcome: 'success' });
  }
  if (telegramFailed > 0) {
    metric('gitracker.telegram.sent', telegramFailed, { outcome: 'error' });
  }
  metric('gitracker.schedule.duration_ms', performance.now() - startedAt);

  console.log(
    `[${metadata.name}] ${metadata.executionId}: devices=${devices.length}, uniqueRepos=${uniqueRepos.size}, updated=${devicesUpdated}, pushSent=${notificationsSent}, pushFailed=${notificationsFailed}, tgSent=${telegramSent}, tgFailed=${telegramFailed}`
  );
});
