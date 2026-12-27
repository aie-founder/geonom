/**
 * Canonical 10-Step Idempotent Publication Setup Wizard (BRD v2.0 Sec 4.2 & 21).
 */

export interface SetupWizardStep {
  step: number;
  code: string;
  title: string;
  description: string;
  gateNote: string;
}

export const PUBLICATION_SETUP_STEPS: SetupWizardStep[] = [
  {
    step: 1,
    code: 'IDENTITY',
    title: 'Publication Identity & Ownership',
    description: 'Name, slug, commercial kind (Owned Media vs SaaS Customer), and primary category.',
    gateNote: 'Creates tenant record in DRAFT status.',
  },
  {
    step: 2,
    code: 'LOCALE_RTL',
    title: 'Language, Locale, Script & RTL',
    description: 'Separate language, locale, script, text direction (LTR/RTL), timezone, and currency.',
    gateNote: 'Honors D2.0-4 Day-1 multilingual foundations.',
  },
  {
    step: 3,
    code: 'BRAND_THEME',
    title: 'Brand, Theme & Typography',
    description: 'Wordmark, tagline, surface mode, Latin/RTL font pairing, and homepage layout.',
    gateNote: 'Configures tenant without forking code.',
  },
  {
    step: 4,
    code: 'MISSION_TAXONOMY',
    title: 'Editorial Mission & Categories',
    description: 'Mission charter, conflict-of-interest policy, and initial desk taxonomy.',
    gateNote: 'Replaces hardcoded navigation links.',
  },
  {
    step: 5,
    code: 'DOMAIN_DNS',
    title: 'Domain Ownership & DNS TXT Token',
    description: 'Register primary hostname and generate DNS TXT ownership challenge token.',
    gateNote: 'Moves tenant to PENDING_VERIFICATION.',
  },
  {
    step: 6,
    code: 'NEWSROOM_ROLES',
    title: 'Newsroom Team & Accountable Editor',
    description: 'Assign Publisher/Owner, Editor-in-Chief, and initial reporter invitations.',
    gateNote: 'Enforces D2.0-2 named accountability.',
  },
  {
    step: 7,
    code: 'SOURCES_RIGHTS',
    title: 'Approved Sources & Licensing',
    description: 'Attach official filings/RSS/licensed feeds with delay and attribution rules.',
    gateNote: 'No unapproved full-text scraping.',
  },
  {
    step: 8,
    code: 'AI_POLICY',
    title: 'AI Governance & Escalation Policy',
    description: 'Configure policy-bounded autonomy, high-risk escalation, and kill switches.',
    gateNote: 'Defaults to human review required (D2.0-3).',
  },
  {
    step: 9,
    code: 'COMPLIANCE',
    title: 'Jurisdiction & Compliance Checklist',
    description: 'Review editorial policy, privacy notice, and licensing tasks with evidence notes.',
    gateNote: 'Recorded strictly as "operator-marked complete" (never auto-approved legal advice).',
  },
  {
    step: 10,
    code: 'PROVISION_LAUNCH',
    title: 'Preview, Provision & Activate',
    description: 'Run idempotent provisioning job driving PENDING_VERIFICATION -> PROVISIONING -> STAGING -> ACTIVE.',
    gateNote: 'Requires Idempotency-Key header and verified domain.',
  },
];
