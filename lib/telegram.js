export function isSharedTelegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

export function getSharedBotUsername() {
  return (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();
}

export function resolveTelegramToken(telegramConfig) {
  return telegramConfig?.botToken || process.env.TELEGRAM_BOT_TOKEN || '';
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatReleaseTelegramMessage({ repo, tag, title, url }) {
  const lines = [`<b>${escapeHtml(repo)}</b> · <code>${escapeHtml(tag)}</code>`];
  if (title && title !== tag) {
    lines.push(escapeHtml(title));
  }
  if (url) {
    lines.push(`<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`);
  }
  return lines.join('\n');
}

export async function sendTelegramMessage(token, chatId, htmlText) {
  if (!token || !chatId) {
    return {
      ok: false,
      statusCode: 0,
      revoked: false,
      error: 'Missing Telegram bot token or chat ID.',
    };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      const statusCode = data?.error_code || res.status || 0;
      return {
        ok: false,
        statusCode,
        revoked: statusCode === 401 || statusCode === 403,
        error: data?.description || `Telegram API returned HTTP ${res.status}`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      statusCode: 0,
      revoked: false,
      error: err?.message || 'Telegram request failed.',
    };
  }
}
