/**
 * Industry-grade News & Media Portal Blueprint Presets and Theme Token Helpers.
 * Inspired by HeptaGen Pro's configurable site-engine presets, adapted for BRD v2.0
 * multi-tenant isolation (D2.0-1), multilingual/RTL foundations (D2.0-4), and
 * Business News Pilot editorial safeguards (D2.0-5).
 */

import type { TenantThemeInfo, TextDirection, SupportedLanguageOption } from './types';

export interface PortalBlueprintPreset {
  id: string;
  name: string;
  tagline: string;
  description: string;
  primaryCategory: string;
  defaultDirection: TextDirection;
  defaultLanguage: string;
  defaultLocale: string;
  defaultScript: string;
  defaultCurrency: string;
  defaultTimezone: string;
  editorialMission: string;
  theme: TenantThemeInfo;
  starterCategories: { slug: string; name: string }[];
  defaultWidgets: {
    fxWidgetEnabled: boolean;
    weatherWidgetEnabled: boolean;
    newsletterEnabled: boolean;
  };
}

export const LANGUAGE_CATALOG: SupportedLanguageOption[] = [
  { code: 'en', locale: 'en-US', label: 'English', script: 'Latn', direction: 'LTR' },
  { code: 'bn', locale: 'bn-BD', label: 'বাংলা (Bangla)', script: 'Beng', direction: 'LTR' },
  { code: 'ar', locale: 'ar-AE', label: 'العربية (Arabic)', script: 'Arab', direction: 'RTL' },
  { code: 'es', locale: 'es-ES', label: 'Español', script: 'Latn', direction: 'LTR' },
  { code: 'fr', locale: 'fr-FR', label: 'Français', script: 'Latn', direction: 'LTR' },
];

export const PORTAL_BLUEPRINT_PRESETS: PortalBlueprintPreset[] = [
  {
    id: 'global-broadsheet',
    name: 'Global Broadsheet',
    tagline: 'Flagship international & civic journalism',
    description: 'Classic three-tier newspaper front page with archival cream paper, deep navy masthead, and high-contrast serif headlines.',
    primaryCategory: 'World & Affairs',
    defaultDirection: 'LTR',
    defaultLanguage: 'en',
    defaultLocale: 'en-US',
    defaultScript: 'Latn',
    defaultCurrency: 'USD',
    defaultTimezone: 'UTC',
    editorialMission: 'Independent international reporting, verified public-record investigations, and balanced regional dispatches.',
    theme: {
      primaryColor: '#1E3A5F',
      accentColor: '#9A3412',
      surfaceMode: 'archival-light',
      displayFont: 'Cormorant Garamond',
      bodyFont: 'Poppins',
      rtlFont: 'Amiri',
      homepageLayout: 'broadsheet-3-tier',
    },
    starterCategories: [
      { slug: 'world', name: 'World' },
      { slug: 'economy', name: 'Economy' },
      { slug: 'policy', name: 'Policy' },
      { slug: 'opinion', name: 'Opinion' },
    ],
    defaultWidgets: { fxWidgetEnabled: false, weatherWidgetEnabled: true, newsletterEnabled: true },
  },
  {
    id: 'business-ledger',
    name: 'Business & Markets Ledger',
    tagline: 'Executive finance, corporate filings & trade',
    description: 'Scannable briefing-index layout tuned for corporate disclosures, central-bank releases, FX rates, and market-sensitive safeguards.',
    primaryCategory: 'Business & Markets',
    defaultDirection: 'LTR',
    defaultLanguage: 'en',
    defaultLocale: 'en-US',
    defaultScript: 'Latn',
    defaultCurrency: 'USD',
    defaultTimezone: 'America/New_York',
    editorialMission: 'Evidence-led corporate, trade, and capital-markets reporting backed by official filings and explicit conflict disclosures.',
    theme: {
      primaryColor: '#0F172A',
      accentColor: '#B45309',
      surfaceMode: 'archival-light',
      displayFont: 'Cormorant Garamond',
      bodyFont: 'Poppins',
      rtlFont: 'Amiri',
      homepageLayout: 'briefing-index',
    },
    starterCategories: [
      { slug: 'markets', name: 'Markets' },
      { slug: 'companies', name: 'Companies' },
      { slug: 'trade', name: 'Trade & Supply' },
      { slug: 'disclosures', name: 'Filings' },
    ],
    defaultWidgets: { fxWidgetEnabled: true, weatherWidgetEnabled: true, newsletterEnabled: true },
  },
  {
    id: 'tech-journal',
    name: 'Tech & AI Review',
    tagline: 'Innovation, startups, science & digital economy',
    description: 'Clean gallery-white magazine grid featuring crisp typography, indigo accents, and visual story cards for founders and engineers.',
    primaryCategory: 'Technology & AI',
    defaultDirection: 'LTR',
    defaultLanguage: 'en',
    defaultLocale: 'en-US',
    defaultScript: 'Latn',
    defaultCurrency: 'USD',
    defaultTimezone: 'America/Los_Angeles',
    editorialMission: 'Rigorous analysis of software, AI infrastructure, venture capital, and digital policy without hype or unverified benchmarks.',
    theme: {
      primaryColor: '#1E1B4B',
      accentColor: '#4F46E5',
      surfaceMode: 'gallery-stark',
      displayFont: 'Poppins',
      bodyFont: 'Poppins',
      rtlFont: 'Amiri',
      homepageLayout: 'regional-grid',
    },
    starterCategories: [
      { slug: 'ai-systems', name: 'AI Systems' },
      { slug: 'startups', name: 'Startups & VC' },
      { slug: 'science', name: 'Science' },
      { slug: 'policy', name: 'Tech Policy' },
    ],
    defaultWidgets: { fxWidgetEnabled: false, weatherWidgetEnabled: false, newsletterEnabled: true },
  },
  {
    id: 'regional-dispatch',
    name: 'Local & Regional Dispatch',
    tagline: 'City desk, community affairs & daily bulletins',
    description: 'Approachable regional card grid designed for metropolitan bureaus, bilingual local editions, weather bulletins, and civic accountability.',
    primaryCategory: 'Regional & Local',
    defaultDirection: 'LTR',
    defaultLanguage: 'bn',
    defaultLocale: 'bn-BD',
    defaultScript: 'Beng',
    defaultCurrency: 'BDT',
    defaultTimezone: 'Asia/Dhaka',
    editorialMission: 'Hyper-local reporting serving cities and communities with verified civic data, regional business updates, and weather advisories.',
    theme: {
      primaryColor: '#14532D',
      accentColor: '#B45309',
      surfaceMode: 'archival-light',
      displayFont: 'Cormorant Garamond',
      bodyFont: 'Poppins',
      rtlFont: 'Amiri',
      homepageLayout: 'regional-grid',
    },
    starterCategories: [
      { slug: 'metro', name: 'Metro Desk' },
      { slug: 'commerce', name: 'Local Commerce' },
      { slug: 'civic', name: 'Civic Notices' },
      { slug: 'culture', name: 'Culture' },
    ],
    defaultWidgets: { fxWidgetEnabled: true, weatherWidgetEnabled: true, newsletterEnabled: true },
  },
  {
    id: 'arabia-rtl',
    name: 'Arabic RTL Desk',
    tagline: 'بوابة إخبارية عربية متكاملة باتجاه من اليمين إلى اليسار',
    description: 'Native right-to-left broadsheet powered by Amiri editorial serif, regional business coverage, and multilingual linked editions.',
    primaryCategory: 'Regional Business (RTL)',
    defaultDirection: 'RTL',
    defaultLanguage: 'ar',
    defaultLocale: 'ar-AE',
    defaultScript: 'Arab',
    defaultCurrency: 'AED',
    defaultTimezone: 'Asia/Dubai',
    editorialMission: 'تغطية إخبارية واقتصادية موثقة مع فصل واضح بين الخبر والتحليل والمحتوى المدفوع.',
    theme: {
      primaryColor: '#064E3B',
      accentColor: '#9A3412',
      surfaceMode: 'archival-light',
      displayFont: 'Amiri',
      bodyFont: 'Amiri',
      rtlFont: 'Amiri',
      homepageLayout: 'broadsheet-3-tier',
    },
    starterCategories: [
      { slug: 'markets', name: 'الأسواق' },
      { slug: 'economy', name: 'الاقتصاد' },
      { slug: 'companies', name: 'الشركات' },
      { slug: 'opinion', name: 'آراء وتحليلات' },
    ],
    defaultWidgets: { fxWidgetEnabled: true, weatherWidgetEnabled: true, newsletterEnabled: true },
  },
  {
    id: 'dark-investigative',
    name: 'Investigative Journal',
    tagline: 'Longform essays, deep reporting & document briefings',
    description: 'High-contrast dark-slate editorial journal built for weekend features, investigative series, and reader-supported journalism.',
    primaryCategory: 'Investigative Journal',
    defaultDirection: 'LTR',
    defaultLanguage: 'en',
    defaultLocale: 'en-GB',
    defaultScript: 'Latn',
    defaultCurrency: 'GBP',
    defaultTimezone: 'Europe/London',
    editorialMission: 'In-depth, document-backed investigative journalism examining power, supply chains, climate finance, and public accountability.',
    theme: {
      primaryColor: '#F8FAFC',
      accentColor: '#D97706',
      surfaceMode: 'slate-dark',
      displayFont: 'Cormorant Garamond',
      bodyFont: 'Poppins',
      rtlFont: 'Amiri',
      homepageLayout: 'briefing-index',
    },
    starterCategories: [
      { slug: 'investigations', name: 'Investigations' },
      { slug: 'longform', name: 'Longform' },
      { slug: 'documents', name: 'Public Records' },
      { slug: 'letters', name: 'Letters' },
    ],
    defaultWidgets: { fxWidgetEnabled: false, weatherWidgetEnabled: false, newsletterEnabled: true },
  },
];

export function getPresetById(id: string | undefined): PortalBlueprintPreset | undefined {
  if (!id) return undefined;
  return PORTAL_BLUEPRINT_PRESETS.find((p) => p.id === id);
}

export interface SurfaceTokens {
  pageBg: string;
  cardBg: string;
  subtleBg: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  isDark: boolean;
}

export function getTenantSurfaceTokens(surfaceMode: TenantThemeInfo['surfaceMode']): SurfaceTokens {
  if (surfaceMode === 'slate-dark') {
    return {
      pageBg: '#0F172A',
      cardBg: '#1E293B',
      subtleBg: '#162033',
      border: '#334155',
      textPrimary: '#F8FAFC',
      textSecondary: '#CBD5E1',
      textMuted: '#94A3B8',
      isDark: true,
    };
  }
  if (surfaceMode === 'gallery-stark') {
    return {
      pageBg: '#FFFFFF',
      cardBg: '#F8FAFC',
      subtleBg: '#F1F5F9',
      border: '#E2E8F0',
      textPrimary: '#0F172A',
      textSecondary: '#334155',
      textMuted: '#64748B',
      isDark: false,
    };
  }
  return {
    pageBg: '#FBF9F5',
    cardBg: '#FFFFFF',
    subtleBg: '#F7F4EE',
    border: '#D6CEBE',
    textPrimary: '#1C1917',
    textSecondary: '#44403C',
    textMuted: '#57534E',
    isDark: false,
  };
}
