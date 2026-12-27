import { useEffect, useState } from 'react';
import { Search, ArrowRightLeft, X } from 'lucide-react';
import type {
  ArticleDetailApiPayload,
  BootstrapPayload,
  FxWidgetPayload,
  WeatherBulletinPayload,
} from '../types/api';
import { TrustAndNewsletterSection } from './TrustAndNewsletterSection';

interface EditionViewProps {
  data: BootstrapPayload;
  onSearchArticles: (category: string, query: string) => void;
  activeCategory: string;
  searchQuery: string;
  articlesLoading: boolean;
}

function EditorialImage({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string | null;
  className: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex items-center justify-center bg-[#EBE6DF] text-[#57534E] text-xs px-4 text-center`}
      >
        <span>{alt || 'Editorial photograph unavailable'}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || 'Editorial photograph'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover`}
    />
  );
}

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AED', 'SAR', 'BDT', 'SGD'];

export function EditionView({
  data,
  onSearchArticles,
  activeCategory,
  searchQuery,
  articlesLoading,
}: EditionViewProps) {
  const { activeTenant, articles } = data;
  const isRtl = activeTenant.localeProfile.direction === 'RTL';
  const [draftQuery, setDraftQuery] = useState(searchQuery);

  // Harvested Global-News FX widget state (server-proxied via /api/v1/widgets/fx-rates)
  const [fxAmount, setFxAmount] = useState('1000');
  const [fxFrom, setFxFrom] = useState(activeTenant.localeProfile.currency || 'USD');
  const [fxTo, setFxTo] = useState(isRtl ? 'USD' : 'EUR');
  const [fxResult, setFxResult] = useState<FxWidgetPayload | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);

  // Harvested Global-News Weather bulletin state (server-proxied via /api/v1/widgets/weather)
  const [weather, setWeather] = useState<WeatherBulletinPayload['items']>([]);

  // Reader-facing Article Detail drawer state (with Schema.org NewsArticle JSON-LD sync)
  const [openArticleId, setOpenArticleId] = useState<string | null>(null);
  const [articleDetail, setArticleDetail] = useState<ArticleDetailApiPayload | null>(null);
  const [articleDetailLoading, setArticleDetailLoading] = useState(false);
  const [articleDetailError, setArticleDetailError] = useState<string | null>(null);

  useEffect(() => {
    setDraftQuery(searchQuery);
  }, [searchQuery]);

  // Close open reader when switching tenants
  useEffect(() => {
    setOpenArticleId(null);
    setArticleDetail(null);
    setArticleDetailError(null);
  }, [activeTenant.id]);

  // Fetch reader-facing article detail and sync NewsArticle JSON-LD safely via textContent
  useEffect(() => {
    if (!openArticleId) {
      document.getElementById('wn-article-jsonld')?.remove();
      return;
    }
    const controller = new AbortController();
    setArticleDetailLoading(true);
    setArticleDetailError(null);
    setArticleDetail(null);
    fetch(
      `/api/v1/tenants/${encodeURIComponent(activeTenant.id)}/articles/${encodeURIComponent(openArticleId)}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load full story record.');
        return res.json() as Promise<ArticleDetailApiPayload>;
      })
      .then((payload) => {
        setArticleDetail(payload);
        if (payload.jsonLd) {
          let script = document.getElementById('wn-article-jsonld') as HTMLScriptElement | null;
          if (!script) {
            script = document.createElement('script');
            script.id = 'wn-article-jsonld';
            script.type = 'application/ld+json';
            document.head.appendChild(script);
          }
          script.textContent = JSON.stringify(payload.jsonLd);
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setArticleDetailError(err instanceof Error ? err.message : 'Story unavailable.');
        }
      })
      .finally(() => setArticleDetailLoading(false));

    return () => {
      controller.abort();
      document.getElementById('wn-article-jsonld')?.remove();
    };
  }, [openArticleId, activeTenant.id]);

  useEffect(() => {
    const controller = new AbortController();
    const numeric = Number(fxAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      return;
    }
    setFxError(null);
    fetch(
      `/api/v1/widgets/fx-rates?amount=${encodeURIComponent(String(numeric))}&from=${encodeURIComponent(fxFrom)}&to=${encodeURIComponent(fxTo)}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!res.ok) throw new Error('Unable to fetch reference FX rates.');
        return res.json() as Promise<FxWidgetPayload>;
      })
      .then((payload) => setFxResult(payload))
      .catch((err) => {
        if (err.name !== 'AbortError') setFxError('FX snapshot unavailable.');
      });
    return () => controller.abort();
  }, [fxAmount, fxFrom, fxTo]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/widgets/weather', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<WeatherBulletinPayload>) : null))
      .then((payload) => {
        if (payload) setWeather(payload.items);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const leadStory = articles[0] ?? null;
  const secondaryStories = articles.slice(1);

  return (
    <div className="space-y-12">
      {/* Masthead & Tenant Identity */}
      <section className="border-b border-[#D6CEBE] pb-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs text-[#57534E]">
              {activeTenant.primaryCategory}
              <span aria-hidden="true" className="mx-2">·</span>
              {activeTenant.localeProfile.locale} ({activeTenant.localeProfile.direction})
              <span aria-hidden="true" className="mx-2">·</span>
              {activeTenant.status}
              <span aria-hidden="true" className="mx-2">·</span>
              {activeTenant.domains[0]?.hostname}
            </p>
            <h1 className="font-editorial text-4xl lg:text-5xl font-semibold tracking-tight text-[#1C1917] [text-wrap:balance]">
              {activeTenant.brand.wordmark}
            </h1>
            <p className="text-base text-[#44403C] leading-relaxed max-w-2xl">
              {activeTenant.editorialMission}
            </p>
          </div>

          {/* Server-proxied search form (replaces worldnew_story broken client fetch) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSearchArticles(activeCategory, draftQuery);
            }}
            className="flex items-center gap-2 w-full lg:w-80 border border-[#D6CEBE] bg-white px-3 py-2"
          >
            <Search className="w-4 h-4 text-[#57534E] shrink-0" />
            <input
              type="search"
              value={draftQuery}
              onChange={(e) => setDraftQuery(e.target.value)}
              placeholder={isRtl ? 'ابحث في التقارير...' : 'Search tenant stories...'}
              className="w-full text-sm bg-transparent outline-none text-[#1C1917] placeholder:text-[#78716C]"
              aria-label="Search publication stories"
            />
            <button
              type="submit"
              className="text-xs font-medium text-[#1E3A5F] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isRtl ? 'بحث' : 'Search'}
            </button>
          </form>
        </div>

        {/* Dynamic tenant category navigation (replaces hardcoded worldnew_story Navbar) */}
        <div className="mt-8 flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => onSearchArticles('all', draftQuery)}
            className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
              activeCategory === 'all'
                ? 'border-[#1C1917] bg-[#1C1917] text-white'
                : 'border-transparent text-[#44403C] hover:border-[#D6CEBE]'
            }`}
          >
            {isRtl ? 'الكل' : 'All Desks'}
          </button>
          {activeTenant.categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSearchArticles(cat.slug, draftQuery)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                activeCategory === cat.slug
                  ? 'border-[#1C1917] bg-[#1C1917] text-white'
                  : 'border-transparent text-[#44403C] hover:border-[#D6CEBE]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </section>

      {/* Main Broadsheet Grid (70% Editorial / 30% Utility Rail) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-8 space-y-10">
          {articlesLoading ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-80 bg-[#EBE6DF]" />
              <div className="h-8 bg-[#EBE6DF] w-3/4" />
              <div className="h-4 bg-[#EBE6DF] w-full" />
            </div>
          ) : !leadStory ? (
            <div className="border border-[#D6CEBE] bg-white p-10 text-center space-y-3">
              <p className="font-editorial text-xl text-[#1C1917]">
                {isRtl ? 'لا توجد مقالات مطابقة' : 'No matching stories found'}
              </p>
              <p className="text-sm text-[#57534E]">
                {isRtl
                  ? 'جرب إزالة كلمة البحث أو اختيار قسم آخر.'
                  : 'Try clearing the search query or selecting another desk filter.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDraftQuery('');
                  onSearchArticles('all', '');
                }}
                className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white cursor-pointer"
              >
                {isRtl ? 'إعادة ضبط' : 'Reset Filters'}
              </button>
            </div>
          ) : (
            <>
              {/* Lead Story */}
              <article className="space-y-5 border-b border-[#D6CEBE] pb-10">
                <button
                  type="button"
                  onClick={() => setOpenArticleId(leadStory.id)}
                  className="block w-full text-start cursor-pointer group"
                >
                  <EditorialImage
                    src={leadStory.heroImageUrl}
                    alt={leadStory.heroImageAlt}
                    className="w-full aspect-16/9"
                  />
                </button>
                <div className="space-y-3">
                  <p className="text-xs text-[#57534E]">
                    {leadStory.categoryName}
                    <span aria-hidden="true" className="mx-2">·</span>
                    {leadStory.contentType.replace('_', ' ')}
                    <span aria-hidden="true" className="mx-2">·</span>
                    Risk: {leadStory.riskLevel}
                    <span aria-hidden="true" className="mx-2">·</span>
                    Verification: {leadStory.verificationStatus}
                  </p>
                  <h2 className="font-editorial text-3xl lg:text-4xl font-semibold leading-tight text-[#1C1917] [text-wrap:balance]">
                    <button
                      type="button"
                      onClick={() => setOpenArticleId(leadStory.id)}
                      className="text-start hover:underline cursor-pointer"
                    >
                      {leadStory.title}
                    </button>
                  </h2>
                  <p className="text-base text-[#44403C] leading-relaxed max-w-2xl">
                    {leadStory.deck}
                  </p>
                  <div className="pt-2 text-xs text-[#57534E] space-y-1">
                    <p>
                      {leadStory.authorName}
                      <span aria-hidden="true" className="mx-2">·</span>
                      {leadStory.status}
                      <span aria-hidden="true" className="mx-2">·</span>
                      {leadStory.readTimeMinutes} min read
                    </p>
                    {leadStory.dataDelayNotice && (
                      <p>Data Notice: {leadStory.dataDelayNotice}</p>
                    )}
                    {leadStory.conflictDisclosure && (
                      <p>Disclosure: {leadStory.conflictDisclosure}</p>
                    )}
                    {leadStory.aiAssisted && leadStory.aiDisclosureNote && (
                      <p>AI Governance: {leadStory.aiDisclosureNote}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenArticleId(leadStory.id)}
                    className="pt-1 text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
                  >
                    {isRtl ? 'اقرأ التقرير الكامل ومصادر التحقق' : 'Read full report & verification trail'}
                  </button>
                  {data.corrections
                    .filter((c) => c.articleId === leadStory.id)
                    .map((notice) => (
                      <div key={notice.id} className="border border-[#9A3412]/35 bg-[#FBF9F5] p-3 space-y-1 text-xs">
                        <p className="font-semibold text-[#9A3412]">
                          {notice.type} · {notice.issuedAt.slice(0, 10)}
                        </p>
                        <p className="text-[#1C1917]">{notice.publicSummary}</p>
                      </div>
                    ))}
                </div>
              </article>

              {/* Secondary Stories */}
              {secondaryStories.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {secondaryStories.map((story) => (
                    <article key={story.id} className="space-y-3 pb-6 border-b border-[#E5E0D8]">
                      <button
                        type="button"
                        onClick={() => setOpenArticleId(story.id)}
                        className="block w-full text-start cursor-pointer"
                      >
                        <EditorialImage
                          src={story.heroImageUrl}
                          alt={story.heroImageAlt}
                          className="w-full aspect-4/3"
                        />
                      </button>
                      <p className="text-xs text-[#57534E]">
                        {story.categoryName}
                        <span aria-hidden="true" className="mx-2">·</span>
                        {story.contentType.replace('_', ' ')}
                        <span aria-hidden="true" className="mx-2">·</span>
                        Risk: {story.riskLevel}
                        <span aria-hidden="true" className="mx-2">·</span>
                        {story.status}
                      </p>
                      <h3 className="font-editorial text-xl font-semibold leading-snug text-[#1C1917]">
                        <button
                          type="button"
                          onClick={() => setOpenArticleId(story.id)}
                          className="text-start hover:underline cursor-pointer"
                        >
                          {story.title}
                        </button>
                      </h3>
                      <p className="text-sm text-[#44403C] leading-relaxed">{story.deck}</p>
                      <div className="text-xs text-[#57534E] space-y-1">
                        <p>
                          Verification: {story.verificationStatus}
                          <span aria-hidden="true" className="mx-2">·</span>
                          {story.readTimeMinutes} min read
                        </p>
                        {story.dataDelayNotice && (
                          <p>Data Notice: {story.dataDelayNotice}</p>
                        )}
                        {story.conflictDisclosure && (
                          <p>Disclosure: {story.conflictDisclosure}</p>
                        )}
                        {story.aiAssisted && story.aiDisclosureNote && (
                          <p>AI Governance: {story.aiDisclosureNote}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setOpenArticleId(story.id)}
                        className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
                      >
                        {isRtl ? 'عرض التفاصيل' : 'Read full report'}
                      </button>
                      {data.corrections
                        .filter((c) => c.articleId === story.id)
                        .map((notice) => (
                          <p key={notice.id} className="text-[11px] text-[#9A3412] border border-[#9A3412]/30 bg-white px-2.5 py-1.5">
                            <strong>{notice.type}:</strong> {notice.publicSummary}
                          </p>
                        ))}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right Rail: Harvested Global-News Widgets (FX Converter & Weather Bulletins) */}
        <aside className="lg:col-span-4 space-y-8">
          <section className="border border-[#D6CEBE] bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
                {isRtl ? 'محول العملات' : 'FX Reference Converter'}
              </h2>
              <ArrowRightLeft className="w-4 h-4 text-[#57534E]" />
            </div>
            <div className="space-y-3">
              <label className="block text-xs text-[#57534E]">
                Amount
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={fxAmount}
                  onChange={(e) => setFxAmount(e.target.value)}
                  className="mt-1 w-full border border-[#D6CEBE] px-3 py-2 text-sm tabular-nums text-[#1C1917] bg-[#FBF9F5]"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-[#57534E]">
                  From
                  <select
                    value={fxFrom}
                    onChange={(e) => setFxFrom(e.target.value)}
                    className="mt-1 w-full border border-[#D6CEBE] px-2 py-2 text-sm bg-[#FBF9F5] text-[#1C1917]"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs text-[#57534E]">
                  To
                  <select
                    value={fxTo}
                    onChange={(e) => setFxTo(e.target.value)}
                    className="mt-1 w-full border border-[#D6CEBE] px-2 py-2 text-sm bg-[#FBF9F5] text-[#1C1917]"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
              {fxError ? (
                <p className="text-xs text-[#9A3412]">{fxError}</p>
              ) : fxResult ? (
                <div className="pt-2 border-t border-[#E5E0D8] space-y-1">
                  <p className="text-2xl font-mono tabular-nums font-semibold text-[#1C1917]">
                    {fxResult.conversion.result.toLocaleString(undefined, { maximumFractionDigits: 2 })}{' '}
                    <span className="text-sm font-sans font-normal text-[#57534E]">
                      {fxResult.conversion.to}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#57534E] leading-relaxed">
                    {fxResult.delayNotice}
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          <section className="border border-[#D6CEBE] bg-white p-6 space-y-4">
            <h2 className="font-editorial text-xl font-semibold text-[#1C1917] border-b border-[#E5E0D8] pb-3">
              {isRtl ? 'نشرة الطقس الإقليمية' : 'Bureau Weather Bulletins'}
            </h2>
            <div className="divide-y divide-[#E5E0D8]">
              {weather.map((item) => (
                <div key={item.city} className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">{item.city}</p>
                    <p className="text-xs text-[#57534E]">{item.condition}</p>
                  </div>
                  <p className="text-sm font-mono tabular-nums text-[#1C1917] shrink-0">
                    {item.temperatureC}°C
                  </p>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#57534E] leading-relaxed">
              Ported from Global-News reference module. Configure OPENWEATHER_API_KEY for live station polling.
            </p>
          </section>

          <section className="border border-[#D6CEBE] bg-white p-6 space-y-3">
            <h2 className="font-editorial text-lg font-semibold text-[#1C1917]">
              {isRtl ? 'حالة الإطلاق التجريبي' : 'Trust & Safeguard Summary'}
            </h2>
            <dl className="text-xs space-y-2 text-[#44403C]">
              <div className="flex justify-between gap-4 border-b border-[#E5E0D8] pb-1.5">
                <dt className="text-[#57534E]">Commercial Model</dt>
                <dd className="font-medium text-right">{activeTenant.kind}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E5E0D8] pb-1.5">
                <dt className="text-[#57534E]">Setup Wizard Progress</dt>
                <dd className="font-mono tabular-nums">{activeTenant.wizardStepCompleted}/10</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E5E0D8] pb-1.5">
                <dt className="text-[#57534E]">AI Auto-Publish</dt>
                <dd className="font-medium">{activeTenant.settings.allowAiAutoPublishLowRisk ? 'Enabled (Low Risk)' : 'Paused (Human Review)'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#57534E]">Conflict Disclosure</dt>
                <dd className="font-medium">{activeTenant.settings.requireConflictDisclosure ? 'Required' : 'Optional'}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>

      {/* M5: Public Corrections & Retractions Ledger */}
      {data.corrections.length > 0 && (
        <section className="border-t border-[#D6CEBE] pt-8 space-y-4">
          <div className="space-y-1">
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              {isRtl ? 'سجل التصحيحات والإيضاحات العلني' : 'Public Corrections & Clarifications Ledger'}
            </h2>
            <p className="text-xs text-[#57534E]">
              {isRtl
                ? 'تُحفظ كافة التصحيحات والسحوبات بشكل شفاف ومرتبط بسجل التدقيق.'
                : 'Published corrections, clarifications, updates, and retractions are preserved transparently and linked to the tamper-evident audit chain.'}
            </p>
          </div>
          <div className="border border-[#D6CEBE] bg-white divide-y divide-[#E5E0D8]">
            {data.corrections.map((c) => (
              <div key={c.id} className="p-4 space-y-1">
                <p className="text-xs text-[#9A3412] font-semibold">
                  {c.type}
                  <span aria-hidden="true" className="mx-2 text-[#78716C]">·</span>
                  <span className="text-[#57534E] font-normal">{c.issuedAt.slice(0, 19).replace('T', ' ')} UTC</span>
                </p>
                <p className="text-sm font-medium text-[#1C1917]">{c.articleTitle}</p>
                <p className="text-xs text-[#44403C]">{c.publicSummary}</p>
                {(c.previousText || c.correctedText) && (
                  <p className="text-[11px] text-[#57534E]">
                    {c.previousText ? `Previously: "${c.previousText}"` : ''}
                    {c.previousText && c.correctedText ? ' · ' : ''}
                    {c.correctedText ? `Updated: "${c.correctedText}"` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* M4: Category Newsletter (Global-News Port), Trust Pages & SEO Artifacts */}
      <TrustAndNewsletterSection tenant={activeTenant} jsonLd={data.jsonLd} />

      {/* Reader-Facing Article Detail Drawer / Panel (with NewsArticle JSON-LD) */}
      {openArticleId && (
        <div
          className="fixed inset-0 z-40 bg-[#1C1917]/55 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Full article reader"
          onClick={() => setOpenArticleId(null)}
        >
          <div
            className="w-full max-w-3xl bg-[#FBF9F5] border-s border-[#D6CEBE] h-full overflow-y-auto p-6 lg:p-10 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#D6CEBE] pb-4">
              <p className="text-xs text-[#57534E]">
                {activeTenant.brand.wordmark}
                <span aria-hidden="true" className="mx-2">·</span>
                {articleDetail ? `Revision v${articleDetail.currentVersion}` : 'Story Record'}
              </p>
              <button
                type="button"
                onClick={() => setOpenArticleId(null)}
                className="flex items-center gap-1.5 text-xs font-medium text-[#1C1917] hover:underline cursor-pointer"
                aria-label="Close article reader"
              >
                <X className="w-4 h-4" />
                <span>{isRtl ? 'إغلاق' : 'Close'}</span>
              </button>
            </div>

            {articleDetailLoading ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-8 bg-[#EBE6DF] w-3/4" />
                <div className="h-4 bg-[#EBE6DF] w-full" />
                <div className="h-48 bg-[#EBE6DF]" />
              </div>
            ) : articleDetailError ? (
              <div className="border border-[#9A3412]/40 bg-white p-6 space-y-2 text-sm text-[#9A3412]">
                <p className="font-semibold">Unable to open article</p>
                <p className="text-xs text-[#44403C]">{articleDetailError}</p>
              </div>
            ) : articleDetail ? (
              <article className="space-y-6">
                <div className="space-y-3 border-b border-[#E5E0D8] pb-5">
                  <p className="text-xs text-[#57534E]">
                    {articleDetail.article.categoryName}
                    <span aria-hidden="true" className="mx-2">·</span>
                    {articleDetail.article.contentType.replace('_', ' ')}
                    <span aria-hidden="true" className="mx-2">·</span>
                    Risk: {articleDetail.article.riskLevel}
                    <span aria-hidden="true" className="mx-2">·</span>
                    Verification: {articleDetail.article.verificationStatus}
                  </p>
                  <h2 className="font-editorial text-3xl font-semibold leading-tight text-[#1C1917]">
                    {articleDetail.article.title}
                  </h2>
                  <p className="text-base text-[#44403C] leading-relaxed">
                    {articleDetail.article.deck}
                  </p>
                  <p className="text-xs text-[#57534E]">
                    {articleDetail.article.authorName} ({articleDetail.article.authorRole})
                    <span aria-hidden="true" className="mx-2">·</span>
                    {articleDetail.article.status}
                    {articleDetail.article.publishedAt
                      ? ` · ${articleDetail.article.publishedAt.slice(0, 10)}`
                      : ''}
                    <span aria-hidden="true" className="mx-2">·</span>
                    {articleDetail.article.readTimeMinutes} min read
                  </p>
                </div>

                {/* Public corrections / retractions attached to this article */}
                {articleDetail.corrections.length > 0 && (
                  <div className="space-y-2">
                    {articleDetail.corrections.map((notice) => (
                      <div key={notice.id} className="border border-[#9A3412]/40 bg-white p-4 space-y-1 text-xs">
                        <p className="font-semibold text-[#9A3412]">
                          {notice.type} · {notice.issuedAt.slice(0, 10)}
                        </p>
                        <p className="text-[#1C1917]">{notice.publicSummary}</p>
                        {(notice.previousText || notice.correctedText) && (
                          <p className="text-[11px] text-[#57534E]">
                            {notice.previousText ? `Previously: "${notice.previousText}"` : ''}
                            {notice.previousText && notice.correctedText ? ' · ' : ''}
                            {notice.correctedText ? `Updated: "${notice.correctedText}"` : ''}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Hero / Attached Media with mandatory credit line & alt text */}
                {articleDetail.attachedMedia.length > 0 ? (
                  <div className="space-y-4">
                    {articleDetail.attachedMedia.map((media) => (
                      <figure key={media.id} className="space-y-1.5">
                        <EditorialImage
                          src={media.previewUrl}
                          alt={media.rights.altText}
                          className="w-full aspect-16/9"
                        />
                        <figcaption className="text-[11px] text-[#57534E]">
                          {media.rights.altText}
                          <span aria-hidden="true" className="mx-2">·</span>
                          Credit: {media.rights.creditLine} ({media.rights.licenseType})
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                ) : articleDetail.article.heroImageUrl ? (
                  <figure className="space-y-1.5">
                    <EditorialImage
                      src={articleDetail.article.heroImageUrl}
                      alt={articleDetail.article.heroImageAlt}
                      className="w-full aspect-16/9"
                    />
                    {articleDetail.article.heroImageAlt && (
                      <figcaption className="text-[11px] text-[#57534E]">
                        {articleDetail.article.heroImageAlt}
                      </figcaption>
                    )}
                  </figure>
                ) : null}

                {/* Structured article body blocks */}
                <div className="space-y-4 text-[#1C1917] leading-relaxed">
                  {articleDetail.blocks.map((block) => {
                    if (block.type === 'heading') {
                      return (
                        <h3 key={block.id} className="font-editorial text-xl font-semibold pt-2">
                          {block.content}
                        </h3>
                      );
                    }
                    if (block.type === 'quote') {
                      return (
                        <blockquote
                          key={block.id}
                          className="border-s-2 border-[#1E3A5F] ps-4 py-1 italic text-[#44403C]"
                        >
                          <p>{block.content}</p>
                          {block.attribution && (
                            <footer className="text-xs not-italic text-[#57534E] mt-1">
                              — {block.attribution}
                            </footer>
                          )}
                        </blockquote>
                      );
                    }
                    if (block.type === 'callout') {
                      return (
                        <div key={block.id} className="border border-[#D6CEBE] bg-white p-4 text-sm text-[#44403C]">
                          {block.content}
                        </div>
                      );
                    }
                    if (block.type === 'bullet_list') {
                      return (
                        <ul key={block.id} className="list-disc ps-5 space-y-1 text-sm text-[#44403C]">
                          {block.content
                            .split('\n')
                            .map((line) => line.replace(/^[-*]\s*/, '').trim())
                            .filter(Boolean)
                            .map((line, i) => (
                              <li key={i}>{line}</li>
                            ))}
                        </ul>
                      );
                    }
                    return (
                      <p key={block.id} className="text-sm lg:text-base text-[#1C1917]">
                        {block.content}
                      </p>
                    );
                  })}
                </div>

                {/* Disclosures & Source Attribution */}
                <div className="border-t border-[#D6CEBE] pt-5 space-y-2 text-xs text-[#57534E]">
                  <p>
                    <strong>Source Attribution:</strong> {articleDetail.article.sourceAttribution}
                  </p>
                  {articleDetail.article.dataDelayNotice && (
                    <p>
                      <strong>Market / Data Notice:</strong> {articleDetail.article.dataDelayNotice}
                    </p>
                  )}
                  {articleDetail.article.conflictDisclosure && (
                    <p>
                      <strong>Conflict-of-Interest Disclosure:</strong> {articleDetail.article.conflictDisclosure}
                    </p>
                  )}
                  {articleDetail.article.aiAssisted && articleDetail.article.aiDisclosureNote && (
                    <p>
                      <strong>AI Governance Disclosure:</strong> {articleDetail.article.aiDisclosureNote}
                    </p>
                  )}
                </div>

                {/* Claim Verification Trail */}
                {articleDetail.claims.length > 0 && (
                  <section className="border border-[#D6CEBE] bg-white p-5 space-y-3">
                    <h3 className="font-editorial text-lg font-semibold text-[#1C1917]">
                      {isRtl ? 'سجل التحقق من الادعاءات' : 'Claim Verification Trail'}
                    </h3>
                    <div className="divide-y divide-[#E5E0D8]">
                      {articleDetail.claims.map((claim) => (
                        <div key={claim.id} className="py-3 space-y-1 text-xs">
                          <p className="font-semibold text-[#1C1917]">{claim.status}</p>
                          <p className="text-[#44403C]">{claim.claimText}</p>
                          {claim.evidenceNote && (
                            <p className="text-[#57534E]">{claim.evidenceNote}</p>
                          )}
                          <p className="text-[#1E3A5F] break-all">
                            {claim.sourceTitle} — {claim.sourceUrl}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {articleDetail.jsonLd && (
                  <p className="text-[11px] text-[#57534E]">
                    Schema.org <code>NewsArticle</code> JSON-LD injected into document head while reading
                    ({articleDetail.corrections.length > 0 ? 'includes CorrectionComment linkage' : 'standard edition metadata'}).
                  </p>
                )}
              </article>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
