import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { SchemaCatalogPayload } from '../types/api';

export function SchemaView() {
  const [catalog, setCatalog] = useState<SchemaCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState('ALL');
  const [query, setQuery] = useState('');

  useEffect(() => {
    fetch('/api/v1/schema')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load schema catalog.');
        return res.json() as Promise<SchemaCatalogPayload>;
      })
      .then((payload) => setCatalog(payload))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load schema.'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    if (!catalog) return [];
    const q = query.trim().toLowerCase();
    return catalog.entities.filter((entity) => {
      if (selectedDomain !== 'ALL' && entity.domain !== selectedDomain) return false;
      if (!q) return true;
      return (
        entity.name.toLowerCase().includes(q) ||
        entity.tableName.toLowerCase().includes(q) ||
        entity.note.toLowerCase().includes(q)
      );
    });
  }, [catalog, selectedDomain, query]);

  if (loading) {
    return <div className="py-12 text-sm text-[#57534E]">Loading PostgreSQL schema catalog...</div>;
  }

  if (error || !catalog) {
    return (
      <div className="border border-[#9A3412]/40 bg-white p-6 text-sm text-[#9A3412]">
        {error ?? 'Schema catalog unavailable.'}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D6CEBE] pb-6 space-y-2">
        <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-[#1C1917]">
          PostgreSQL &amp; Prisma Schema Registry
        </h1>
        <p className="text-sm text-[#57534E] max-w-3xl">
          Mirrors prisma/schema.prisma and Row-Level Security policies in prisma/migrations/0001_init/migration.sql (BRD v2.0 Section 6.5).
        </p>
      </div>

      {/* Summary metrics strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 border-b border-[#D6CEBE] pb-8">
        <div>
          <p className="text-xs text-[#57534E]">Total Entities</p>
          <p className="text-3xl font-mono tabular-nums font-semibold text-[#1C1917] mt-1">
            {catalog.summary.totalEntities}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#57534E]">Tenant-Scoped (RLS Protected)</p>
          <p className="text-3xl font-mono tabular-nums font-semibold text-[#1E3A5F] mt-1">
            {catalog.summary.tenantScopedEntities}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#57534E]">Network / Global Scope</p>
          <p className="text-3xl font-mono tabular-nums font-semibold text-[#1C1917] mt-1">
            {catalog.summary.networkEntities}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedDomain('ALL')}
            className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border cursor-pointer ${
              selectedDomain === 'ALL'
                ? 'border-[#1C1917] bg-[#1C1917] text-white'
                : 'border-[#D6CEBE] bg-white text-[#44403C]'
            }`}
          >
            All ({catalog.summary.totalEntities})
          </button>
          {catalog.summary.byDomain.map((d) => (
            <button
              key={d.domain}
              type="button"
              onClick={() => setSelectedDomain(d.domain)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border cursor-pointer ${
                selectedDomain === d.domain
                  ? 'border-[#1C1917] bg-[#1C1917] text-white'
                  : 'border-[#D6CEBE] bg-white text-[#44403C]'
              }`}
            >
              {d.domain} ({d.count})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 border border-[#D6CEBE] bg-white px-3 py-2 w-full lg:w-72">
          <Search className="w-4 h-4 text-[#57534E] shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter entities or tables..."
            className="w-full text-sm bg-transparent outline-none text-[#1C1917]"
          />
        </div>
      </div>

      {/* High-density table */}
      <div className="overflow-x-auto border border-[#D6CEBE] bg-white">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#D6CEBE] bg-[#F7F4EE] text-xs text-[#57534E]">
              <th className="py-3 px-4 font-medium">Entity</th>
              <th className="py-3 px-4 font-medium">Table</th>
              <th className="py-3 px-4 font-medium">Domain</th>
              <th className="py-3 px-4 font-medium">Scope</th>
              <th className="py-3 px-4 font-medium">Classification</th>
              <th className="py-3 px-4 font-medium text-right">Retention</th>
              <th className="py-3 px-4 font-medium">Deletion</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E0D8]">
            {filtered.map((entity) => (
              <tr key={entity.name} className="hover:bg-[#FBF9F5]">
                <td className="py-3 px-4">
                  <p className="font-medium text-[#1C1917]">{entity.name}</p>
                  <p className="text-xs text-[#57534E] mt-0.5">{entity.note}</p>
                </td>
                <td className="py-3 px-4 font-mono text-xs text-[#44403C] whitespace-nowrap">
                  {entity.tableName}
                </td>
                <td className="py-3 px-4 text-xs text-[#44403C] whitespace-nowrap">{entity.domain}</td>
                <td className="py-3 px-4 text-xs whitespace-nowrap text-[#1E3A5F] font-medium">
                  {entity.tenantScoped ? 'tenant_id' : 'Network'}
                </td>
                <td className="py-3 px-4 text-xs text-[#44403C] whitespace-nowrap">
                  {entity.classification}
                </td>
                <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-[#44403C] whitespace-nowrap">
                  {entity.retentionDays}d
                </td>
                <td className="py-3 px-4 text-xs text-[#44403C] whitespace-nowrap">
                  {entity.deletionBehavior}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
