/**
 * Server-side environment configuration loader (never expose secrets to browser bundles).
 * Keeps Founder open decisions (D1, D18) configurable via environment variables.
 */

export interface RuntimeConfig {
  networkBrandName: string;
  networkPrimaryDomain: string;
  defaultTenantSlug: string;
  legalEntityName: string;
  primaryJurisdiction: string;
  hasDatabaseUrl: boolean;
  hasGeminiApiKey: boolean;
  hasNewsApiKey: boolean;
  hasFxApiUrl: boolean;
  hasWeatherApiKey: boolean;
  hasFirebaseConfig: boolean;
  port: number;
}

export function getRuntimeConfig(): RuntimeConfig {
  const portRaw = Number(process.env.PORT ?? 3000);
  return {
    networkBrandName: process.env.NETWORK_BRAND_NAME?.trim() || 'WorldNews Network',
    networkPrimaryDomain: process.env.NETWORK_PRIMARY_DOMAIN?.trim() || 'worldnews.local',
    defaultTenantSlug: process.env.DEFAULT_TENANT_SLUG?.trim() || 'business-pilot',
    legalEntityName:
      process.env.LEGAL_ENTITY_NAME?.trim() ||
      'Unassigned — Pending Founder Decision D18',
    primaryJurisdiction: process.env.PRIMARY_JURISDICTION?.trim() || 'GLOBAL',
    hasDatabaseUrl: Boolean(process.env.DATABASE_URL?.trim() && !process.env.DATABASE_URL.includes('USER:PASSWORD')),
    hasGeminiApiKey: Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    hasNewsApiKey: Boolean(process.env.NEWS_API_KEY?.trim()),
    hasFxApiUrl: Boolean(process.env.FX_RATES_API_URL?.trim()),
    hasWeatherApiKey: Boolean(process.env.OPENWEATHER_API_KEY?.trim()),
    hasFirebaseConfig: Boolean(process.env.FIREBASE_PROJECT_ID?.trim()),
    port: Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 3000,
  };
}
