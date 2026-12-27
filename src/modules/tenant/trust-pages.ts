/**
 * Dynamic Publisher Trust Pages builder (BRD v2.0 Section 9.3 & 20A.3).
 * Never fabricates legal registrations, licenses, or addresses (Decision D18 stays configurable).
 */

import type { TenantRecord } from './types';

export type TrustPageSlug =
  | 'about'
  | 'contact'
  | 'editorial-policy'
  | 'corrections'
  | 'privacy'
  | 'terms';

export interface TrustPageContent {
  slug: TrustPageSlug;
  title: string;
  summary: string;
  sections: { heading: string; body: string }[];
  updatedAt: string;
}

export function buildTenantTrustPages(
  tenant: TenantRecord,
  legalEntityName: string,
): TrustPageContent[] {
  const isRtl = tenant.localeProfile.direction === 'RTL';
  const publisher = tenant.brand.publisherName;
  const email = tenant.brand.contactEmail;
  const conflict = tenant.brand.conflictPolicy;

  if (isRtl) {
    return [
      {
        slug: 'about',
        title: 'حول المنصة',
        summary: tenant.editorialMission,
        sections: [
          {
            heading: 'الهوية التحريرية',
            body: `تعمل منصة ${publisher} وفق نموذج الأخبار الهجين الذي يفصل بين الاستقلالية التحريرية للمحرر المسؤول وسياسات الأمان المركزية للشبكة.`,
          },
          {
            heading: 'الكيان القانوني',
            body: `حالة التسجيل القانوني: ${legalEntityName}. يتم تحديث البيانات الرسمية قبل الإطلاق العام (القرار D18).`,
          },
        ],
        updatedAt: tenant.updatedAt,
      },
      {
        slug: 'contact',
        title: 'تواصل معنا',
        summary: 'قنوات التواصل مع هيئة التحرير وطلبات التصحيح والشكاوى.',
        sections: [
          {
            heading: 'البريد التحريري',
            body: `للملاحظات التحريرية أو حق الرد: ${email}`,
          },
        ],
        updatedAt: tenant.updatedAt,
      },
      {
        slug: 'editorial-policy',
        title: 'السياسة التحريرية',
        summary: 'معايير التحقق من المصادر والذكاء الاصطناعي وتضارب المصالح.',
        sections: [
          { heading: 'تضارب المصالح', body: conflict },
          {
            heading: 'الذكاء الاصطناعي الخاضع للسياسات',
            body: 'لا تُنشر المواد عالية المخاطر أو المؤثرة على الأسواق آلياً دون مراجعة بشرية مختصة وتوثيق المصادر.',
          },
        ],
        updatedAt: tenant.updatedAt,
      },
      {
        slug: 'corrections',
        title: 'التصحيحات والتوضيحات',
        summary: 'سجل شفاف للتصحيحات بعد النشر وطلبات حق الرد.',
        sections: [
          {
            heading: 'منهجية التصحيح',
            body: 'يُحتفظ بتاريخ التعديل العلني لكل خبر مصحح أو مسحوب مع بيان السبب وتاريخ الاعتماد التحريري.',
          },
        ],
        updatedAt: tenant.updatedAt,
      },
      {
        slug: 'privacy',
        title: 'الخصوصية والبيانات',
        summary: 'إدارة موافقات النشرات البريدية وحماية بيانات القراء.',
        sections: [
          {
            heading: 'موافقة النشرة البريدية',
            body: 'لا يتم إرسال أي نشرة بريدية دون موافقة صريحة من القارئ مع إمكانية إلغاء الاشتراك في أي وقت.',
          },
        ],
        updatedAt: tenant.updatedAt,
      },
      {
        slug: 'terms',
        title: 'الشروط وإخلاء المسؤولية المالية',
        summary: 'الأخبار والبيانات المرجعية ليست نصيحة استثمارية.',
        sections: [
          {
            heading: 'بيانات الأسواق والعملات',
            body: tenant.settings.marketDataDelayNotice,
          },
        ],
        updatedAt: tenant.updatedAt,
      },
    ];
  }

  return [
    {
      slug: 'about',
      title: 'About This Publication',
      summary: tenant.editorialMission,
      sections: [
        {
          heading: 'Hybrid Newsroom Governance',
          body: `${publisher} operates under the WorldNews hybrid newsroom model (D2.0-2), preserving independent editorial accountability while adhering to network security and legal controls.`,
        },
        {
          heading: 'Legal Ownership & Entity Status',
          body: `Registered publisher entity: ${legalEntityName}. Confirm final corporate registration details prior to public launch (Founder Decision D18).`,
        },
      ],
      updatedAt: tenant.updatedAt,
    },
    {
      slug: 'contact',
      title: 'Contact & Right of Reply',
      summary: 'Direct editorial, corrections, and complaints desk contacts.',
      sections: [
        {
          heading: 'Editorial Desk',
          body: `Reach the accountable newsroom desk for tips, clarifications, or right-of-reply inquiries at ${email}.`,
        },
        {
          heading: 'Corrections & Complaints',
          body: 'Submit verifiable source documentation referencing the article URL, publication timestamp, and disputed claim.',
        },
      ],
      updatedAt: tenant.updatedAt,
    },
    {
      slug: 'editorial-policy',
      title: 'Editorial Policy & Standards',
      summary: 'Sourcing provenance, content labelling, conflict-of-interest, and AI governance rules.',
      sections: [
        {
          heading: 'Content Separation & Labelling',
          body: 'Every published item displays an explicit label: Original, Analysis, Opinion, Press Release, Sponsored, or Data Bulletin. Journalism is strictly separated from sponsored promotions.',
        },
        {
          heading: 'Conflict of Interest',
          body: conflict,
        },
        {
          heading: 'Policy-Bounded AI Assistance',
          body: 'AI agents assist with triage, summaries, and draft preparation only within explicit policies (D2.0-3). Market-moving, legal, and high-risk claims require qualified human review before publication.',
        },
      ],
      updatedAt: tenant.updatedAt,
    },
    {
      slug: 'corrections',
      title: 'Corrections & Retractions Policy',
      summary: 'Public, append-only correction history and retraction transparency.',
      sections: [
        {
          heading: 'How Corrections Work',
          body: 'When factual errors are verified after publication, we append a dated correction notice detailing what changed without silently deleting history. Retracted articles retain an explanatory notice.',
        },
      ],
      updatedAt: tenant.updatedAt,
    },
    {
      slug: 'privacy',
      title: 'Privacy Policy',
      summary: 'Reader consent, minimal collection, and tenant-scoped data retention.',
      sections: [
        {
          heading: 'Newsletter Consent',
          body: 'Category-scoped newsletter subscriptions require explicit opt-in consent, are isolated per publication tenant, and allow one-click unsubscribe.',
        },
        {
          heading: 'Data Isolation',
          body: 'Reader profiles and preferences belong strictly to the publication tenant where they registered and are never silently pooled across unrelated SaaS tenants.',
        },
      ],
      updatedAt: tenant.updatedAt,
    },
    {
      slug: 'terms',
      title: 'Terms & Market Data Disclaimer',
      summary: 'Informational reporting only — no investment advice or guaranteed forecasts.',
      sections: [
        {
          heading: 'No Investment Advice',
          body: 'Coverage of companies, trade, filings, and currencies is strictly informational journalism and does not constitute financial or investment advice.',
        },
        {
          heading: 'Data Delay & Attribution',
          body: tenant.settings.marketDataDelayNotice,
        },
      ],
      updatedAt: tenant.updatedAt,
    },
  ];
}
