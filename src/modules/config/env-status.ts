/**
 * Read-only Environment Configuration Readiness report.
 * NEVER exposes secret values — only variable names, scope, fallback behavior, and boolean status.
 * Populating secrets happens strictly in AI Studio Secrets, local .env, or Antigravity Secret Manager.
 */

import { getRuntimeConfig } from '../../lib/env';

export interface EnvVariableStatus {
  key: string;
  stage: 'Stage 1 (Optional)' | 'Stage 2 (Cloud Cutover)';
  category: 'Core' | 'Database' | 'AI' | 'External Feeds' | 'Auth' | 'Email';
  configured: boolean;
  fallbackBehavior: string;
}

export function getEnvReadinessReport(): EnvVariableStatus[] {
  const cfg = getRuntimeConfig();
  return [
    {
      key: 'NETWORK_BRAND_NAME',
      stage: 'Stage 1 (Optional)',
      category: 'Core',
      configured: Boolean(process.env.NETWORK_BRAND_NAME?.trim()),
      fallbackBehavior: `Uses configurable default "${cfg.networkBrandName}" (Decision D1).`,
    },
    {
      key: 'NETWORK_PRIMARY_DOMAIN',
      stage: 'Stage 2 (Cloud Cutover)',
      category: 'Core',
      configured: Boolean(process.env.NETWORK_PRIMARY_DOMAIN?.trim()),
      fallbackBehavior: `Uses "${cfg.networkPrimaryDomain}" for local host-resolution tests.`,
    },
    {
      key: 'LEGAL_ENTITY_NAME',
      stage: 'Stage 2 (Cloud Cutover)',
      category: 'Core',
      configured: Boolean(process.env.LEGAL_ENTITY_NAME?.trim()),
      fallbackBehavior: 'Shows pending Decision D18 placeholder in trust footer.',
    },
    {
      key: 'DATABASE_URL',
      stage: 'Stage 2 (Cloud Cutover)',
      category: 'Database',
      configured: cfg.hasDatabaseUrl,
      fallbackBehavior: 'Uses typed in-memory TenantScopedRepository matching prisma/schema.prisma.',
    },
    {
      key: 'GEMINI_API_KEY',
      stage: 'Stage 1 (Optional)',
      category: 'AI',
      configured: cfg.hasGeminiApiKey,
      fallbackBehavior: 'Safe mock/policy-simulation adapter until GEMINI_API_KEY is added in Secrets.',
    },
    {
      key: 'FIREBASE_PROJECT_ID',
      stage: 'Stage 2 (Cloud Cutover)',
      category: 'Auth',
      configured: cfg.hasFirebaseConfig,
      fallbackBehavior: 'Uses individual scrypt-hashed claim/login accounts in dev adapter.',
    },
    {
      key: 'FX_RATES_API_URL',
      stage: 'Stage 1 (Optional)',
      category: 'External Feeds',
      configured: cfg.hasFxApiUrl,
      fallbackBehavior: 'Serves clearly labeled delayed reference FX snapshot.',
    },
    {
      key: 'OPENWEATHER_API_KEY',
      stage: 'Stage 1 (Optional)',
      category: 'External Feeds',
      configured: cfg.hasWeatherApiKey,
      fallbackBehavior: 'Serves reference weather bulletins for global bureau cities.',
    },
    {
      key: 'NEWS_API_KEY',
      stage: 'Stage 1 (Optional)',
      category: 'External Feeds',
      configured: cfg.hasNewsApiKey,
      fallbackBehavior: 'Ingests from seeded approved source registry templates only.',
    },
    {
      key: 'SMTP_HOST / SMTP_USER / SMTP_PASSWORD',
      stage: 'Stage 2 (Cloud Cutover)',
      category: 'Email',
      configured: Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim()),
      fallbackBehavior: 'Renders escaped HTML digest preview without outbound SMTP dispatch.',
    },
  ];
}
