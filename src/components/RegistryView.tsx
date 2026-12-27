import { useEffect, useState } from 'react';

export function RegistryView() {
  const [markdown, setMarkdown] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/v1/registry')
      .then((res) => {
        if (!res.ok) throw new Error('Unable to read PROJECT_STATUS_REGISTRY.md.');
        return res.json() as Promise<{ file: string; markdown: string }>;
      })
      .then((payload) => setMarkdown(payload.markdown))
      .catch((err) => setError(err instanceof Error ? err.message : 'Load error.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="py-12 text-sm text-[#57534E]">Loading PROJECT_STATUS_REGISTRY.md...</div>;
  }

  if (error) {
    return (
      <div className="border border-[#9A3412]/40 bg-white p-6 text-sm text-[#9A3412]">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D6CEBE] pb-6 space-y-2">
        <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-[#1C1917]">
          Project Status Registry
        </h1>
        <p className="text-sm text-[#57534E]">
          Live read-only view of PROJECT_STATUS_REGISTRY.md — the single source of truth for Milestones M0–M8 and Sync Ledger entries.
        </p>
      </div>
      <div className="border border-[#D6CEBE] bg-white p-6 overflow-x-auto">
        <pre className="text-xs font-mono leading-relaxed text-[#1C1917] whitespace-pre-wrap">
          {markdown}
        </pre>
      </div>
    </div>
  );
}
