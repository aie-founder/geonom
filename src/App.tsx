import { useCallback, useEffect, useState } from 'react';
import type { BootstrapPayload } from './types/api';
import { EditionView } from './components/EditionView';
import { SchemaView } from './components/SchemaView';
import { GovernanceView } from './components/GovernanceView';
import { AccessView } from './components/AccessView';
import { RegistryView } from './components/RegistryView';
import type { PublicUserSummary } from './modules/auth/session';

type NavTab = 'edition' | 'schema' | 'governance' | 'access' | 'registry';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('edition');
  const [tenantSlug, setTenantSlug] = useState<string>('business-pilot');
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [articlesLoading, setArticlesLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUserSummary | null>(null);

  const loadBootstrap = useCallback(async (slug: string, category = 'all', q = '') => {
    setError(null);
    const params = new URLSearchParams({ slug });
    if (category && category !== 'all') params.set('category', category);
    if (q.trim()) params.set('q', q.trim());

    try {
      const res = await fetch(`/api/v1/bootstrap?${params.toString()}`);
      if (!res.ok) throw new Error('Unable to load publication bootstrap data.');
      const payload = (await res.json()) as BootstrapPayload;
      setData(payload);

      // Sync <html lang="..." dir="..."> dynamically for Day-1 multilingual/RTL support (D2.0-4)
      const dir = payload.activeTenant.localeProfile.direction === 'RTL' ? 'rtl' : 'ltr';
      document.documentElement.lang = payload.activeTenant.localeProfile.locale;
      document.documentElement.dir = dir;

      // Sync Schema.org JSON-LD safely via textContent (zero raw HTML injection)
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
  }, []);

  useEffect(() => {
    loadBootstrap(tenantSlug, activeCategory, searchQuery);
  }, [tenantSlug, loadBootstrap]);

  const handleSearchArticles = (category: string, query: string) => {
    setActiveCategory(category);
    setSearchQuery(query);
    setArticlesLoading(true);
    loadBootstrap(tenantSlug, category, query);
  };

  const handleSelectTenant = (slug: string) => {
    setActiveCategory('all');
    setSearchQuery('');
    setLoading(true);
    setTenantSlug(slug);
    setActiveTab('edition');
  };

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex flex-col">
      {/* Strictly 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-[#FBF9F5]/95 backdrop-blur-sm border-b border-[#D6CEBE]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('edition')}
            className="font-editorial text-xl font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0 cursor-pointer"
          >
            WorldNews
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#57534E]">
            {(
              [
                ['edition', 'Edition'],
                ['schema', 'Schema'],
                ['governance', 'Governance'],
                ['access', 'Access'],
                ['registry', 'Registry'],
              ] as [NavTab, string][]
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                  activeTab === tab
                    ? 'text-[#1C1917] border-b border-[#1C1917]'
                    : 'hover:text-[#1C1917]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action — Dynamic Portal Switcher */}
          <select
            aria-label="Select active publication portal"
            value={tenantSlug}
            onChange={(e) => handleSelectTenant(e.target.value)}
            className="max-w-[260px] px-3 py-2 text-xs font-medium bg-[#1E3A5F] text-white hover:bg-[#172B47] transition-colors whitespace-nowrap shrink-0 cursor-pointer border-0 outline-none truncate"
          >
            {(data?.tenants ?? []).length > 0 ? (
              (data?.tenants ?? []).map((t) => (
                <option key={t.id} value={t.slug} className="bg-white text-[#1C1917]">
                  {t.name} ({t.localeProfile.direction})
                </option>
              ))
            ) : (
              <>
                <option value="business-pilot" className="bg-white text-[#1C1917]">
                  Business News Pilot (LTR)
                </option>
                <option value="arabia-business-desk" className="bg-white text-[#1C1917]">
                  Arabia Business Desk (RTL)
                </option>
              </>
            )}
          </select>
        </div>

        {/* Mobile navigation row */}
        <nav className="flex md:hidden items-center justify-around border-t border-[#E5E0D8] py-2 px-4 text-xs font-medium text-[#57534E]">
          {(
            [
              ['edition', 'Edition'],
              ['schema', 'Schema'],
              ['governance', 'Governance'],
              ['access', 'Access'],
              ['registry', 'Registry'],
            ] as [NavTab, string][]
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`whitespace-nowrap shrink-0 px-2 py-1 ${
                activeTab === tab ? 'text-[#1C1917] font-semibold underline' : ''
              }`}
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
            <p className="font-editorial text-xl text-[#9A3412]">Unable to load workspace</p>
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
            {activeTab === 'edition' && (
              <EditionView
                data={data}
                onSearchArticles={handleSearchArticles}
                activeCategory={activeCategory}
                searchQuery={searchQuery}
                articlesLoading={articlesLoading}
              />
            )}
            {activeTab === 'schema' && <SchemaView />}
            {activeTab === 'governance' && (
              <GovernanceView
                data={data}
                sessionToken={sessionToken}
                onRefreshBootstrap={() => loadBootstrap(tenantSlug, activeCategory, searchQuery)}
                onGoToAccess={() => setActiveTab('access')}
                onSelectTenant={handleSelectTenant}
              />
            )}
            {activeTab === 'access' && (
              <AccessView
                activeTenantId={data.activeTenant.id}
                sessionToken={sessionToken}
                currentUser={currentUser}
                onAuthChange={(tok, user) => {
                  setSessionToken(tok);
                  setCurrentUser(user);
                }}
              />
            )}
            {activeTab === 'registry' && <RegistryView />}
          </>
        ) : null}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#D6CEBE] bg-[#F7F4EE]">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#57534E]">
          <p>
            {data?.network.brandName ?? 'WorldNews Network'} · Legal entity configurable via LEGAL_ENTITY_NAME (Decision D18)
          </p>
          <p>
            Stage 2 Safe Staging (M8.1–M8.2) · GCP Project: worldnews-source · D1/D8/D11/D14/D18 On Hold
          </p>
        </div>
      </footer>
    </div>
  );
}
