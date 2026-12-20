import { metric } from '@vercel/functions';
import { isValidDeviceId, parseRepoInput } from '../lib/validate.js';
import { fetchLatestRelease } from '../lib/github.js';
import {
  isStorageConfigured,
  emptyDevice,
  readDevice,
  writeDevice,
  deleteDevice,
} from '../lib/store.js';
import { json, readJsonBody } from '../lib/http.js';

const MAX_REPOS = 50;

export async function POST(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const body = await readJsonBody(request);
  const deviceId = body?.deviceId;
  const rawInput = body?.input ?? body?.repo;

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }

  const repo = parseRepoInput(rawInput);
  if (!repo) {
    return json({ error: 'Enter a valid GitHub URL or owner/repo.' }, 400);
  }

  try {
    const doc = (await readDevice(deviceId)) || emptyDevice(deviceId);
    const repoLower = repo.toLowerCase();

    if (doc.repos.some((r) => r.repo.toLowerCase() === repoLower)) {
      return json({ error: `${repo} is already tracked.` }, 409);
    }
    if (doc.repos.length >= MAX_REPOS) {
      return json({ error: `Limit reached (${MAX_REPOS} repositories per list).` }, 400);
    }

    const release = await fetchLatestRelease(repo);
    if (!release.exists) {
      metric('gitracker.repo.added', 1, { outcome: 'not_found' });
      return json({ error: `Repository "${repo}" not found or is private.` }, 404);
    }

    const now = new Date().toISOString();
    const entry = {
      repo,
      latestTag: release.latestTag,
      latestTitle: release.latestTitle,
      latestUrl: release.latestUrl,
      publishedAt: release.publishedAt,
      source: release.source,
      lastNotifiedTag: release.latestTag,
      unread: false,
      addedAt: now,
      checkedAt: now,
    };

    doc.repos.unshift(entry);
    await writeDevice(deviceId, doc);
    metric('gitracker.repo.added', 1, { outcome: 'success' });

    return json({ repo: entry, repos: doc.repos }, 201);
  } catch (err) {
    metric('gitracker.repo.added', 1, { outcome: 'error' });
    console.error('POST /api/repos failed:', err);
    return json({ error: 'Could not reach GitHub right now. Please try again.' }, 502);
  }
}

export async function PATCH(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const body = await readJsonBody(request);
  const deviceId = body?.deviceId;

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }

  try {
    const doc = await readDevice(deviceId);
    if (!doc) return json({ repos: [] });

    let changed = false;
    if (body?.markAllRead === true) {
      for (const item of doc.repos) {
        if (item.unread) {
          item.unread = false;
          changed = true;
        }
      }
    } else {
      const repo = parseRepoInput(body?.repo || '');
      if (!repo) return json({ error: 'Invalid repo.' }, 400);
      const target = doc.repos.find((r) => r.repo.toLowerCase() === repo.toLowerCase());
      if (target && typeof body?.unread === 'boolean' && target.unread !== body.unread) {
        target.unread = body.unread;
        changed = true;
      }
    }

    if (changed) {
      await writeDevice(deviceId, doc);
    }

    return json({ repos: doc.repos });
  } catch (err) {
    console.error('PATCH /api/repos failed:', err);
    return json({ error: 'Failed to update repository state.' }, 500);
  }
}

export async function DELETE(request) {
  if (!isStorageConfigured()) {
    return json({ error: 'Storage is not configured on the server.' }, 503);
  }

  const url = new URL(request.url);
  let deviceId = url.searchParams.get('deviceId') || '';
  let rawRepo = url.searchParams.get('repo') || '';

  if (!deviceId || !rawRepo) {
    const body = await readJsonBody(request);
    deviceId = deviceId || body?.deviceId || '';
    rawRepo = rawRepo || body?.repo || '';
  }

  if (!isValidDeviceId(deviceId)) {
    return json({ error: 'Invalid deviceId.' }, 400);
  }

  const repo = parseRepoInput(rawRepo);
  if (!repo) {
    return json({ error: 'Invalid repo.' }, 400);
  }

  try {
    const doc = await readDevice(deviceId);
    if (!doc) return json({ repos: [] });

    const before = doc.repos.length;
    doc.repos = doc.repos.filter((r) => r.repo.toLowerCase() !== repo.toLowerCase());

    if (doc.repos.length !== before) {
      if (doc.repos.length === 0 && doc.subscriptions.length === 0 && !doc.telegram) {
        await deleteDevice(deviceId);
      } else {
        await writeDevice(deviceId, doc);
      }
    }

    return json({ repos: doc.repos });
  } catch (err) {
    console.error('DELETE /api/repos failed:', err);
    return json({ error: 'Failed to remove repository.' }, 500);
  }
}
