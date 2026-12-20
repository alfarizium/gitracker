import { metric } from '@vercel/functions';
import { isValidDeviceId, parseRepoInput } from '../lib/validate.js';
import { fetchLatestRelease, mapConcurrent } from '../lib/github.js';
import { isStorageConfigured, readDevice, writeDevice } from '../lib/store.js';
import { json, readJsonBody } from '../lib/http.js';

export async function POST(request) {
  const startedAt = performance.now();

  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const body = await readJsonBody(request);
  const deviceId = body?.deviceId;

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }

  const onlyRepo = body?.repo ? parseRepoInput(body.repo) : null;

  try {
    const doc = await readDevice(deviceId);
    if (!doc || doc.repos.length === 0) {
      return json({ repos: [], updated: [] });
    }

    const targets = onlyRepo
      ? doc.repos.filter((r) => r.repo.toLowerCase() === onlyRepo.toLowerCase())
      : doc.repos;

    const now = new Date().toISOString();
    const updated = [];
    let dirty = false;

    await mapConcurrent(targets, 5, async (item) => {
      try {
        const fresh = await fetchLatestRelease(item.repo);
        if (!fresh.exists) return;

        item.checkedAt = now;
        dirty = true;

        if (fresh.latestTag && fresh.latestTag !== item.latestTag) {
          item.latestTag = fresh.latestTag;
          item.latestTitle = fresh.latestTitle;
          item.latestUrl = fresh.latestUrl;
          item.publishedAt = fresh.publishedAt;
          item.source = fresh.source;
          item.lastNotifiedTag = fresh.latestTag;
          item.unread = true;
          updated.push({
            repo: item.repo,
            tag: fresh.latestTag,
            title: fresh.latestTitle,
            url: fresh.latestUrl,
          });
        } else if (!item.latestTag && fresh.source === 'none') {
          item.latestUrl = fresh.latestUrl;
        }
      } catch (err) {
        console.error(`Manual check failed for ${item.repo}:`, err?.message || err);
      }
    });

    if (dirty) {
      await writeDevice(deviceId, doc);
    }

    metric('gitracker.check.manual', 1, { outcome: 'success' });
    return json({ repos: doc.repos, updated });
  } catch (err) {
    metric('gitracker.check.manual', 1, { outcome: 'error' });
    console.error('POST /api/check failed:', err);
    return json({ error: 'Failed to check repositories.' }, 500);
  } finally {
    metric('gitracker.check.duration_ms', performance.now() - startedAt);
  }
}
