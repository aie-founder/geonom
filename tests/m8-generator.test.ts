import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TenantScopedRepository } from '../src/modules/db/repository';
import { AuditLogger } from '../src/modules/audit/logger';
import {
  PORTAL_BLUEPRINT_PRESETS,
  LANGUAGE_CATALOG,
  getTenantSurfaceTokens,
} from '../src/modules/tenant/portal-presets';

test('M8 Generator: 6 distinct portal blueprint presets and language catalog exist', () => {
  assert.equal(PORTAL_BLUEPRINT_PRESETS.length, 6);
  const ids = new Set(PORTAL_BLUEPRINT_PRESETS.map((p) => p.id));
  assert.equal(ids.size, 6);
  assert.ok(LANGUAGE_CATALOG.some((l) => l.code === 'bn' && l.direction === 'LTR'));
  assert.ok(LANGUAGE_CATALOG.some((l) => l.code === 'ar' && l.direction === 'RTL'));
  assert.equal(getTenantSurfaceTokens('slate-dark').isDark, true);
  assert.equal(getTenantSurfaceTokens('gallery-stark').isDark, false);
});

test('M8 Generator: creating a portal applies unique theme, multi-language editions, desks, and starter story', () => {
  const repo = new TenantScopedRepository(undefined, new AuditLogger());
  const techPreset = PORTAL_BLUEPRINT_PRESETS.find((p) => p.id === 'tech-journal')!;

  const { tenant } = repo.createTenant({
    name: 'Dhaka AI Review',
    slug: 'dhaka-ai-review',
    kind: 'SAAS_CUSTOMER',
    primaryCategory: techPreset.primaryCategory,
    editorialMission: 'Independent AI, engineering, and startup coverage across South Asia.',
    hostname: 'dhaka-ai.worldnews.local',
    language: 'en',
    locale: 'en-US',
    script: 'Latn',
    direction: 'LTR',
    country: 'BD',
    timezone: 'Asia/Dhaka',
    currency: 'BDT',
    planCode: 'SAAS_GROWTH',
    actorUserId: 'usr_owner',
    portalPresetId: techPreset.id,
    theme: { ...techPreset.theme, primaryColor: '#312E81', accentColor: '#D97706' },
    categories: [
      { slug: 'ai-policy', name: 'AI Policy' },
      { slug: 'founders', name: 'Founders' },
    ],
    supportedLanguages: [
      LANGUAGE_CATALOG.find((l) => l.code === 'en')!,
      LANGUAGE_CATALOG.find((l) => l.code === 'bn')!,
      LANGUAGE_CATALOG.find((l) => l.code === 'ar')!,
    ],
  });

  assert.equal(tenant.portalPresetId, 'tech-journal');
  assert.equal(tenant.theme.primaryColor, '#312E81');
  assert.equal(tenant.theme.homepageLayout, 'regional-grid');
  assert.equal(tenant.categories.length, 2);
  assert.equal(tenant.supportedLanguages?.length, 3);
  assert.deepEqual(tenant.settings.enabledLanguages, ['en', 'bn', 'ar']);

  // Starter welcome story auto-seeded exclusively inside this tenant
  const articles = repo.listArticlesByTenant(tenant.id);
  assert.equal(articles.length, 1);
  assert.equal(articles[0].tenantId, tenant.id);
  assert.ok(articles[0].title.includes('Dhaka AI Review'));
});

test('M8 Generator: updating and cloning an outlet keeps tenant contexts strictly isolated', () => {
  const repo = new TenantScopedRepository(undefined, new AuditLogger());
  const source = repo.getTenantBySlug('business-pilot')!;

  const cloned = repo.cloneTenant(source.id, {
    name: 'Nordic Markets Daily',
    slug: 'nordic-markets',
    hostname: 'nordic.worldnews.local',
    actorUserId: 'usr_owner',
  });

  assert.notEqual(cloned.id, source.id);
  assert.equal(cloned.brand.wordmark, 'Nordic Markets Daily');
  assert.equal(cloned.domains[0].hostname, 'nordic.worldnews.local');

  // Edit cloned outlet independently — must NOT affect source
  const updated = repo.updateTenant(cloned.id, {
    actorUserId: 'usr_owner',
    brand: { tagline: 'Nordic equities, green shipping & bond desks' },
    theme: { surfaceMode: 'slate-dark', homepageLayout: 'briefing-index', primaryColor: '#0F172A' },
    settings: { fxWidgetEnabled: false },
  });

  assert.equal(updated.theme.surfaceMode, 'slate-dark');
  assert.equal(updated.theme.homepageLayout, 'briefing-index');
  assert.equal(updated.settings.fxWidgetEnabled, false);

  const refreshedSource = repo.getTenantBySlug('business-pilot')!;
  assert.notEqual(refreshedSource.theme.surfaceMode, 'slate-dark');
  assert.notEqual(refreshedSource.brand.tagline, 'Nordic equities, green shipping & bond desks');
});

test('M8 Generator: local snapshot save & reload preserves generated portals across restarts', () => {
  const tmpFile = path.join(os.tmpdir(), `worldnews-snap-${Date.now()}.json`);
  try {
    const repo1 = new TenantScopedRepository(undefined, new AuditLogger());
    repo1.createTenant({
      name: 'Maritime Pulse',
      slug: 'maritime-pulse',
      kind: 'OWNED_MEDIA',
      primaryCategory: 'Trade & Shipping',
      editorialMission: 'Global port throughput, freight indexes, and vessel disclosures.',
      hostname: 'maritime.worldnews.local',
      language: 'en',
      locale: 'en-US',
      script: 'Latn',
      direction: 'LTR',
      country: 'SG',
      timezone: 'Asia/Singapore',
      currency: 'SGD',
      planCode: 'NETWORK_PILOT',
      actorUserId: 'usr_owner',
    });
    repo1.saveLocalSnapshot(tmpFile);

    const repo2 = new TenantScopedRepository(undefined, new AuditLogger());
    assert.equal(repo2.getTenantBySlug('maritime-pulse'), null);
    assert.equal(repo2.loadLocalSnapshot(tmpFile), true);
    assert.ok(repo2.getTenantBySlug('maritime-pulse'));
    assert.equal(repo2.listArticlesByTenant(repo2.getTenantBySlug('maritime-pulse')!.id).length, 1);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});
