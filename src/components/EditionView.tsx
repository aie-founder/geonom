import { useEffect, useState } from 'react';
import { Search, ArrowRightLeft, X, Globe, SlidersHorizontal } from 'lucide-react';
import type {
  ArticleDetailApiPayload,
  BootstrapPayload,
  FxWidgetPayload,
  WeatherBulletinPayload,
} from '../types/api';
import type { ArticleSummary } from '../modules/editorial/state-machine';
import { getTenantSurfaceTokens } from '../modules/tenant/portal-presets';
import { TrustAndNewsletterSection } from './TrustAndNewsletterSection';

interface EditionViewProps {
  data: BootstrapPayload;
  onSearchArticles: (category: string, query: string) => void;
  activeCategory: string;
  searchQuery: string;
  articlesLoading: boolean;
  onEditPortal?: () => void;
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
        <span>{alt || 'Editorial photograph'}</span>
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
  onEditPortal,
}: EditionViewProps) {
  const { activeTenant, articles } = data;
  const theme = activeTenant.theme;
  const tokens = getTenantSurfaceTokens(theme.surfaceMode);
  const layout = theme.homepageLayout;

  // In-portal language edition switcher (D2.0-4)
  const supportedLanguages =
    activeTenant.supportedLanguages && activeTenant.supportedLanguages.length > 0
      ? activeTenant.supportedLanguages
      : [
          {
            code: activeTenant.localeProfile.language,
            locale: activeTenant.localeProfile.locale,
            label: activeTenant.localeProfile.language.toUpperCase(),
            script: activeTenant.localeProfile.script,
            direction: activeTenant.localeProfile.direction,
          },
        ];

  const [activeLangCode, setActiveLangCode] = useState<string>(
    activeTenant.localeProfile.language,
  );
  useEffect(() => {
    setActiveLangCode(activeTenant.localeProfile.language);
  }, [activeTenant.id, activeTenant.localeProfile.language]);

  const activeLang =
    supportedLanguages.find((l) => l.code === activeLangCode) ?? supportedLanguages[0];
  const isRtl = activeLang.direction === 'RTL';

  useEffect(() => {
    document.documentElement.lang = activeLang.locale;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [activeLang, isRtl]);

  const [draftQuery, setDraftQuery] = useState(searchQuery);

  // FX widget state
  const [fxAmount, setFxAmount] = useState('1000');
  const [fxFrom, setFxFrom] = useState(activeTenant.localeProfile.currency || 'USD');
  const [fxTo, setFxTo] = useState(isRtl ? 'USD' : 'EUR');
  const [fxResult, setFxResult] = useState<FxWidgetPayload | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);

  // Weather widget state
  const [weather, setWeather] = useState<WeatherBulletinPayload['items']>([]);

  // Article Reader Drawer state
  const [openArticleId, setOpenArticleId] = useState<string | null>(null);
  const [articleDetail, setArticleDetail] = useState<ArticleDetailApiPayload | null>(null);
  const [articleDetailLoading, setArticleDetailLoading] = useState(false);
  const [articleDetailError, setArticleDetailError] = useState<string | null>(null);

  useEffect(() => {
    setDraftQuery(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    setOpenArticleId(null);
    setArticleDetail(null);
    setArticleDetailError(null);
  }, [activeTenant.id]);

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
        if (!res.ok) throw new Error('Unable to load full story.');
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
    if (!activeTenant.settings.fxWidgetEnabled) return;
    const controller = new AbortController();
    const numeric = Number(fxAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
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
        if (err.name !== 'AbortError') setFxError('FX rates unavailable.');
      });
    return () => controller.abort();
  }, [fxAmount, fxFrom, fxTo, activeTenant.settings.fxWidgetEnabled]);

  useEffect(() => {
    if (!activeTenant.settings.weatherWidgetEnabled) return;
    const controller = new AbortController();
    fetch('/api/v1/widgets/weather', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<WeatherBulletinPayload>) : null))
      .then((payload) => {
        if (payload) setWeather(payload.items);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [activeTenant.settings.weatherWidgetEnabled]);

  const leadStory = articles[0] ?? null;
  const secondaryStories = articles.slice(1);
  const displayFontFamily = isRtl
    ? theme.rtlFont || 'Amiri'
    : theme.displayFont || 'Cormorant Garamond';

  const renderBadge = (story: ArticleSummary) => (
    <span
      className="text-[11px] font-semibold uppercase tracking-wide"
      style={{ color: theme.accentColor }}
    >
      {story.contentType.replaceAll('_', ' ')}
    </span>
  );

  const renderCorrectionsFor = (articleId: string) =>
    data.corrections
      .filter((c) => c.articleId === articleId)
      .map((notice) => (
        <div
          key={notice.id}
          className="border p-3 space-y-1 text-xs"
          style={{
            borderColor: theme.accentColor,
            backgroundColor: tokens.subtleBg,
          }}
        >
          <p className="font-semibold" style={{ color: theme.accentColor }}>
            {notice.type} · {notice.issuedAt.slice(0, 10)}
          </p>
          <p style={{ color: tokens.textPrimary }}>{notice.publicSummary}</p>
        </div>
      ));

  const showRightRail =
    activeTenant.settings.fxWidgetEnabled || activeTenant.settings.weatherWidgetEnabled;

  return (
    <div
      className="space-y-12"
      style={{
        fontFamily: isRtl
          ? `${theme.rtlFont || 'Amiri'}, serif`
          : `${theme.bodyFont || 'Poppins'}, sans-serif`,
      }}
    >
      {/* Authentic Publication Masthead (zero internal dev/status tags) */}
      <section className="border-b pb-8" style={{ borderColor: tokens.border }}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 text-xs" style={{ color: tokens.textMuted }}>
          <div className="flex flex-wrap items-center gap-3">
            <span>{activeTenant.primaryCategory}</span>
            <span aria-hidden="true">·</span>
            <span>{activeTenant.domains[0]?.hostname}</span>
            <span aria-hidden="true">·</span>
            <span>
              {new Date().toLocaleDateString(activeLang.locale, {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* In-portal Language Edition Switcher */}
            {supportedLanguages.length > 1 && (
              <label
                className="flex items-center gap-1.5 border px-2 py-1 rounded-sm"
                style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
              >
                <Globe className="w-3.5 h-3.5" style={{ color: tokens.textMuted }} />
                <select
                  aria-label="Edition language"
                  value={activeLangCode}
                  onChange={(e) => setActiveLangCode(e.target.value)}
                  className="bg-transparent text-xs outline-none cursor-pointer"
                  style={{ color: tokens.textPrimary }}
                >
                  {supportedLanguages.map((l) => (
                    <option key={l.code} value={l.code} className="bg-white text-[#1C1917]">
                      {l.label} ({l.direction})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {onEditPortal && (
              <button
                type="button"
                onClick={onEditPortal}
                className="inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium cursor-pointer rounded-sm hover:opacity-80"
                style={{ borderColor: tokens.border, color: tokens.textPrimary }}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Customize Portal
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="max-w-3xl space-y-2.5">
            <h1
              className="text-4xl lg:text-5xl font-semibold tracking-tight leading-tight"
              style={{ color: tokens.textPrimary, fontFamily: `${displayFontFamily}, serif` }}
            >
              {activeTenant.brand.wordmark}
            </h1>
            <p className="text-base leading-relaxed max-w-2xl" style={{ color: tokens.textSecondary }}>
              {activeTenant.brand.tagline || activeTenant.editorialMission}
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSearchArticles(activeCategory, draftQuery);
            }}
            className="flex items-center gap-2 w-full lg:w-80 border px-3 py-2"
            style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
          >
            <Search className="w-4 h-4 shrink-0" style={{ color: tokens.textMuted }} />
            <input
              type="search"
              value={draftQuery}
              onChange={(e) => setDraftQuery(e.target.value)}
              placeholder={isRtl ? 'ابحث في الأخبار...' : 'Search stories...'}
              className="w-full text-sm bg-transparent outline-none"
              style={{ color: tokens.textPrimary }}
              aria-label="Search publication stories"
            />
            <button
              type="submit"
              className="text-xs font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              style={{ color: theme.primaryColor }}
            >
              {isRtl ? 'بحث' : 'Search'}
            </button>
          </form>
        </div>

        {/* Dynamic Desk / Category Bar */}
        <div className="mt-8 flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => onSearchArticles('all', draftQuery)}
            className="px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer"
            style={{
              backgroundColor: activeCategory === 'all' ? theme.primaryColor : 'transparent',
              color: activeCategory === 'all' ? (tokens.isDark ? '#0F172A' : '#FFFFFF') : tokens.textSecondary,
              borderColor: activeCategory === 'all' ? theme.primaryColor : tokens.border,
            }}
          >
            {isRtl ? 'الكل' : 'All Desks'}
          </button>
          {activeTenant.categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSearchArticles(cat.slug, draftQuery)}
              className="px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer"
              style={{
                backgroundColor: activeCategory === cat.slug ? theme.primaryColor : 'transparent',
                color: activeCategory === cat.slug ? (tokens.isDark ? '#0F172A' : '#FFFFFF') : tokens.textSecondary,
                borderColor: activeCategory === cat.slug ? theme.primaryColor : tokens.border,
              }}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </section>

      {/* Main Content Area — 3 Distinct Layout Engines Driven by Portal Theme */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className={showRightRail ? 'lg:col-span-8 space-y-10' : 'lg:col-span-12 space-y-10'}>
          {articlesLoading ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-80 opacity-25 bg-current" />
              <div className="h-8 opacity-25 bg-current w-3/4" />
            </div>
          ) : !leadStory ? (
            <div
              className="border p-10 text-center space-y-3"
              style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
            >
              <p className="text-xl font-semibold" style={{ fontFamily: `${displayFontFamily}, serif` }}>
                {isRtl ? 'لا توجد مقالات مطابقة' : 'No matching stories yet'}
              </p>
              <p className="text-sm" style={{ color: tokens.textMuted }}>
                {isRtl
                  ? 'جرب إزالة كلمة البحث أو إضافة مقال جديد من استوديو التحرير.'
                  : 'Try clearing your filter, or publish a story in Editorial Studio.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDraftQuery('');
                  onSearchArticles('all', '');
                }}
                className="px-4 py-2 text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: theme.primaryColor }}
              >
                {isRtl ? 'إعادة ضبط' : 'Reset Filters'}
              </button>
            </div>
          ) : layout === 'briefing-index' ? (
            /* LAYOUT 2: Executive Briefing Index (FT / Axios / Investigative Journal) */
            <div className="space-y-8">
              <article
                className="border p-6 lg:p-8 space-y-5"
                style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: tokens.textMuted }}>
                  {renderBadge(leadStory)}
                  <span>·</span>
                  <span>{leadStory.categoryName}</span>
                  <span>·</span>
                  <span>{leadStory.readTimeMinutes} min read</span>
                </div>
                <h2
                  className="text-3xl lg:text-4xl font-semibold leading-tight"
                  style={{ fontFamily: `${displayFontFamily}, serif`, color: tokens.textPrimary }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenArticleId(leadStory.id)}
                    className="text-start hover:underline cursor-pointer"
                  >
                    {leadStory.title}
                  </button>
                </h2>
                <p className="text-base leading-relaxed" style={{ color: tokens.textSecondary }}>
                  {leadStory.deck}
                </p>
                <EditorialImage
                  src={leadStory.heroImageUrl}
                  alt={leadStory.heroImageAlt}
                  className="w-full aspect-21/9"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t" style={{ borderColor: tokens.border, color: tokens.textMuted }}>
                  <span>By {leadStory.authorName}</span>
                  <button
                    type="button"
                    onClick={() => setOpenArticleId(leadStory.id)}
                    className="font-semibold hover:underline cursor-pointer"
                    style={{ color: theme.accentColor }}
                  >
                    {isRtl ? 'اقرأ التقرير' : 'Read Briefing →'}
                  </button>
                </div>
                {renderCorrectionsFor(leadStory.id)}
              </article>

              {secondaryStories.length > 0 && (
                <div className="border divide-y" style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}>
                  {secondaryStories.map((story, idx) => (
                    <article key={story.id} className="p-5 flex gap-5 items-start">
                      <span
                        className="text-2xl font-mono font-semibold tabular-nums shrink-0 opacity-40"
                        style={{ color: theme.accentColor }}
                      >
                        {String(idx + 2).padStart(2, '0')}
                      </span>
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: tokens.textMuted }}>
                          {renderBadge(story)}
                          <span>·</span>
                          <span>{story.categoryName}</span>
                          <span>·</span>
                          <span>{story.readTimeMinutes} min</span>
                        </div>
                        <h3
                          className="text-xl font-semibold leading-snug"
                          style={{ fontFamily: `${displayFontFamily}, serif`, color: tokens.textPrimary }}
                        >
                          <button
                            type="button"
                            onClick={() => setOpenArticleId(story.id)}
                            className="text-start hover:underline cursor-pointer"
                          >
                            {story.title}
                          </button>
                        </h3>
                        <p className="text-sm leading-relaxed" style={{ color: tokens.textSecondary }}>
                          {story.deck}
                        </p>
                        {renderCorrectionsFor(story.id)}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : layout === 'regional-grid' ? (
            /* LAYOUT 3: Magazine / Visual Card Grid (Tech Review / Local Dispatch) */
            <div className="space-y-8">
              <article
                className="grid grid-cols-1 md:grid-cols-12 border overflow-hidden"
                style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
              >
                <button
                  type="button"
                  onClick={() => setOpenArticleId(leadStory.id)}
                  className="md:col-span-7 block cursor-pointer"
                >
                  <EditorialImage
                    src={leadStory.heroImageUrl}
                    alt={leadStory.heroImageAlt}
                    className="w-full h-full min-h-[260px]"
                  />
                </button>
                <div className="md:col-span-5 p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: tokens.textMuted }}>
                      {renderBadge(leadStory)}
                      <span>·</span>
                      <span>{leadStory.categoryName}</span>
                    </div>
                    <h2
                      className="text-2xl lg:text-3xl font-semibold leading-snug"
                      style={{ fontFamily: `${displayFontFamily}, serif`, color: tokens.textPrimary }}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenArticleId(leadStory.id)}
                        className="text-start hover:underline cursor-pointer"
                      >
                        {leadStory.title}
                      </button>
                    </h2>
                    <p className="text-sm leading-relaxed" style={{ color: tokens.textSecondary }}>
                      {leadStory.deck}
                    </p>
                  </div>
                  <div className="text-xs flex items-center justify-between pt-3 border-t" style={{ borderColor: tokens.border, color: tokens.textMuted }}>
                    <span>{leadStory.authorName}</span>
                    <span>{leadStory.readTimeMinutes} min read</span>
                  </div>
                </div>
              </article>

              {secondaryStories.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {secondaryStories.map((story) => (
                    <article
                      key={story.id}
                      className="border flex flex-col overflow-hidden"
                      style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenArticleId(story.id)}
                        className="block w-full cursor-pointer"
                      >
                        <EditorialImage
                          src={story.heroImageUrl}
                          alt={story.heroImageAlt}
                          className="w-full aspect-16/10"
                        />
                      </button>
                      <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-2">
                          <p className="text-xs flex items-center gap-2" style={{ color: tokens.textMuted }}>
                            {renderBadge(story)}
                            <span>·</span>
                            <span>{story.categoryName}</span>
                          </p>
                          <h3
                            className="text-lg font-semibold leading-snug"
                            style={{ fontFamily: `${displayFontFamily}, serif`, color: tokens.textPrimary }}
                          >
                            <button
                              type="button"
                              onClick={() => setOpenArticleId(story.id)}
                              className="text-start hover:underline cursor-pointer"
                            >
                              {story.title}
                            </button>
                          </h3>
                          <p className="text-xs leading-relaxed line-clamp-3" style={{ color: tokens.textSecondary }}>
                            {story.deck}
                          </p>
                        </div>
                        <p className="text-[11px] pt-2 border-t" style={{ borderColor: tokens.border, color: tokens.textMuted }}>
                          {story.authorName} · {story.readTimeMinutes} min
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* LAYOUT 1: Classic 3-Tier Broadsheet (Default Newspaper) */
            <>
              <article className="space-y-5 border-b pb-10" style={{ borderColor: tokens.border }}>
                <button
                  type="button"
                  onClick={() => setOpenArticleId(leadStory.id)}
                  className="block w-full text-start cursor-pointer"
                >
                  <EditorialImage
                    src={leadStory.heroImageUrl}
                    alt={leadStory.heroImageAlt}
                    className="w-full aspect-16/9"
                  />
                </button>
                <div className="space-y-3">
                  <p className="text-xs flex flex-wrap items-center gap-2" style={{ color: tokens.textMuted }}>
                    {renderBadge(leadStory)}
                    <span>·</span>
                    <span>{leadStory.categoryName}</span>
                    <span>·</span>
                    <span>{leadStory.readTimeMinutes} min read</span>
                  </p>
                  <h2
                    className="text-3xl lg:text-4xl font-semibold leading-tight"
                    style={{ fontFamily: `${displayFontFamily}, serif`, color: tokens.textPrimary }}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenArticleId(leadStory.id)}
                      className="text-start hover:underline cursor-pointer"
                    >
                      {leadStory.title}
                    </button>
                  </h2>
                  <p className="text-base leading-relaxed max-w-2xl" style={{ color: tokens.textSecondary }}>
                    {leadStory.deck}
                  </p>
                  <div className="pt-1 text-xs space-y-1" style={{ color: tokens.textMuted }}>
                    <p>By {leadStory.authorName}</p>
                    {leadStory.dataDelayNotice && <p>{leadStory.dataDelayNotice}</p>}
                    {leadStory.conflictDisclosure && <p>Disclosure: {leadStory.conflictDisclosure}</p>}
                    {leadStory.aiAssisted && leadStory.aiDisclosureNote && (
                      <p>{leadStory.aiDisclosureNote}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenArticleId(leadStory.id)}
                    className="pt-1 text-xs font-semibold hover:underline cursor-pointer"
                    style={{ color: theme.primaryColor }}
                  >
                    {isRtl ? 'اقرأ التقرير الكامل' : 'Read full report →'}
                  </button>
                  {renderCorrectionsFor(leadStory.id)}
                </div>
              </article>

              {secondaryStories.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {secondaryStories.map((story) => (
                    <article
                      key={story.id}
                      className="space-y-3 pb-6 border-b"
                      style={{ borderColor: tokens.border }}
                    >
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
                      <p className="text-xs flex flex-wrap items-center gap-2" style={{ color: tokens.textMuted }}>
                        {renderBadge(story)}
                        <span>·</span>
                        <span>{story.categoryName}</span>
                      </p>
                      <h3
                        className="text-xl font-semibold leading-snug"
                        style={{ fontFamily: `${displayFontFamily}, serif`, color: tokens.textPrimary }}
                      >
                        <button
                          type="button"
                          onClick={() => setOpenArticleId(story.id)}
                          className="text-start hover:underline cursor-pointer"
                        >
                          {story.title}
                        </button>
                      </h3>
                      <p className="text-sm leading-relaxed" style={{ color: tokens.textSecondary }}>
                        {story.deck}
                      </p>
                      <p className="text-xs" style={{ color: tokens.textMuted }}>
                        By {story.authorName} · {story.readTimeMinutes} min read
                      </p>
                      {renderCorrectionsFor(story.id)}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Optional Utility Rail (shown only when enabled for this specific portal) */}
        {showRightRail && (
          <aside className="lg:col-span-4 space-y-8">
            {activeTenant.settings.fxWidgetEnabled && (
              <section
                className="border p-6 space-y-4"
                style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
              >
                <div
                  className="flex items-center justify-between border-b pb-3"
                  style={{ borderColor: tokens.border }}
                >
                  <h2
                    className="text-xl font-semibold"
                    style={{ fontFamily: `${displayFontFamily}, serif`, color: tokens.textPrimary }}
                  >
                    {isRtl ? 'محول العملات' : 'Currency Reference'}
                  </h2>
                  <ArrowRightLeft className="w-4 h-4" style={{ color: tokens.textMuted }} />
                </div>
                <div className="space-y-3">
                  <label className="block text-xs" style={{ color: tokens.textMuted }}>
                    Amount
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={fxAmount}
                      onChange={(e) => setFxAmount(e.target.value)}
                      className="mt-1 w-full border px-3 py-2 text-sm tabular-nums"
                      style={{
                        borderColor: tokens.border,
                        backgroundColor: tokens.subtleBg,
                        color: tokens.textPrimary,
                      }}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs" style={{ color: tokens.textMuted }}>
                      From
                      <select
                        value={fxFrom}
                        onChange={(e) => setFxFrom(e.target.value)}
                        className="mt-1 w-full border px-2 py-2 text-sm"
                        style={{
                          borderColor: tokens.border,
                          backgroundColor: tokens.subtleBg,
                          color: tokens.textPrimary,
                        }}
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c} className="bg-white text-[#1C1917]">
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs" style={{ color: tokens.textMuted }}>
                      To
                      <select
                        value={fxTo}
                        onChange={(e) => setFxTo(e.target.value)}
                        className="mt-1 w-full border px-2 py-2 text-sm"
                        style={{
                          borderColor: tokens.border,
                          backgroundColor: tokens.subtleBg,
                          color: tokens.textPrimary,
                        }}
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c} className="bg-white text-[#1C1917]">
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {fxError ? (
                    <p className="text-xs text-[#9A3412]">{fxError}</p>
                  ) : fxResult ? (
                    <div className="pt-2 border-t space-y-1" style={{ borderColor: tokens.border }}>
                      <p className="text-2xl font-mono tabular-nums font-semibold" style={{ color: tokens.textPrimary }}>
                        {fxResult.conversion.result.toLocaleString(undefined, { maximumFractionDigits: 2 })}{' '}
                        <span className="text-sm font-sans font-normal" style={{ color: tokens.textMuted }}>
                          {fxResult.conversion.to}
                        </span>
                      </p>
                      <p className="text-[11px] leading-relaxed" style={{ color: tokens.textMuted }}>
                        {fxResult.delayNotice}
                      </p>
                    </div>
                  ) : null}
                </div>
              </section>
            )}

            {activeTenant.settings.weatherWidgetEnabled && weather.length > 0 && (
              <section
                className="border p-6 space-y-4"
                style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
              >
                <h2
                  className="text-xl font-semibold border-b pb-3"
                  style={{
                    borderColor: tokens.border,
                    fontFamily: `${displayFontFamily}, serif`,
                    color: tokens.textPrimary,
                  }}
                >
                  {isRtl ? 'نشرة الطقس الإقليمية' : 'Regional Weather'}
                </h2>
                <div className="divide-y" style={{ borderColor: tokens.border }}>
                  {weather.map((item) => (
                    <div key={item.city} className="py-2.5 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium" style={{ color: tokens.textPrimary }}>
                          {item.city}
                        </p>
                        <p className="text-xs" style={{ color: tokens.textMuted }}>
                          {item.condition}
                        </p>
                      </div>
                      <p
                        className="text-sm font-mono tabular-nums shrink-0"
                        style={{ color: tokens.textPrimary }}
                      >
                        {item.temperatureC}°C
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </aside>
        )}
      </div>

      {/* Public Corrections Ledger (only when notices exist) */}
      {data.corrections.length > 0 && (
        <section className="border-t pt-8 space-y-4" style={{ borderColor: tokens.border }}>
          <h2
            className="text-2xl font-semibold"
            style={{ fontFamily: `${displayFontFamily}, serif`, color: tokens.textPrimary }}
          >
            {isRtl ? 'سجل التصحيحات والتوضيحات' : 'Corrections & Clarifications'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.corrections.map((notice) => (
              <div
                key={notice.id}
                className="border p-4 space-y-1 text-xs"
                style={{ borderColor: tokens.border, backgroundColor: tokens.cardBg }}
              >
                <p className="font-semibold" style={{ color: theme.accentColor }}>
                  {notice.type} · {notice.issuedAt.slice(0, 10)}
                </p>
                <p style={{ color: tokens.textPrimary }}>{notice.publicSummary}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Trust Pages & Newsletter Section */}
      {activeTenant.settings.newsletterEnabled && (
        <TrustAndNewsletterSection tenant={activeTenant} jsonLd={data.jsonLd} />
      )}

      {/* Clean Reader Article Drawer */}
      {openArticleId && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex justify-end"
          role="dialog"
          aria-modal="true"
          onClick={() => setOpenArticleId(null)}
        >
          <div
            className="w-full max-w-2xl h-full overflow-y-auto p-6 lg:p-10 space-y-6 bg-[#FBF9F5] text-[#1C1917] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#D6CEBE] pb-4">
              <span className="text-xs font-medium text-[#57534E]">
                {activeTenant.brand.wordmark}
              </span>
              <button
                type="button"
                onClick={() => setOpenArticleId(null)}
                className="p-1.5 border border-[#D6CEBE] hover:bg-white cursor-pointer"
                aria-label="Close article reader"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {articleDetailLoading ? (
              <p className="text-sm text-[#57534E] py-8">Loading story...</p>
            ) : articleDetailError ? (
              <p className="text-sm text-[#9A3412] py-8">{articleDetailError}</p>
            ) : articleDetail ? (
              <article className="space-y-6">
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: theme.accentColor }}>
                    {articleDetail.article.contentType.replaceAll('_', ' ')} · {articleDetail.article.categoryName}
                  </p>
                  <h2
                    className="text-3xl font-semibold leading-tight"
                    style={{ fontFamily: `${displayFontFamily}, serif` }}
                  >
                    {articleDetail.article.title}
                  </h2>
                  <p className="text-base text-[#44403C] leading-relaxed">
                    {articleDetail.article.deck}
                  </p>
                  <p className="text-xs text-[#57534E]">
                    By {articleDetail.article.authorName} · {articleDetail.article.readTimeMinutes} min read
                  </p>
                </div>

                {articleDetail.article.heroImageUrl && (
                  <EditorialImage
                    src={articleDetail.article.heroImageUrl}
                    alt={articleDetail.article.heroImageAlt}
                    className="w-full aspect-16/9"
                  />
                )}

                {articleDetail.corrections && articleDetail.corrections.length > 0 && (
                  <div className="space-y-2">
                    {articleDetail.corrections.map((c) => (
                      <div key={c.id} className="border border-[#9A3412]/40 bg-white p-3 text-xs space-y-1">
                        <p className="font-semibold text-[#9A3412]">
                          {c.type} · {c.issuedAt.slice(0, 10)}
                        </p>
                        <p>{c.publicSummary}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-4 text-sm leading-relaxed text-[#292524]">
                  {articleDetail.blocks.length > 0 ? (
                    articleDetail.blocks.map((block) =>
                      block.type === 'heading' ? (
                        <h3 key={block.id} className="font-editorial text-xl font-semibold pt-2">
                          {block.content}
                        </h3>
                      ) : block.type === 'quote' ? (
                        <blockquote
                          key={block.id}
                          className="border-s-2 pl-4 italic text-[#44403C]"
                          style={{ borderColor: theme.accentColor }}
                        >
                          {block.content}
                        </blockquote>
                      ) : (
                        <p key={block.id}>{block.content}</p>
                      ),
                    )
                  ) : (
                    <p>{articleDetail.article.deck}</p>
                  )}
                </div>

                {(articleDetail.article.conflictDisclosure ||
                  articleDetail.article.dataDelayNotice ||
                  articleDetail.article.aiDisclosureNote) && (
                  <div className="border-t border-[#D6CEBE] pt-4 text-xs text-[#57534E] space-y-1">
                    {articleDetail.article.dataDelayNotice && (
                      <p>Data note: {articleDetail.article.dataDelayNotice}</p>
                    )}
                    {articleDetail.article.conflictDisclosure && (
                      <p>Disclosure: {articleDetail.article.conflictDisclosure}</p>
                    )}
                    {articleDetail.article.aiAssisted && articleDetail.article.aiDisclosureNote && (
                      <p>{articleDetail.article.aiDisclosureNote}</p>
                    )}
                  </div>
                )}
              </article>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
