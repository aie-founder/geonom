import { useEffect, useState } from 'react';
import { Mail, FileText } from 'lucide-react';
import type { TenantRecord } from '../modules/tenant/types';
import type { TrustPageContent, TrustPageSlug } from '../modules/tenant/trust-pages';

interface TrustAndNewsletterSectionProps {
  tenant: TenantRecord;
  jsonLd: Record<string, unknown>;
}

export function TrustAndNewsletterSection({ tenant, jsonLd }: TrustAndNewsletterSectionProps) {
  const isRtl = tenant.localeProfile.direction === 'RTL';
  const [trustPages, setTrustPages] = useState<TrustPageContent[]>([]);
  const [activeTrustSlug, setActiveTrustSlug] = useState<TrustPageSlug>('editorial-policy');

  // Newsletter state
  const [email, setEmail] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [subscribeAll, setSubscribeAll] = useState(true);
  const [consent, setConsent] = useState(false);
  const [nlMessage, setNlMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [digestHtml, setDigestHtml] = useState<string | null>(null);
  const [showDigestPreview, setShowDigestPreview] = useState(false);

  useEffect(() => {
    setSelectedCategories([]);
    setDigestHtml(null);
    setShowDigestPreview(false);
    fetch(`/api/v1/tenants/${encodeURIComponent(tenant.id)}/trust-pages`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (payload?.items) setTrustPages(payload.items);
      })
      .catch(() => {});
  }, [tenant.id]);

  const toggleCategory = (slug: string) => {
    setSubscribeAll(false);
    setSelectedCategories((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setNlMessage(null);
    const res = await fetch('/api/v1/newsletters/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantId: tenant.id,
        email,
        categories: selectedCategories,
        subscribeAll,
        consentGranted: consent,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNlMessage({ kind: 'error', text: body?.error?.message ?? 'Subscription failed.' });
      return;
    }
    setNlMessage({
      kind: 'ok',
      text: `${body.message} (Active subscribers for ${tenant.slug}: ${body.subscriberCount})`,
    });
  };

  const handleLoadDigest = async () => {
    if (showDigestPreview && digestHtml) {
      setShowDigestPreview(false);
      return;
    }
    const res = await fetch(`/api/v1/newsletters/digest-preview?tenantId=${encodeURIComponent(tenant.id)}`);
    if (!res.ok) return;
    const payload = (await res.json()) as { html: string };
    setDigestHtml(payload.html);
    setShowDigestPreview(true);
  };

  const activeTrustPage =
    trustPages.find((p) => p.slug === activeTrustSlug) ?? trustPages[0] ?? null;

  return (
    <div className="space-y-10 border-t border-[#D6CEBE] pt-10">
      {/* Category-Scoped Newsletter Subscription (Global-News Port) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 border border-[#D6CEBE] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              {isRtl ? 'الاشتراك في النشرة البريدية' : 'Category Briefing Newsletter'}
            </h2>
            <Mail className="w-4 h-4 text-[#57534E]" />
          </div>
          <p className="text-xs text-[#57534E]">
            {isRtl
              ? 'اختر الأقسام المطلوبة وأكد موافقتك الصريحة (مستقل لكل منشور).'
              : 'Ported from Global-News into tenant-scoped storage with explicit reader consent and XSS-escaped HTML digests.'}
          </p>
          <form onSubmit={handleSubscribe} className="space-y-4">
            <label className="block text-xs text-[#57534E]">
              {isRtl ? 'البريد الإلكتروني' : 'Email Address'}
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="reader@example.org"
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              />
            </label>

            <div className="space-y-2">
              <p className="text-xs text-[#57534E]">
                {isRtl ? 'الأقسام' : 'Select Desks'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSubscribeAll(true);
                    setSelectedCategories([]);
                  }}
                  className={`px-3 py-1 text-xs border cursor-pointer ${
                    subscribeAll ? 'bg-[#1C1917] text-white border-[#1C1917]' : 'border-[#D6CEBE] text-[#44403C]'
                  }`}
                >
                  {isRtl ? 'جميع الأقسام' : 'All Desks'}
                </button>
                {tenant.categories.map((cat) => {
                  const active = !subscribeAll && selectedCategories.includes(cat.slug);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategory(cat.slug)}
                      className={`px-3 py-1 text-xs border cursor-pointer ${
                        active ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]' : 'border-[#D6CEBE] text-[#44403C]'
                      }`}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-[#44403C] cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {isRtl
                  ? 'أوافق صراحةً على استلام النشرة البريدية لهذا المنشور فقط، ويمكنني إلغاء الاشتراك في أي وقت.'
                  : 'I explicitly consent to receive email briefings from this publication only and may unsubscribe anytime.'}
              </span>
            </label>

            {nlMessage && (
              <p className={`text-xs ${nlMessage.kind === 'ok' ? 'text-[#14532D]' : 'text-[#9A3412]'}`}>
                {nlMessage.text}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white cursor-pointer"
              >
                {isRtl ? 'اشترك الآن' : 'Subscribe'}
              </button>
              <button
                type="button"
                onClick={handleLoadDigest}
                className="px-4 py-2 text-xs font-medium border border-[#D6CEBE] text-[#1C1917] cursor-pointer"
              >
                {showDigestPreview
                  ? isRtl
                    ? 'إخفاء المعاينة'
                    : 'Hide Digest Preview'
                  : isRtl
                    ? 'معاينة قالب البريد'
                    : 'Preview HTML Digest'}
              </button>
            </div>
          </form>

          {showDigestPreview && digestHtml && (
            <div className="border border-[#D6CEBE] pt-2 bg-[#FBF9F5]">
              <p className="px-3 pb-2 text-[11px] text-[#57534E]">
                Sandboxed digest preview (scripts and unsafe links blocked)
              </p>
              <iframe
                title="Newsletter digest preview"
                sandbox=""
                srcDoc={digestHtml}
                className="w-full h-80 border-t border-[#D6CEBE] bg-white"
              />
            </div>
          )}
        </div>

        {/* Publisher Trust Pages (BRD v2.0 Section 9.3) */}
        <div className="lg:col-span-6 border border-[#D6CEBE] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              {isRtl ? 'صفحات الثقة والشفافية' : 'Publisher Trust Pages'}
            </h2>
            <FileText className="w-4 h-4 text-[#57534E]" />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {trustPages.map((page) => (
              <button
                key={page.slug}
                type="button"
                onClick={() => setActiveTrustSlug(page.slug)}
                className={`px-2.5 py-1 text-xs border whitespace-nowrap cursor-pointer ${
                  activeTrustSlug === page.slug
                    ? 'bg-[#1C1917] text-white border-[#1C1917]'
                    : 'border-[#D6CEBE] text-[#44403C]'
                }`}
              >
                {page.title}
              </button>
            ))}
          </div>

          {activeTrustPage && (
            <div className="space-y-4 pt-2">
              <div className="space-y-1">
                <h3 className="font-editorial text-xl font-semibold text-[#1C1917]">
                  {activeTrustPage.title}
                </h3>
                <p className="text-xs text-[#57534E]">{activeTrustPage.summary}</p>
              </div>
              {activeTrustPage.sections.map((sec) => (
                <div key={sec.heading} className="space-y-1 border-t border-[#E5E0D8] pt-3">
                  <p className="text-xs font-semibold text-[#1C1917]">{sec.heading}</p>
                  <p className="text-xs text-[#44403C] leading-relaxed">{sec.body}</p>
                </div>
              ))}
            </div>
          )}

          {/* SEO & Discovery Artifacts */}
          <div className="border-t border-[#E5E0D8] pt-4 space-y-2">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <a
                href={`/sitemap.xml?slug=${encodeURIComponent(tenant.slug)}`}
                target="_blank"
                rel="noreferrer"
                className="underline text-[#1E3A5F]"
              >
                sitemap.xml
              </a>
              <a
                href={`/robots.txt?slug=${encodeURIComponent(tenant.slug)}`}
                target="_blank"
                rel="noreferrer"
                className="underline text-[#1E3A5F]"
              >
                robots.txt
              </a>
              <span className="text-[#57534E]">
                JSON-LD &amp; hreflang synced to document head
              </span>
            </div>
            <details className="text-xs text-[#57534E]">
              <summary className="cursor-pointer hover:text-[#1C1917]">
                Inspect NewsMediaOrganization Schema.org JSON-LD
              </summary>
              <pre className="mt-2 p-3 bg-[#FBF9F5] border border-[#E5E0D8] font-mono text-[11px] overflow-x-auto text-[#1C1917]">
                {JSON.stringify(jsonLd, null, 2)}
              </pre>
            </details>
          </div>
        </div>
      </section>
    </div>
  );
}
