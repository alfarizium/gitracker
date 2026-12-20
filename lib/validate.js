const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{16,64}$/;
const SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;

export function isValidDeviceId(id) {
  return typeof id === 'string' && DEVICE_ID_RE.test(id);
}

export function parseRepoInput(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let pathPart = '';
  if (/^https?:\/\//i.test(trimmed)) {
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') return null;
    pathPart = parsed.pathname;
  } else if (/^(www\.)?github\.com\//i.test(trimmed)) {
    pathPart = trimmed.replace(/^(www\.)?github\.com/i, '');
  } else {
    pathPart = trimmed;
  }

  const segments = pathPart.split('/').filter(Boolean);
  if (segments.length < 2) return null;

  // Reject extra path junk on bare owner/repo strings, allow URLs like /owner/repo/releases
  const isUrlLike = /^(https?:\/\/|(www\.)?github\.com\/)/i.test(trimmed);
  if (!isUrlLike && segments.length > 2) return null;

  const owner = segments[0];
  let repo = segments[1].replace(/\.git$/i, '');

  if (
    !owner ||
    !repo ||
    owner.length > 39 ||
    repo.length > 100 ||
    !SEGMENT_RE.test(owner) ||
    !SEGMENT_RE.test(repo) ||
    owner.includes('..') ||
    repo.includes('..') ||
    owner.startsWith('.') ||
    repo === '.' ||
    repo === '..'
  ) {
    return null;
  }

  return `${owner}/${repo}`;
}

export function isValidSubscription(sub) {
  if (!sub || typeof sub !== 'object') return false;
  if (typeof sub.endpoint !== 'string' || sub.endpoint.length > 2048) return false;
  try {
    const u = new URL(sub.endpoint);
    if (u.protocol !== 'https:') return false;
  } catch {
    return false;
  }
  if (!sub.keys || typeof sub.keys !== 'object') return false;
  if (typeof sub.keys.p256dh !== 'string' || sub.keys.p256dh.length < 16 || sub.keys.p256dh.length > 256) {
    return false;
  }
  if (typeof sub.keys.auth !== 'string' || sub.keys.auth.length < 8 || sub.keys.auth.length > 128) {
    return false;
  }
  return true;
}

export function sanitizeSubscription(sub) {
  return {
    endpoint: sub.endpoint,
    expirationTime: typeof sub.expirationTime === 'number' ? sub.expirationTime : null,
    keys: {
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
    },
  };
}

const TELEGRAM_CHAT_ID_RE = /^-?\d{5,20}$/;
const TELEGRAM_USERNAME_RE = /^@[A-Za-z][A-Za-z0-9_]{3,31}$/;
const TELEGRAM_BOT_TOKEN_RE = /^\d{6,15}:[A-Za-z0-9_-]{25,80}$/;

export function isValidTelegramChatId(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return TELEGRAM_CHAT_ID_RE.test(trimmed) || TELEGRAM_USERNAME_RE.test(trimmed);
}

export function isValidTelegramBotToken(val) {
  if (typeof val !== 'string') return false;
  return TELEGRAM_BOT_TOKEN_RE.test(val.trim());
}

export function maskChatId(chatId) {
  const str = String(chatId || '').trim();
  if (!str) return '';
  if (str.startsWith('@')) return str;
  if (str.length <= 4) return str;
  return `…${str.slice(-4)}`;
}
