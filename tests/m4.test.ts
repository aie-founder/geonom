import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../src/modules/db/seed';
import { buildTenantTrustPages } from '../src/modules/tenant/trust-pages';
import { NewsletterStore } from '../src/modules/widgets/newsletter-store';
import { AuditLogger } from '../src/modules/audit/logger';
import {
  buildHreflangLinks,
  buildNewsArticleJsonLd,
  buildNewsMediaOrganizationJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
} from '../src/modules/seo/json-ld';

test('trust pages exist for all 6 BRD Sec 9.3 pages in both LTR English and RTL Arabic without fabricating legal ownership', () => {
  const seed = createSeedDatabase();
  const pilotPages = buildTenantTrustPages(seed.tenants[0], 'Pending Founder Decision D18');
  const arabiaPages = buildTenantTrustPages(seed.tenants[1], 'Pending Founder Decision D18');

  const expectedSlugs = ['about', 'contact', 'editorial-policy', 'corrections', 'privacy', 'terms'];
  assert.deepEqual(pilotPages.map((p) => p.slug), expectedSlugs);
  assert.deepEqual(arabiaPages.map((p) => p.slug), expectedSlugs);
  assert.ok(pilotPages[0].sections[1].body.includes('Pending Founder Decision D18'));
  assert.ok(arabiaPages[2].title.includes('السياسة التحريرية'));
});

test('newsletter subscription enforces explicit consent and strict tenant_id isolation', () => {
  const audit = new AuditLogger();
  const store = new NewsletterStore(audit);

  assert.throws(
    () =>
      store.subscribe({
        tenantId: 'ten_business_pilot',
        email: 'reader@example.org',
        categories: ['markets'],
        subscribeAll: false,
        consentGranted: false,
      }),
    /CONSENT_REQUIRED/,
  );

  const sub = store.subscribe({
    tenantId: 'ten_business_pilot',
    email: 'reader@example.org',
    categories: ['markets', 'trade'],
    subscribeAll: false,
    consentGranted: true,
  });
  assert.equal(sub.consentGranted, true);
  assert.equal(store.listByTenant('ten_business_pilot').length, 1);
  assert.equal(store.listByTenant('ten_arabia_desk').length, 0);

  // Unsubscribe removes from active tenant list cleanly
  assert.equal(store.unsubscribe('ten_business_pilot', 'reader@example.org'), true);
  assert.equal(store.listByTenant('ten_business_pilot').length, 0);
  assert.equal(audit.verifyChain().valid, true);
});

test('SEO builders produce valid Schema.org JSON-LD, hreflang, sitemap.xml, and robots.txt', () => {
  const seed = createSeedDatabase();
  const pilot = seed.tenants[0];
  const articles = seed.articles.filter((a) => a.tenantId === pilot.id);

  const org = buildNewsMediaOrganizationJsonLd(pilot);
  assert.equal(org['@type'], 'NewsMediaOrganization');

  const artLd = buildNewsArticleJsonLd(pilot, articles[0]);
  assert.equal(artLd['@type'], 'NewsArticle');
  assert.equal(artLd.inLanguage, 'en-US');

  const hreflangs = buildHreflangLinks('https://business.worldnews.local', articles[0].slug, [
    { locale: 'en-US', isDefault: true },
    { locale: 'ar-AE' },
  ]);
  assert.equal(hreflangs.length, 3);
  assert.ok(hreflangs.some((h) => h.hrefLang === 'x-default'));

  const sitemap = buildSitemapXml(pilot, articles);
  assert.ok(sitemap.includes('<urlset'));
  assert.ok(sitemap.includes('/trust/editorial-policy'));
  assert.ok(sitemap.includes(articles[0].slug));
  // Draft/review articles should NOT appear in public sitemap
  const reviewArticle = articles.find((a) => a.status === 'EDITOR_REVIEW');
  if (reviewArticle) {
    assert.equal(sitemap.includes(reviewArticle.slug), false);
  }

  const robots = buildRobotsTxt(pilot);
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes('Sitemap: https://'));
});
