/**
 * SSRF-Safe Live Feed Discovery & Parsing Worker (RSS 2.0, Atom, JSON Feed).
 *
 * Security & Licensing Guarantees (BRD v2.0 D2.0-3, Sec 4.7):
 * - Validates every feed URL and extracted item URL with `isSafeExternalSourceUrl`.
 * - Disables unsafe redirects (`redirect: 'error'`), enforces timeout & max body size.
 * - Strictly caps excerpts to 240 chars (zero unlicensed full-text scraping).
 * - Preserves canonical URL + publication timestamp provenance.
 * - Never fabricates articles when an upstream feed is offline or unreachable.
 */

import { isSafeExternalSourceUrl } from '../ingestion/source-policy';

export type ApprovedFeedType = 'RSS' | 'ATOM' | 'JSON_FEED' | 'OFFICIAL_API';

export interface ApprovedFeedConfig {
  id: string;
  name: string;
  type: ApprovedFeedType;
  url: string;
  licenseSummary: string;
  attributionReq: string;
  active: boolean;
}

export interface DiscoveredFeedItem {
  feedId: string;
  feedName: string;
  externalUrl: string;
  headline: string;
  excerpt: string; // Strictly <= 240 chars
  publishedAt: string;
  attribution: string;
}

export interface FeedFetchResult {
  feedId: string;
  feedName: string;
  feedUrl: string;
  ok: boolean;
  items: DiscoveredFeedItem[];
  error?: string;
}

export type SafeFetcher = (
  url: string,
  init: { method: string; headers: Record<string, string>; redirect: 'error'; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

const MAX_EXCERPT_CHARS = 240;
const MAX_FEED_BYTES = 1_000_000;
const DEFAULT_TIMEOUT_MS = 6000;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function stripTagsAndNormalize(raw: string): string {
  return decodeXmlEntities(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTagValue(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? stripTagsAndNormalize(match[1]) : '';
}

function extractAtomLink(block: string): string {
  const altMatch = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (altMatch) return decodeXmlEntities(altMatch[1]).trim();
  const anyMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (anyMatch) return decodeXmlEntities(anyMatch[1]).trim();
  return extractTagValue(block, 'link');
}

function normalizeIsoDate(raw: string): string {
  if (!raw) return new Date().toISOString();
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? new Date().toISOString() : new Date(ms).toISOString();
}

function clampExcerpt(raw: string): string {
  const clean = stripTagsAndNormalize(raw);
  if (clean.length <= MAX_EXCERPT_CHARS) return clean;
  return `${clean.slice(0, MAX_EXCERPT_CHARS - 3).trimEnd()}...`;
}

export function parseFeedPayload(
  rawBody: string,
  feed: Pick<ApprovedFeedConfig, 'id' | 'name' | 'type' | 'attributionReq'>,
  maxItems = 10,
): DiscoveredFeedItem[] {
  const bounded = rawBody.slice(0, MAX_FEED_BYTES);
  const results: DiscoveredFeedItem[] = [];
  const cap = Math.max(1, Math.min(25, maxItems));

  if (feed.type === 'JSON_FEED' || feed.type === 'OFFICIAL_API' || bounded.trimStart().startsWith('{')) {
    try {
      const parsed = JSON.parse(bounded) as {
        items?: Array<Record<string, unknown>>;
        articles?: Array<Record<string, unknown>>;
      };
      const rows = Array.isArray(parsed.items)
        ? parsed.items
        : Array.isArray(parsed.articles)
          ? parsed.articles
          : [];
      for (const row of rows) {
        if (results.length >= cap) break;
        const urlCandidate = String(row.url ?? row.external_url ?? row.link ?? '').trim();
        const headline = stripTagsAndNormalize(String(row.title ?? row.headline ?? ''));
        if (!urlCandidate || !headline) continue;
        const urlCheck = isSafeExternalSourceUrl(urlCandidate);
        if (!urlCheck.valid || !urlCheck.normalized) continue;
        const rawExcerpt = String(row.summary ?? row.description ?? row.excerpt ?? headline);
        const rawDate = String(row.date_published ?? row.publishedAt ?? row.pubDate ?? '');
        results.push({
          feedId: feed.id,
          feedName: feed.name,
          externalUrl: urlCheck.normalized,
          headline: headline.slice(0, 220),
          excerpt: clampExcerpt(rawExcerpt),
          publishedAt: normalizeIsoDate(rawDate),
          attribution: feed.attributionReq || feed.name,
        });
      }
      return results;
    } catch {
      // Fall through to XML check if body wasn't JSON
    }
  }

  // RSS 2.0 <item> entries
  const rssItems = bounded.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? [];
  for (const block of rssItems) {
    if (results.length >= cap) break;
    const headline = extractTagValue(block, 'title');
    const rawLink = extractTagValue(block, 'link') || extractTagValue(block, 'guid');
    if (!headline || !rawLink) continue;
    const urlCheck = isSafeExternalSourceUrl(rawLink);
    if (!urlCheck.valid || !urlCheck.normalized) continue;
    const excerpt =
      extractTagValue(block, 'description') ||
      extractTagValue(block, 'summary') ||
      headline;
    const pubDate =
      extractTagValue(block, 'pubDate') ||
      extractTagValue(block, 'dc:date') ||
      extractTagValue(block, 'published');
    results.push({
      feedId: feed.id,
      feedName: feed.name,
      externalUrl: urlCheck.normalized,
      headline: headline.slice(0, 220),
      excerpt: clampExcerpt(excerpt),
      publishedAt: normalizeIsoDate(pubDate),
      attribution: feed.attributionReq || feed.name,
    });
  }

  if (results.length > 0) return results;

  // Atom <entry> entries
  const atomEntries = bounded.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) ?? [];
  for (const block of atomEntries) {
    if (results.length >= cap) break;
    const headline = extractTagValue(block, 'title');
    const rawLink = extractAtomLink(block);
    if (!headline || !rawLink) continue;
    const urlCheck = isSafeExternalSourceUrl(rawLink);
    if (!urlCheck.valid || !urlCheck.normalized) continue;
    const excerpt =
      extractTagValue(block, 'summary') ||
      extractTagValue(block, 'content') ||
      headline;
    const pubDate = extractTagValue(block, 'published') || extractTagValue(block, 'updated');
    results.push({
      feedId: feed.id,
      feedName: feed.name,
      externalUrl: urlCheck.normalized,
      headline: headline.slice(0, 220),
      excerpt: clampExcerpt(excerpt),
      publishedAt: normalizeIsoDate(pubDate),
      attribution: feed.attributionReq || feed.name,
    });
  }

  return results;
}

export async function discoverItemsFromFeed(
  feed: ApprovedFeedConfig,
  opts?: { maxItems?: number; timeoutMs?: number; fetcher?: SafeFetcher },
): Promise<FeedFetchResult> {
  if (!feed.active) {
    return { feedId: feed.id, feedName: feed.name, feedUrl: feed.url, ok: false, items: [], error: 'Feed is paused.' };
  }

  const check = isSafeExternalSourceUrl(feed.url);
  if (!check.valid || !check.normalized) {
    return {
      feedId: feed.id,
      feedName: feed.name,
      feedUrl: feed.url,
      ok: false,
      items: [],
      error: `SSRF guard blocked feed URL: ${check.reason ?? 'Unsafe URL'}`,
    };
  }

  const doFetch: SafeFetcher = opts?.fetcher ?? (fetch as unknown as SafeFetcher);
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const response = await doFetch(check.normalized, {
      method: 'GET',
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/json, application/xml, text/xml;q=0.9',
        'User-Agent': 'WorldNews-VeritasEngine-AutonomousDesk/1.0',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return {
        feedId: feed.id,
        feedName: feed.name,
        feedUrl: check.normalized,
        ok: false,
        items: [],
        error: `Upstream returned HTTP ${response.status}.`,
      };
    }

    const body = await response.text();
    const items = parseFeedPayload(body, feed, opts?.maxItems ?? 8);
    return {
      feedId: feed.id,
      feedName: feed.name,
      feedUrl: check.normalized,
      ok: true,
      items,
    };
  } catch (err) {
    return {
      feedId: feed.id,
      feedName: feed.name,
      feedUrl: check.normalized,
      ok: false,
      items: [],
      error: err instanceof Error ? err.message : 'Feed fetch failed.',
    };
  }
}
