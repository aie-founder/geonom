/**
 * TypeScript ports harvested from Global-News/ (EOL .NET Core 2.2 / Vue 2.6 retired):
 * 1. Category-scoped Newsletter HTML digest renderer (XSS-escaped)
 * 2. FX / Currency converter with attribution & delay disclaimers (D2.0-5)
 * 3. Regional Weather & City bulletin snapshot (D2.0-3 low-risk feed class)
 */

export interface DigestItem {
  title: string;
  url: string;
  summary: string;
  category: string;
  publishedAt: string;
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sanitizeHref(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    // fallback below
  }
  return '#';
}

export function renderNewsletterDigestHtml(params: {
  publicationName: string;
  editionTitle: string;
  direction: 'LTR' | 'RTL';
  items: DigestItem[];
}): string {
  const dir = params.direction === 'RTL' ? 'rtl' : 'ltr';
  const rows = params.items
    .map(
      (item) => `
      <tr>
        <td style="padding:20px 0;border-bottom:1px solid #e5e7eb;text-align:${dir === 'rtl' ? 'right' : 'left'};">
          <div style="font-size:12px;color:#64748b;margin-bottom:6px;">${escapeHtml(item.category)} · ${escapeHtml(item.publishedAt)}</div>
          <h3 style="margin:0 0 8px 0;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(item.title)}</h3>
          <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(item.summary)}</p>
          <a href="${escapeHtml(sanitizeHref(item.url))}" style="font-size:13px;font-weight:600;color:#1e3a5f;text-decoration:underline;">Read report</a>
        </td>
      </tr>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="${dir === 'rtl' ? 'ar' : 'en'}" dir="${dir}">
  <head><meta charset="UTF-8" /><title>${escapeHtml(params.editionTitle)}</title></head>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Poppins,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" style="max-width:640px;margin:0 auto;width:100%;background:#ffffff;border:1px solid #e2e8f0;padding:28px;">
      <tr>
        <td style="border-bottom:2px solid #0f172a;padding-bottom:16px;text-align:${dir === 'rtl' ? 'right' : 'left'};">
          <div style="font-size:12px;color:#64748b;">${escapeHtml(params.publicationName)}</div>
          <h1 style="margin:6px 0 0 0;font-size:26px;">${escapeHtml(params.editionTitle)}</h1>
        </td>
      </tr>
      ${rows}
      <tr>
        <td style="padding-top:18px;font-size:12px;color:#64748b;text-align:${dir === 'rtl' ? 'right' : 'left'};">
          You received this briefing because you opted into category updates. Manage consent or unsubscribe anytime.
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export interface FxRateTable {
  base: string;
  asOf: string;
  sourceLabel: string;
  delayNotice: string;
  isReferenceSeed: boolean;
  rates: Record<string, number>;
}

export const REFERENCE_FX_RATES: FxRateTable = {
  base: 'USD',
  asOf: '2026-12-27T05:00:00Z',
  sourceLabel: 'Reference Snapshot (configure FX_RATES_API_URL for live licensed feed)',
  delayNotice: 'Delayed reference values — not for real-time execution or investment advice.',
  isReferenceSeed: true,
  rates: {
    USD: 1,
    EUR: 0.9214,
    GBP: 0.7845,
    JPY: 154.62,
    AED: 3.6725,
    SAR: 3.75,
    BDT: 119.5,
    SGD: 1.3418,
  },
};

export function convertCurrency(
  amount: number,
  from: string,
  to: string,
  table: FxRateTable = REFERENCE_FX_RATES,
): number {
  const fromRate = table.rates[from.toUpperCase()];
  const toRate = table.rates[to.toUpperCase()];
  if (!fromRate || !toRate || !Number.isFinite(amount)) {
    throw new Error(`Unsupported currency pair: ${from}/${to}`);
  }
  const usdAmount = amount / fromRate;
  return Number((usdAmount * toRate).toFixed(4));
}

export interface WeatherBulletin {
  city: string;
  country: string;
  timezone: string;
  temperatureC: number;
  condition: string;
  sourceLabel: string;
  isReferenceSeed: boolean;
  updatedAt: string;
}

export const REFERENCE_WEATHER_BULLETINS: WeatherBulletin[] = [
  {
    city: 'London',
    country: 'GB',
    timezone: 'Europe/London',
    temperatureC: 8,
    condition: 'Overcast, light breeze',
    sourceLabel: 'Reference Snapshot (configure OPENWEATHER_API_KEY for live feed)',
    isReferenceSeed: true,
    updatedAt: '2026-12-27T05:00:00Z',
  },
  {
    city: 'New York',
    country: 'US',
    timezone: 'America/New_York',
    temperatureC: 3,
    condition: 'Clear and crisp',
    sourceLabel: 'Reference Snapshot (configure OPENWEATHER_API_KEY for live feed)',
    isReferenceSeed: true,
    updatedAt: '2026-12-27T05:00:00Z',
  },
  {
    city: 'Dubai',
    country: 'AE',
    timezone: 'Asia/Dubai',
    temperatureC: 24,
    condition: 'Sunny, low humidity',
    sourceLabel: 'Reference Snapshot (configure OPENWEATHER_API_KEY for live feed)',
    isReferenceSeed: true,
    updatedAt: '2026-12-27T05:00:00Z',
  },
  {
    city: 'Singapore',
    country: 'SG',
    timezone: 'Asia/Singapore',
    temperatureC: 29,
    condition: 'Partly cloudy',
    sourceLabel: 'Reference Snapshot (configure OPENWEATHER_API_KEY for live feed)',
    isReferenceSeed: true,
    updatedAt: '2026-12-27T05:00:00Z',
  },
  {
    city: 'Dhaka',
    country: 'BD',
    timezone: 'Asia/Dhaka',
    temperatureC: 21,
    condition: 'Mild haze',
    sourceLabel: 'Reference Snapshot (configure OPENWEATHER_API_KEY for live feed)',
    isReferenceSeed: true,
    updatedAt: '2026-12-27T05:00:00Z',
  },
];
