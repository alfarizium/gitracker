const USER_AGENT = 'gitracker-bot/1.0 (+https://github.com/alfarizium/gitracker)';

function decodeEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)));
}

function extractFirstEntry(xml) {
  const match = xml.match(/<entry\b[^>]*>([\s\S]*?)<\/entry>/i);
  return match ? match[1] : null;
}

function extractTagText(entryXml, tagName) {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = entryXml.match(re);
  return match ? decodeEntities(match[1].trim()) : null;
}

function extractAlternateHref(entryXml) {
  const linkTags = entryXml.match(/<link\b[^>]*\/?>/gi) || [];
  for (const tag of linkTags) {
    if (/rel=["']alternate["']/i.test(tag)) {
      const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
      if (hrefMatch) return decodeEntities(hrefMatch[1]);
    }
  }
  const fallback = entryXml.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  return fallback ? decodeEntities(fallback[1]) : null;
}

function deriveTag(href, id, title) {
  if (href) {
    const tagMatch = href.match(/\/releases\/tag\/([^?#]+)/i);
    if (tagMatch) {
      try {
        return decodeURIComponent(tagMatch[1]);
      } catch {
        return tagMatch[1];
      }
    }
  }
  if (id) {
    const parts = id.split('/');
    const last = parts[parts.length - 1];
    if (last) return last;
  }
  return title || null;
}

function parseAtomFeed(xml, repo, source) {
  const entry = extractFirstEntry(xml);
  if (!entry) return null;

  const title = extractTagText(entry, 'title');
  const updated = extractTagText(entry, 'updated');
  const id = extractTagText(entry, 'id');
  const href = extractAlternateHref(entry) || `https://github.com/${repo}/releases`;
  const tag = deriveTag(href, id, title);

  if (!tag) return null;

  return {
    exists: true,
    latestTag: tag,
    latestTitle: title || tag,
    latestUrl: href,
    publishedAt: updated || null,
    source,
  };
}

async function fetchFeed(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(8000),
  });
  return res;
}

export async function fetchLatestRelease(repo) {
  const relUrl = `https://github.com/${repo}/releases.atom`;
  const relRes = await fetchFeed(relUrl);

  if (relRes.status === 404) {
    return { exists: false };
  }
  if (!relRes.ok) {
    throw new Error(`GitHub releases feed returned HTTP ${relRes.status} for ${repo}`);
  }

  const relXml = await relRes.text();
  const relParsed = parseAtomFeed(relXml, repo, 'release');
  if (relParsed) return relParsed;

  const tagUrl = `https://github.com/${repo}/tags.atom`;
  const tagRes = await fetchFeed(tagUrl);
  if (tagRes.ok) {
    const tagXml = await tagRes.text();
    const tagParsed = parseAtomFeed(tagXml, repo, 'tag');
    if (tagParsed) return tagParsed;
  }

  return {
    exists: true,
    latestTag: null,
    latestTitle: null,
    latestUrl: `https://github.com/${repo}/releases`,
    publishedAt: null,
    source: 'none',
  };
}

export async function mapConcurrent(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
  return results;
}
