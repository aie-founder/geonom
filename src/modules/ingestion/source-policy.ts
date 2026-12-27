/**
 * Governed Source Registry & SSRF-safe URL validation.
 * Replaces worldnew_story/src/api/index.ts & broken client-side NewsAPI search fetch.
 */

export interface SourceRecord {
  id: string;
  tenantId: string;
  name: string;
  sourceType: 'OFFICIAL_FILING' | 'CENTRAL_BANK' | 'GOV_STATS' | 'LICENSED_API' | 'APPROVED_RSS' | 'AUTHORITATIVE_FEED';
  baseUrl: string;
  licenseSummary: string;
  attributionReq: string;
  allowlisted: boolean;
  active: boolean;
  policy: {
    allowAutoIngest: boolean;
    allowFullTextStore: boolean;
    allowAiAutoPublish: boolean;
    delaySeconds: number;
    maxItemsPerHour: number;
  };
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\./,
  /^::1$/,
];

export function isSafeExternalSourceUrl(rawUrl: string): { valid: boolean; reason?: string; normalized?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'Invalid URL syntax.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Only http and https schemes are permitted.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
    return { valid: false, reason: 'Loopback, private, or link-local addresses are blocked.' };
  }

  return { valid: true, normalized: parsed.toString() };
}
