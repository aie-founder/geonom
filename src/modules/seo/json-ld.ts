/**
 * Schema.org JSON-LD and hreflang builders (BRD v2.0 Section 9).
 */

import type { TenantRecord } from '../tenant/types';
import type { ArticleSummary } from '../editorial/state-machine';

export function buildNewsMediaOrganizationJsonLd(tenant: TenantRecord) {
  const primaryDomain = tenant.domains.find((d) => d.isPrimary)?.hostname ?? 'worldnews.local';
  const origin = `https://${primaryDomain}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsMediaOrganization',
    name: tenant.brand.publisherName,
    url: origin,
    publishingPrinciples: `${origin}${tenant.brand.editorialPolicyUrl}`,
    correctionsPolicy: `${origin}${tenant.brand.correctionsUrl}`,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'editorial',
      email: tenant.brand.contactEmail,
    },
  };
}

export function buildNewsArticleJsonLd(
  tenant: TenantRecord,
  article: ArticleSummary,
  corrections: { id: string; type: string; publicSummary: string; issuedAt: string }[] = [],
) {
  const primaryDomain = tenant.domains.find((d) => d.isPrimary)?.hostname ?? 'worldnews.local';
  const origin = `https://${primaryDomain}`;
  const publicNotices = corrections.filter((c) => c.type === 'CORRECTION' || c.type === 'RETRACTION' || c.type === 'CLARIFICATION');
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: article.title,
    description: article.deck,
    articleSection: article.categoryName,
    inLanguage: article.locale,
    isAccessibleForFree: true,
    ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
    mainEntityOfPage: `${origin}/articles/${encodeURIComponent(article.slug)}`,
    author: {
      '@type': 'Person',
      name: article.authorName,
      jobTitle: article.authorRole,
    },
    publisher: {
      '@type': 'NewsMediaOrganization',
      name: tenant.brand.publisherName,
      url: origin,
    },
    ...(publicNotices.length > 0
      ? {
          correction: publicNotices.map((n) => ({
            '@type': 'CorrectionComment',
            text: `${n.type}: ${n.publicSummary}`,
            datePublished: n.issuedAt,
            url: `${origin}${tenant.brand.correctionsUrl}`,
          })),
        }
      : {}),
  };
}

export function buildHreflangLinks(
  baseUrl: string,
  slug: string,
  locales: { locale: string; isDefault?: boolean }[],
): { hrefLang: string; href: string }[] {
  const links = locales.map((item) => ({
    hrefLang: item.locale,
    href: `${baseUrl}/${item.locale}/articles/${slug}`,
  }));
  const fallback = locales.find((l) => l.isDefault) ?? locales[0];
  if (fallback) {
    links.push({ hrefLang: 'x-default', href: `${baseUrl}/${fallback.locale}/articles/${slug}` });
  }
  return links;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function buildSitemapXml(tenant: TenantRecord, articles: ArticleSummary[]): string {
  const primaryDomain = tenant.domains.find((d) => d.isPrimary)?.hostname ?? 'worldnews.local';
  const origin = `https://${primaryDomain}`;
  const trustUrls = ['about', 'contact', 'editorial-policy', 'corrections', 'privacy', 'terms'].map(
    (slug) => `${origin}/trust/${slug}`,
  );
  const articleUrls = articles
    .filter((a) => a.status === 'PUBLISHED' || a.status === 'UPDATED' || a.status === 'CORRECTED')
    .map((a) => `${origin}/articles/${encodeURIComponent(a.slug)}`);

  const allUrls = [origin, ...trustUrls, ...articleUrls];
  const entries = allUrls
    .map((loc) => `  <url><loc>${escapeXml(loc)}</loc></url>`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>`;
}

export function buildRobotsTxt(tenant: TenantRecord): string {
  const primaryDomain = tenant.domains.find((d) => d.isPrimary)?.hostname ?? 'worldnews.local';
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /access',
    `Sitemap: https://${primaryDomain}/sitemap.xml`,
    '',
  ].join('\n');
}
