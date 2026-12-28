import { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  ExternalLink,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  CheckCircle2,
  Globe,
  Palette,
  Layout,
  FolderPlus,
} from 'lucide-react';
import type {
  SupportedLanguageOption,
  TenantRecord,
  TenantThemeInfo,
} from '../modules/tenant/types';
import {
  LANGUAGE_CATALOG,
  PORTAL_BLUEPRINT_PRESETS,
  getTenantSurfaceTokens,
  type PortalBlueprintPreset,
} from '../modules/tenant/portal-presets';

interface OverviewPayload {
  presets: PortalBlueprintPreset[];
  languages: SupportedLanguageOption[];
  tenants: TenantRecord[];
}

interface PortalGeneratorViewProps {
  sessionToken: string | null;
  editingTenantId: string | null;
  onClearEditingTenant: () => void;
  onRefreshBootstrap: () => void;
  onOpenPortal: (slug: string) => void;
  onOpenEditorial: (slug: string) => void;
  onOpenAiDesk?: (slug: string) => void;
  onGoToSignIn: () => void;
}

export function PortalGeneratorView({
  sessionToken,
  editingTenantId,
  onClearEditingTenant,
  onRefreshBootstrap,
  onOpenPortal,
  onOpenEditorial,
  onOpenAiDesk,
  onGoToSignIn,
}: PortalGeneratorViewProps) {
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Builder mode: 'create' or 'edit'
  const [mode, setMode] = useState<'create' | 'edit'>('create');
  const [activeEditId, setActiveEditId] = useState<string | null>(null);

  // Portal Blueprint / Identity / Theme / Desks / Languages / Widgets
  const [selectedPresetId, setSelectedPresetId] = useState<string>('business-ledger');
  const [name, setName] = useState('Pacific Trade Dispatch');
  const [wordmark, setWordmark] = useState('Pacific Trade Dispatch');
  const [tagline, setTagline] = useState('Maritime, customs & supply-chain intelligence');
  const [slug, setSlug] = useState('pacific-trade');
  const [hostname, setHostname] = useState('pacific-trade.worldnews.local');
  const [primaryCategory, setPrimaryCategory] = useState('Trade & Logistics');
  const [kind, setKind] = useState<'OWNED_MEDIA' | 'SAAS_CUSTOMER'>('SAAS_CUSTOMER');
  const [mission, setMission] = useState(
    'Independent maritime, customs, and supply-chain reporting with verified filing provenance.',
  );
  const [contactEmail, setContactEmail] = useState('editorial@pacific-trade.worldnews.local');
  const [publisherName, setPublisherName] = useState('Pacific Trade Dispatch');

  const [theme, setTheme] = useState<TenantThemeInfo>({
    ...PORTAL_BLUEPRINT_PRESETS[1].theme,
  });

  const [categories, setCategories] = useState<{ slug: string; name: string }[]>([
    { slug: 'markets', name: 'Markets' },
    { slug: 'shipping', name: 'Shipping' },
    { slug: 'trade', name: 'Trade & Supply' },
  ]);
  const [newCatName, setNewCatName] = useState('');

  const [selectedLanguages, setSelectedLanguages] = useState<SupportedLanguageOption[]>([
    LANGUAGE_CATALOG[0],
  ]);

  const [fxEnabled, setFxEnabled] = useState(true);
  const [weatherEnabled, setWeatherEnabled] = useState(true);
  const [newsletterEnabled, setNewsletterEnabled] = useState(true);
  const [requireConflictDisclosure, setRequireConflictDisclosure] = useState(true);
  const [allowAiAutoPublishLowRisk, setAllowAiAutoPublishLowRisk] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/control-center/overview');
      if (!res.ok) throw new Error('Unable to load portal directory.');
      const payload = (await res.json()) as OverviewPayload;
      setOverview(payload);
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Load error.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const loadTenantIntoBuilder = useCallback((t: TenantRecord) => {
    setMode('edit');
    setActiveEditId(t.id);
    setSelectedPresetId(t.portalPresetId ?? 'global-broadsheet');
    setName(t.name);
    setWordmark(t.brand.wordmark);
    setTagline(t.brand.tagline);
    setSlug(t.slug);
    setHostname(t.domains[0]?.hostname ?? `${t.slug}.worldnews.local`);
    setPrimaryCategory(t.primaryCategory);
    setKind(t.kind);
    setMission(t.editorialMission);
    setContactEmail(t.brand.contactEmail);
    setPublisherName(t.brand.publisherName);
    setTheme({ ...t.theme });
    setCategories(t.categories.map((c) => ({ slug: c.slug, name: c.name })));
    setSelectedLanguages(
      t.supportedLanguages && t.supportedLanguages.length > 0
        ? t.supportedLanguages.map((l) => ({ ...l }))
        : [
            LANGUAGE_CATALOG.find((l) => l.code === t.localeProfile.language) ?? {
              code: t.localeProfile.language,
              locale: t.localeProfile.locale,
              label: t.localeProfile.language.toUpperCase(),
              script: t.localeProfile.script,
              direction: t.localeProfile.direction,
            },
          ],
    );
    setFxEnabled(t.settings.fxWidgetEnabled);
    setWeatherEnabled(t.settings.weatherWidgetEnabled);
    setNewsletterEnabled(t.settings.newsletterEnabled);
    setRequireConflictDisclosure(t.settings.requireConflictDisclosure);
    setAllowAiAutoPublishLowRisk(t.settings.allowAiAutoPublishLowRisk);
    setNotice({ kind: 'ok', text: `Editing "${t.name}". Changes apply live after saving.` });
  }, []);

  useEffect(() => {
    if (editingTenantId && overview) {
      const target = overview.tenants.find((t) => t.id === editingTenantId);
      if (target) {
        loadTenantIntoBuilder(target);
        onClearEditingTenant();
      }
    }
  }, [editingTenantId, overview, loadTenantIntoBuilder, onClearEditingTenant]);

  const applyPreset = (preset: PortalBlueprintPreset) => {
    setSelectedPresetId(preset.id);
    setTheme({ ...preset.theme });
    setPrimaryCategory(preset.primaryCategory);
    if (mode === 'create') {
      setTagline(preset.tagline);
      setMission(preset.editorialMission);
      setCategories(preset.starterCategories.map((c) => ({ ...c })));
      setFxEnabled(preset.defaultWidgets.fxWidgetEnabled);
      setWeatherEnabled(preset.defaultWidgets.weatherWidgetEnabled);
      setNewsletterEnabled(preset.defaultWidgets.newsletterEnabled);
      const lang =
        LANGUAGE_CATALOG.find((l) => l.code === preset.defaultLanguage) ?? LANGUAGE_CATALOG[0];
      setSelectedLanguages([lang]);
    }
  };

  const toggleLanguage = (lang: SupportedLanguageOption) => {
    setSelectedLanguages((prev) => {
      const exists = prev.some((l) => l.code === lang.code);
      if (exists) {
        if (prev.length === 1) return prev; // keep at least 1 language
        return prev.filter((l) => l.code !== lang.code);
      }
      return [...prev, lang];
    });
  };

  const handleAddCategory = () => {
    const label = newCatName.trim();
    if (!label) return;
    const catSlug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `desk-${Date.now()}`;
    if (categories.some((c) => c.slug === catSlug)) return;
    setCategories((prev) => [...prev, { slug: catSlug, name: label }]);
    setNewCatName('');
  };

  const handleStartNew = () => {
    setMode('create');
    setActiveEditId(null);
    setName('New Media Outlet');
    setWordmark('New Media Outlet');
    setSlug(`outlet-${Math.floor(Math.random() * 900 + 100)}`);
    setHostname(`outlet-${Math.floor(Math.random() * 900 + 100)}.worldnews.local`);
    setNotice(null);
  };

  const requireAuthHeaders = (): Record<string, string> | null => {
    if (!sessionToken) {
      setNotice({
        kind: 'error',
        text: 'Sign in with owner@worldnews.local in Team & Settings first to generate, clone, or save portal changes.',
      });
      return null;
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionToken}`,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const headers = requireAuthHeaders();
    if (!headers) return;
    setSaving(true);
    setNotice(null);

    const primaryLang = selectedLanguages[0] ?? LANGUAGE_CATALOG[0];
    try {
      if (mode === 'create') {
        headers['Idempotency-Key'] = `gen-${slug}-${Date.now()}`;
        const res = await fetch('/api/v1/tenants', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name,
            slug,
            kind,
            primaryCategory,
            editorialMission: mission,
            hostname,
            language: primaryLang.code,
            locale: primaryLang.locale,
            script: primaryLang.script,
            direction: primaryLang.direction,
            country: primaryLang.code === 'ar' ? 'AE' : primaryLang.code === 'bn' ? 'BD' : 'US',
            timezone:
              primaryLang.code === 'ar'
                ? 'Asia/Dubai'
                : primaryLang.code === 'bn'
                  ? 'Asia/Dhaka'
                  : 'UTC',
            currency:
              primaryLang.code === 'ar' ? 'AED' : primaryLang.code === 'bn' ? 'BDT' : 'USD',
            planCode: kind === 'OWNED_MEDIA' ? 'NETWORK_PILOT' : 'SAAS_GROWTH',
            portalPresetId: selectedPresetId,
            brand: {
              wordmark,
              tagline,
              publisherName,
              contactEmail,
            },
            theme,
            settings: {
              fxWidgetEnabled: fxEnabled,
              weatherWidgetEnabled: weatherEnabled,
              newsletterEnabled,
              requireConflictDisclosure,
              allowAiAutoPublishLowRisk,
            },
            categories,
            supportedLanguages: selectedLanguages,
          }),
        });
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body?.error?.message ?? 'Failed to generate publication.');
        }
        setNotice({
          kind: 'ok',
          text: `Generated "${body.tenant.name}" with a unique theme, ${body.tenant.categories.length} desks, ${selectedLanguages.length} language(s), and a starter story!`,
        });
        await loadOverview();
        onRefreshBootstrap();
        loadTenantIntoBuilder(body.tenant);
      } else if (activeEditId) {
        const res = await fetch(`/api/v1/tenants/${activeEditId}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            name,
            primaryCategory,
            editorialMission: mission,
            portalPresetId: selectedPresetId,
            brand: {
              wordmark,
              tagline,
              publisherName,
              contactEmail,
            },
            theme,
            settings: {
              fxWidgetEnabled: fxEnabled,
              weatherWidgetEnabled: weatherEnabled,
              newsletterEnabled,
              requireConflictDisclosure,
              allowAiAutoPublishLowRisk,
            },
            categories,
            supportedLanguages: selectedLanguages,
            defaultLanguage: primaryLang.code,
            defaultLocale: primaryLang.locale,
            defaultDirection: primaryLang.direction,
          }),
        });
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body?.error?.message ?? 'Failed to save portal settings.');
        }
        setNotice({
          kind: 'ok',
          text: `Saved changes to "${body.tenant.name}". Open Portal Viewer to inspect your live updates.`,
        });
        await loadOverview();
        onRefreshBootstrap();
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleClone = async (source: TenantRecord) => {
    const headers = requireAuthHeaders();
    if (!headers) return;
    const suffix = Math.floor(Math.random() * 900 + 100);
    const res = await fetch(`/api/v1/tenants/${source.id}/clone`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: `${source.name} Edition ${suffix}`,
        slug: `${source.slug}-${suffix}`,
        hostname: `${source.slug}-${suffix}.worldnews.local`,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.error?.message ?? 'Clone failed.' });
      return;
    }
    setNotice({
      kind: 'ok',
      text: `Cloned "${source.name}" -> "${body.tenant.name}". Customize it below or open its portal preview.`,
    });
    await loadOverview();
    onRefreshBootstrap();
    loadTenantIntoBuilder(body.tenant);
  };

  const previewTokens = getTenantSurfaceTokens(theme.surfaceMode);
  const previewPrimaryLang = selectedLanguages[0] ?? LANGUAGE_CATALOG[0];
  const previewIsRtl = previewPrimaryLang.direction === 'RTL';
  const presets = overview?.presets ?? PORTAL_BLUEPRINT_PRESETS;
  const languages = overview?.languages ?? LANGUAGE_CATALOG;

  if (loading || !overview) {
    return <div className="py-12 text-sm text-[#57534E]">Loading Portal Generator Studio...</div>;
  }

  return (
    <div className="space-y-10">
      {/* Studio Header */}
      <div className="border-b border-[#D6CEBE] pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#57534E] uppercase tracking-wider font-medium">
            Multi-Brand Media Outlet Engine
          </p>
          <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-[#1C1917]">
            Portal Generator &amp; Studio
          </h1>
          <p className="text-sm text-[#57534E] max-w-2xl">
            Generate any independent news portal, business ledger, local desk, or investigative journal — then customize its brand, layout, desks, and languages anytime.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleStartNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Media Portal
          </button>
          {!sessionToken && (
            <button
              type="button"
              onClick={onGoToSignIn}
              className="px-4 py-2 text-xs font-medium border border-[#1C1917] text-[#1C1917] cursor-pointer"
            >
              Sign In to Save Changes
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`border p-4 text-xs flex items-center gap-2 ${
            notice.kind === 'ok'
              ? 'border-[#14532D]/40 bg-white text-[#14532D]'
              : 'border-[#9A3412]/40 bg-white text-[#9A3412]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Your Generated Portals Strip */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Your Media Outlets ({overview.tenants.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {overview.tenants.map((t) => {
            const surf = getTenantSurfaceTokens(t.theme.surfaceMode);
            const langCount = t.supportedLanguages?.length ?? t.settings.enabledLanguages.length;
            return (
              <div
                key={t.id}
                className={`border bg-white p-5 space-y-4 transition-shadow hover:shadow-sm ${
                  activeEditId === t.id ? 'border-[#1E3A5F] ring-1 ring-[#1E3A5F]' : 'border-[#D6CEBE]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: t.theme.primaryColor }}
                        title={`Primary: ${t.theme.primaryColor}`}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: t.theme.accentColor }}
                        title={`Accent: ${t.theme.accentColor}`}
                      />
                      <span className="text-[11px] font-mono text-[#57534E] truncate">
                        {t.theme.homepageLayout}
                      </span>
                    </div>
                    <h3 className="font-editorial text-xl font-semibold text-[#1C1917] mt-1.5 truncate">
                      {t.name}
                    </h3>
                    <p className="text-xs text-[#57534E] truncate">
                      {t.domains[0]?.hostname} · {langCount} lang{langCount > 1 ? 's' : ''} · {surf.isDark ? 'Dark' : 'Light'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-3 border-t border-[#E5E0D8]">
                  <button
                    type="button"
                    onClick={() => onOpenPortal(t.slug)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#1C1917] text-white cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    View Live
                  </button>
                  <button
                    type="button"
                    onClick={() => loadTenantIntoBuilder(t)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6CEBE] text-[#1C1917] hover:bg-[#F7F4EE] cursor-pointer"
                  >
                    <PenLine className="w-3 h-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEditorial(t.slug)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6CEBE] text-[#1C1917] hover:bg-[#F7F4EE] cursor-pointer"
                  >
                    Stories
                  </button>
                  {onOpenAiDesk && (
                    <button
                      type="button"
                      onClick={() => onOpenAiDesk(t.slug)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1E3A5F]/40 text-[#1E3A5F] hover:bg-[#F0F5FA] cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      AI Desk
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleClone(t)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D6CEBE] text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                    title="Clone this portal as a new independent outlet"
                  >
                    <Copy className="w-3 h-3" />
                    Clone
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Split-Screen Generator / Customizer + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* LEFT: Builder Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-7 border border-[#D6CEBE] bg-white p-6 space-y-8"
        >
          <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
                {mode === 'create' ? 'Generate New Media Portal' : `Edit Portal: ${name}`}
              </h2>
              <p className="text-xs text-[#57534E]">
                {mode === 'create'
                  ? 'Pick a blueprint below, tailor every detail, and inspect the live preview on the right.'
                  : 'All changes update this outlet independently without affecting any other portal.'}
              </p>
            </div>
            <Sparkles className="w-5 h-5 text-[#1E3A5F] shrink-0" />
          </div>

          {/* 1. Blueprint Presets */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E] flex items-center gap-1.5">
              <Layout className="w-3.5 h-3.5" /> 1. Choose Portal Blueprint
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`p-3 text-left border transition-colors cursor-pointer space-y-1.5 ${
                    selectedPresetId === p.id
                      ? 'border-[#1E3A5F] bg-[#F7F4EE]'
                      : 'border-[#E5E0D8] hover:border-[#D6CEBE]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: p.theme.primaryColor }}
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: p.theme.accentColor }}
                    />
                    <span className="text-[10px] font-mono text-[#57534E]">
                      {p.theme.homepageLayout.split('-')[0]}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#1C1917]">{p.name}</p>
                  <p className="text-[11px] text-[#57534E] line-clamp-2">{p.tagline}</p>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Brand Identity & Domain */}
          <div className="space-y-3 border-t border-[#E5E0D8] pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
              2. Brand Identity &amp; Domain
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="block text-[#57534E]">
                Portal Name
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (mode === 'create') setWordmark(e.target.value);
                  }}
                  required
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                />
              </label>
              <label className="block text-[#57534E]">
                Masthead Wordmark
                <input
                  value={wordmark}
                  onChange={(e) => setWordmark(e.target.value)}
                  required
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                />
              </label>
              <label className="block text-[#57534E] sm:col-span-2">
                Tagline
                <input
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                />
              </label>
              {mode === 'create' && (
                <>
                  <label className="block text-[#57534E]">
                    Unique Slug
                    <input
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      required
                      pattern="[a-z0-9\-]+"
                      className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm font-mono text-[#1C1917]"
                    />
                  </label>
                  <label className="block text-[#57534E]">
                    Domain / Hostname
                    <input
                      value={hostname}
                      onChange={(e) => setHostname(e.target.value)}
                      required
                      className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm font-mono text-[#1C1917]"
                    />
                  </label>
                </>
              )}
              <label className="block text-[#57534E]">
                Primary Focus / Category
                <input
                  value={primaryCategory}
                  onChange={(e) => setPrimaryCategory(e.target.value)}
                  required
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                />
              </label>
              <label className="block text-[#57534E]">
                Commercial Type
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as 'OWNED_MEDIA' | 'SAAS_CUSTOMER')}
                  disabled={mode === 'edit'}
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917] disabled:opacity-60"
                >
                  <option value="OWNED_MEDIA">Owned Network Brand</option>
                  <option value="SAAS_CUSTOMER">External Client Outlet</option>
                </select>
              </label>
              <label className="block text-[#57534E]">
                Publisher Legal Name
                <input
                  value={publisherName}
                  onChange={(e) => setPublisherName(e.target.value)}
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                />
              </label>
              <label className="block text-[#57534E]">
                Editorial Contact Email
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                />
              </label>
              <label className="block text-[#57534E] sm:col-span-2">
                Editorial Mission &amp; Context
                <textarea
                  rows={2}
                  value={mission}
                  onChange={(e) => setMission(e.target.value)}
                  required
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                />
              </label>
            </div>
          </div>

          {/* 3. Visual Theme & Layout */}
          <div className="space-y-3 border-t border-[#E5E0D8] pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E] flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" /> 3. Brand Theme &amp; Layout Engine
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <label className="block text-[#57534E]">
                Primary Brand Color
                <input
                  type="color"
                  value={theme.primaryColor}
                  onChange={(e) => setTheme((prev) => ({ ...prev, primaryColor: e.target.value }))}
                  className="mt-1 w-full h-9 border border-[#D6CEBE] bg-white p-0.5 cursor-pointer"
                />
              </label>
              <label className="block text-[#57534E]">
                Accent Color
                <input
                  type="color"
                  value={theme.accentColor}
                  onChange={(e) => setTheme((prev) => ({ ...prev, accentColor: e.target.value }))}
                  className="mt-1 w-full h-9 border border-[#D6CEBE] bg-white p-0.5 cursor-pointer"
                />
              </label>
              <label className="block text-[#57534E]">
                Surface Theme
                <select
                  value={theme.surfaceMode}
                  onChange={(e) =>
                    setTheme((prev) => ({
                      ...prev,
                      surfaceMode: e.target.value as TenantThemeInfo['surfaceMode'],
                    }))
                  }
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-2 text-xs text-[#1C1917]"
                >
                  <option value="archival-light">Archival Paper</option>
                  <option value="gallery-stark">Gallery White</option>
                  <option value="slate-dark">Dark Journal</option>
                </select>
              </label>
              <label className="block text-[#57534E]">
                Homepage Layout
                <select
                  value={theme.homepageLayout}
                  onChange={(e) =>
                    setTheme((prev) => ({
                      ...prev,
                      homepageLayout: e.target.value as TenantThemeInfo['homepageLayout'],
                    }))
                  }
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-2 text-xs text-[#1C1917]"
                >
                  <option value="broadsheet-3-tier">Classic Broadsheet</option>
                  <option value="briefing-index">Executive Briefing</option>
                  <option value="regional-grid">Magazine Grid</option>
                </select>
              </label>
            </div>
          </div>

          {/* 4. Multi-Language Editions */}
          <div className="space-y-3 border-t border-[#E5E0D8] pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" /> 4. Languages &amp; Script Editions
            </h3>
            <p className="text-xs text-[#57534E]">
              Select one or more languages for this outlet. Readers get a live language switcher inside the portal.
            </p>
            <div className="flex flex-wrap gap-2">
              {languages.map((lang) => {
                const active = selectedLanguages.some((l) => l.code === lang.code);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => toggleLanguage(lang)}
                    className={`px-3 py-1.5 text-xs font-medium border cursor-pointer transition-colors ${
                      active
                        ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                        : 'border-[#D6CEBE] bg-[#FBF9F5] text-[#44403C]'
                    }`}
                  >
                    {lang.label} ({lang.direction})
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Desks / Categories Manager */}
          <div className="space-y-3 border-t border-[#E5E0D8] pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E] flex items-center gap-1.5">
              <FolderPlus className="w-3.5 h-3.5" /> 5. Desks &amp; Navigation Sections
            </h3>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat, idx) => (
                <span
                  key={`${cat.slug}-${idx}`}
                  className="inline-flex items-center gap-1.5 border border-[#D6CEBE] bg-[#F7F4EE] px-2.5 py-1 text-xs text-[#1C1917]"
                >
                  {cat.name}
                  {categories.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setCategories((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#57534E] hover:text-[#9A3412] cursor-pointer"
                      aria-label={`Remove ${cat.name}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="flex gap-2 max-w-sm">
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCategory();
                  }
                }}
                placeholder="Add desk (e.g. Energy, Sports)..."
                className="flex-1 border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-1.5 text-xs text-[#1C1917]"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className="px-3 py-1.5 text-xs font-medium border border-[#1C1917] text-[#1C1917] cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>

          {/* 6. Portal Modules & Editorial Safeguards */}
          <div className="space-y-2.5 border-t border-[#E5E0D8] pt-5 text-xs text-[#44403C]">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
              6. Enabled Modules &amp; Safeguards
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                ['Currency Reference Widget', fxEnabled, setFxEnabled],
                ['Regional Weather Bulletins', weatherEnabled, setWeatherEnabled],
                ['Reader Newsletter Signup', newsletterEnabled, setNewsletterEnabled],
                ['Require Conflict Disclosures', requireConflictDisclosure, setRequireConflictDisclosure],
                ['Allow Low-Risk AI Auto-Publish', allowAiAutoPublishLowRisk, setAllowAiAutoPublishLowRisk],
              ].map(([label, checked, setter]) => (
                <label key={label as string} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked as boolean}
                    onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                  />
                  <span>{label as string}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#E5E0D8] flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-xs font-semibold bg-[#1E3A5F] text-white cursor-pointer disabled:opacity-60"
            >
              {saving
                ? 'Saving...'
                : mode === 'create'
                  ? 'Generate Media Portal'
                  : 'Save Portal Changes'}
            </button>
            {mode === 'edit' && (
              <button
                type="button"
                onClick={() => onOpenPortal(slug)}
                className="px-4 py-2.5 text-xs font-medium border border-[#1C1917] text-[#1C1917] cursor-pointer"
              >
                Open Live Portal →
              </button>
            )}
          </div>
        </form>

        {/* RIGHT: Sticky Live Brand Preview */}
        <aside className="xl:col-span-5 xl:sticky xl:top-24 space-y-3">
          <div className="flex items-center justify-between text-xs text-[#57534E]">
            <span className="font-medium uppercase tracking-wide">Live Outlet Preview</span>
            <span className="font-mono">{theme.homepageLayout} · {previewPrimaryLang.direction}</span>
          </div>
          <div
            dir={previewIsRtl ? 'rtl' : 'ltr'}
            className="border shadow-sm overflow-hidden transition-colors"
            style={{
              backgroundColor: previewTokens.pageBg,
              borderColor: previewTokens.border,
              color: previewTokens.textPrimary,
              fontFamily: previewIsRtl
                ? `${theme.rtlFont || 'Amiri'}, serif`
                : `${theme.bodyFont || 'Poppins'}, sans-serif`,
            }}
          >
            {/* Preview Masthead */}
            <div
              className="px-5 py-4 border-b space-y-2"
              style={{ borderColor: previewTokens.border, backgroundColor: previewTokens.subtleBg }}
            >
              <div className="flex items-center justify-between gap-2 text-[10px]" style={{ color: previewTokens.textMuted }}>
                <span className="truncate">{hostname}</span>
                <span>{selectedLanguages.map((l) => l.code.toUpperCase()).join(' / ')}</span>
              </div>
              <h3
                className="text-2xl font-semibold leading-tight"
                style={{
                  color: previewTokens.textPrimary,
                  fontFamily: `${previewIsRtl ? theme.rtlFont || 'Amiri' : theme.displayFont || 'Cormorant Garamond'}, serif`,
                }}
              >
                {wordmark || 'Your Media Brand'}
              </h3>
              <p className="text-xs line-clamp-2" style={{ color: previewTokens.textSecondary }}>
                {tagline || mission}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-2">
                {categories.slice(0, 5).map((cat, idx) => (
                  <span
                    key={`${cat.slug}-${idx}`}
                    className="px-2 py-0.5 text-[10px] font-medium border"
                    style={{
                      backgroundColor: idx === 0 ? theme.primaryColor : 'transparent',
                      color: idx === 0 ? (previewTokens.isDark ? '#0F172A' : '#FFFFFF') : previewTokens.textSecondary,
                      borderColor: idx === 0 ? theme.primaryColor : previewTokens.border,
                    }}
                  >
                    {cat.name}
                  </span>
                ))}
              </div>
            </div>

            {/* Preview Body matching selected Layout Engine */}
            <div className="p-5 space-y-4">
              {theme.homepageLayout === 'briefing-index' ? (
                <div className="space-y-3">
                  <div
                    className="p-3 border space-y-1"
                    style={{ borderColor: previewTokens.border, backgroundColor: previewTokens.cardBg }}
                  >
                    <p className="text-[10px] font-semibold uppercase" style={{ color: theme.accentColor }}>
                      Lead Briefing · {categories[0]?.name ?? 'News'}
                    </p>
                    <p className="text-sm font-semibold">
                      {previewIsRtl
                        ? `افتتاحية ${wordmark}: تغطية اقتصادية موثقة`
                        : `${wordmark} launches dedicated daily briefings`}
                    </p>
                  </div>
                  {[2, 3].map((n) => (
                    <div
                      key={n}
                      className="flex gap-3 pb-2 border-b text-xs"
                      style={{ borderColor: previewTokens.border }}
                    >
                      <span className="font-mono font-semibold opacity-50" style={{ color: theme.accentColor }}>
                        0{n}
                      </span>
                      <span className="truncate">Sample story headline in {categories[n - 1]?.name ?? 'Desk'}</span>
                    </div>
                  ))}
                </div>
              ) : theme.homepageLayout === 'regional-grid' ? (
                <div className="grid grid-cols-2 gap-3">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="border overflow-hidden"
                      style={{ borderColor: previewTokens.border, backgroundColor: previewTokens.cardBg }}
                    >
                      <div className="h-14" style={{ backgroundColor: idx === 0 ? theme.primaryColor : theme.accentColor, opacity: 0.25 }} />
                      <div className="p-2.5 space-y-1">
                        <p className="text-[9px] font-semibold uppercase" style={{ color: theme.accentColor }}>
                          {categories[idx % categories.length]?.name ?? 'Desk'}
                        </p>
                        <p className="text-[11px] font-semibold leading-tight">
                          {idx === 0 ? `Welcome to ${wordmark}` : 'Independent story preview'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="h-28 w-full" style={{ backgroundColor: theme.primaryColor, opacity: 0.18 }} />
                  <p className="text-[10px] font-semibold uppercase" style={{ color: theme.accentColor }}>
                    Original · {categories[0]?.name ?? 'Lead Desk'}
                  </p>
                  <p className="text-base font-semibold leading-snug">
                    {previewIsRtl
                      ? `انطلاق ${wordmark}: تغطية مستقلة`
                      : `Welcome to ${wordmark}: ${tagline}`}
                  </p>
                  <p className="text-xs line-clamp-2" style={{ color: previewTokens.textSecondary }}>
                    {mission}
                  </p>
                </div>
              )}

              {/* Preview Enabled Modules Strip */}
              <div
                className="pt-3 border-t flex flex-wrap gap-2 text-[10px]"
                style={{ borderColor: previewTokens.border, color: previewTokens.textMuted }}
              >
                {fxEnabled && <span>• FX Converter</span>}
                {weatherEnabled && <span>• Weather</span>}
                {newsletterEnabled && <span>• Newsletter</span>}
                {requireConflictDisclosure && <span>• Conflict Disclosures</span>}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
