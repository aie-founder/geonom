import { useCallback, useEffect, useState } from 'react';
import type { BootstrapPayload } from './types/api';
import { EditionView } from './components/EditionView';
import { PortalGeneratorView } from './components/PortalGeneratorView';
import { NewsroomCmsView } from './components/NewsroomCmsView';
import { AiIngestionView } from './components/AiIngestionView';
import { SettingsView } from './components/SettingsView';
import { getTenantSurfaceTokens } from './modules/tenant/portal-presets';
import type { PublicUserSummary } from './modules/auth/session';

type NavTab = 'viewer' | 'generator' | 'editorial' | 'ai' | 'settings';

const NAV_ITEMS: [NavTab, string][] = [
  ['viewer', 'Portal Viewer'],
  ['generator', 'Portal Generator'],
  ['editorial', 'Editorial Studio'],
  ['ai', 'AI & Sources'],
  ['settings', 'Team & Settings'],
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('viewer');
  const [tenantSlug, setTenantSlug] = useState<string>('business-pilot');
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [articlesLoading, setArticlesLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUserSummary | null>(null);
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);

  const loadBootstrap = useCallback(async (slug: string, category = 'all', q = '') => {
    setError(null);
    const params = new URLSearchParams({ slug });
    if (category && category !== 'all') params.set('category', category);
    if (q.trim()) params.set('q', q.trim());

    try {
      const res = await fetch(`/api/v1/bootstrap?${params.toString()}`);
      if (!res.ok) throw new Error('Unable to load publication data.');
      const payload = (await res.json()) as BootstrapPayload;
      setData(payload);

      // Sync <html lang="..." dir="..."> dynamically for multilingual/RTL portals
      const dir = payload.activeTenant.localeProfile.direction === 'RTL' ? 'rtl' : 'ltr';
      document.documentElement.lang = payload.activeTenant.localeProfile.locale;
      document.documentElement.dir = dir;
      document.title =
        activeTab === 'viewer'
          ? `${payload.activeTenant.brand.wordmark} — ${payload.activeTenant.brand.tagline}`
          : `${payload.network.brandName} — Media Studio`;

      // Sync Schema.org JSON-LD safely via textContent
      let ldScript = document.getElementById('wn-org-jsonld') as HTMLScriptElement | null;
      if (!ldScript) {
        ldScript = document.createElement('script');
        ldScript.id = 'wn-org-jsonld';
        ldScript.type = 'application/ld+json';
        document.head.appendChild(ldScript);
      }
      ldScript.textContent = JSON.stringify(payload.jsonLd);

      // Sync hreflang alternate links for enabled publication languages
      document.querySelectorAll('link[data-wn-hreflang="true"]').forEach((el) => el.remove());
      const primaryHost = payload.activeTenant.domains[0]?.hostname ?? 'worldnews.local';
      payload.activeTenant.settings.enabledLanguages.forEach((lang) => {
        const link = document.createElement('link');
        link.rel = 'alternate';
        link.hreflang = lang;
        link.href = `https://${primaryHost}/${lang}/`;
        link.setAttribute('data-wn-hreflang', 'true');
        document.head.appendChild(link);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected server error.');
    } finally {
      setLoading(false);
      setArticlesLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadBootstrap(tenantSlug, activeCategory, searchQuery);
  }, [tenantSlug, loadBootstrap]);

  const handleSearchArticles = (category: string, query: string) => {
    setActiveCategory(category);
    setSearchQuery(query);
    setArticlesLoading(true);
    loadBootstrap(tenantSlug, category, query);
  };

  const handleSelectTenant = (slug: string, goToTab: NavTab = 'viewer') => {
    setActiveCategory('all');
    setSearchQuery('');
    setLoading(true);
    setTenantSlug(slug);
    setActiveTab(goToTab);
  };

  const handleEditTenantInGenerator = (tenantId: string) => {
    setEditingTenantId(tenantId);
    setActiveTab('generator');
  };

  const isViewer = activeTab === 'viewer' && Boolean(data);
  const tokens =
    isViewer && data
      ? getTenantSurfaceTokens(data.activeTenant.theme.surfaceMode)
      : getTenantSurfaceTokens('archival-light');
  const brandPrimary =
    isViewer && data ? data.activeTenant.theme.primaryColor : '#1E3A5F';

  return (
    <div
      className="min-h-screen flex flex-col transition-colors duration-200"
      style={{ backgroundColor: tokens.pageBg, color: tokens.textPrimary }}
    >
      {/* Clean 5-Mode Product Workspace Bar (Zero developer docs exposed) */}
      <header
        className="sticky top-0 z-20 backdrop-blur-sm border-b"
        style={{
          backgroundColor: tokens.isDark ? 'rgba(15,23,42,0.95)' : 'rgba(251,249,245,0.95)',
          borderColor: tokens.border,
        }}
      >
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand / Active Portal Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('viewer')}
            className="font-editorial text-xl font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
            style={{ color: tokens.textPrimary }}
          >
            {data?.activeTenant.brand.wordmark ?? 'WorldNews Studio'}
          </button>

          {/* Zone 2: 5 Pure Product Modes */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            {NAV_ITEMS.map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer"
                style={{
                  color: activeTab === tab ? tokens.textPrimary : tokens.textMuted,
                  borderBottom:
                    activeTab === tab ? `2px solid ${brandPrimary}` : '2px solid transparent',
                }}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Dynamic Portal Switcher */}
          <select
            aria-label="Select active news portal"
            value={tenantSlug}
            onChange={(e) => handleSelectTenant(e.target.value, activeTab)}
            className="min-w-[180px] max-w-[260px] px-3 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer border-0 outline-none truncate rounded-sm"
            style={{ backgroundColor: tokens.isDark ? '#334155' : brandPrimary }}
          >
            {(data?.tenants ?? []).length > 0 ? (
              (data?.tenants ?? []).map((t) => (
                <option key={t.id} value={t.slug} className="bg-white text-[#1C1917]">
                  {t.name} ({t.localeProfile.direction})
                </option>
              ))
            ) : (
              <option value="business-pilot" className="bg-white text-[#1C1917]">
                Business News Pilot (LTR)
              </option>
            )}
          </select>
        </div>

        {/* Mobile / Tablet navigation row */}
        <nav
          className="flex lg:hidden items-center justify-start sm:justify-center gap-4 overflow-x-auto border-t py-2 px-4 text-xs font-medium"
          style={{ borderColor: tokens.border }}
        >
          {NAV_ITEMS.map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className="whitespace-nowrap shrink-0 px-2 py-1"
              style={{
                color: activeTab === tab ? tokens.textPrimary : tokens.textMuted,
                fontWeight: activeTab === tab ? 600 : 500,
                textDecoration: activeTab === tab ? 'underline' : 'none',
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10">
        {loading && !data ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-12 bg-[#EBE6DF] w-1/2" />
            <div className="h-96 bg-[#EBE6DF]" />
          </div>
        ) : error ? (
          <div className="border border-[#9A3412]/40 bg-white p-8 space-y-4">
            <p className="font-editorial text-xl text-[#9A3412]">Unable to load publication</p>
            <p className="text-sm text-[#44403C]">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                loadBootstrap(tenantSlug, activeCategory, searchQuery);
              }}
              className="px-4 py-2 text-xs font-medium bg-[#1C1917] text-white cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : data ? (
          <>
            {activeTab === 'viewer' && (
              <EditionView
                data={data}
                onSearchArticles={handleSearchArticles}
                activeCategory={activeCategory}
                searchQuery={searchQuery}
                articlesLoading={articlesLoading}
                onEditPortal={() => handleEditTenantInGenerator(data.activeTenant.id)}
              />
            )}
            {activeTab === 'generator' && (
              <PortalGeneratorView
                sessionToken={sessionToken}
                editingTenantId={editingTenantId}
                onClearEditingTenant={() => setEditingTenantId(null)}
                onRefreshBootstrap={() => loadBootstrap(tenantSlug, activeCategory, searchQuery)}
                onOpenPortal={(slug) => handleSelectTenant(slug, 'viewer')}
                onOpenEditorial={(slug) => handleSelectTenant(slug, 'editorial')}
                onOpenAiDesk={(slug) => handleSelectTenant(slug, 'ai')}
                onGoToSignIn={() => setActiveTab('settings')}
              />
            )}
            {activeTab === 'editorial' && (
              <div className="space-y-6">
                <div className="border-b border-[#D6CEBE] pb-5 space-y-1">
                  <p className="text-xs text-[#57534E]">
                    Active Desk: {data.activeTenant.brand.wordmark} · {data.activeTenant.localeProfile.locale} ({data.activeTenant.localeProfile.direction})
                  </p>
                  <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-[#1C1917]">
                    Editorial, Reporter &amp; Journal Studio
                  </h1>
                  <p className="text-sm text-[#57534E] max-w-2xl">
                    Draft stories, manage assignments, attach licensed media, verify claims, and publish or correct editions for {data.activeTenant.name}.
                  </p>
                </div>
                <NewsroomCmsView
                  activeTenant={data.activeTenant}
                  sessionToken={sessionToken}
                  onRefreshBootstrap={() => loadBootstrap(tenantSlug, activeCategory, searchQuery)}
                  onGoToAccess={() => setActiveTab('settings')}
                />
              </div>
            )}
            {activeTab === 'ai' && (
              <div className="space-y-6">
                <div className="border-b border-[#D6CEBE] pb-5 space-y-1">
                  <p className="text-xs text-[#57534E]">
                    Active Desk: {data.activeTenant.brand.wordmark}
                  </p>
                  <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-[#1C1917]">
                    AI Newsroom &amp; Source Desk
                  </h1>
                  <p className="text-sm text-[#57534E] max-w-2xl">
                    Monitor approved RSS and official feeds, review story clusters, resolve escalated AI drafts, and manage emergency pause controls.
                  </p>
                </div>
                <AiIngestionView
                  activeTenant={data.activeTenant}
                  sessionToken={sessionToken}
                  onRefreshBootstrap={() => loadBootstrap(tenantSlug, activeCategory, searchQuery)}
                  onGoToAccess={() => setActiveTab('settings')}
                />
              </div>
            )}
            {activeTab === 'settings' && (
              <SettingsView
                data={data}
                sessionToken={sessionToken}
                currentUser={currentUser}
                onAuthChange={(tok, user) => {
                  setSessionToken(tok);
                  setCurrentUser(user);
                }}
                onRefreshBootstrap={() => loadBootstrap(tenantSlug, activeCategory, searchQuery)}
              />
            )}
          </>
        ) : null}
      </main>

      {/* Authentic Portal Footer (zero internal dev/GCP strings on public reader) */}
      <footer
        className="border-t"
        style={{ backgroundColor: tokens.subtleBg, borderColor: tokens.border }}
      >
        <div
          className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
          style={{ color: tokens.textMuted }}
        >
          <p>
            © {new Date().getFullYear()} {data?.activeTenant.brand.publisherName ?? 'WorldNews Network'} ·{' '}
            {data?.activeTenant.brand.contactEmail ?? 'editorial@worldnews.local'}
          </p>
          <p>
            {activeTab === 'viewer'
              ? data?.activeTenant.brand.tagline ?? 'Independent journalism & editorial standards'
              : `${data?.network.brandName ?? 'WorldNews Network'} · Multi-Portal Publishing Studio`}
          </p>
        </div>
      </footer>
    </div>
  );
}
