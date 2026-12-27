import { useCallback, useEffect, useState } from 'react';
import { Power, PlusCircle, CheckSquare } from 'lucide-react';
import type { TenantRecord } from '../modules/tenant/types';
import type { SetupWizardStep } from '../modules/tenant/wizard';
import type { KillSwitchRecord } from '../modules/ai/policy-engine';
import type { ComplianceTaskRecord, TenantUsageSnapshot } from '../modules/db/seed';
import type { ProvisioningJobRecord } from '../modules/db/repository';

interface OverviewPayload {
  wizardSteps: SetupWizardStep[];
  tenants: TenantRecord[];
  usageSnapshots: TenantUsageSnapshot[];
  killSwitches: KillSwitchRecord[];
  provisioningJobs: ProvisioningJobRecord[];
  complianceByTenant: { tenantId: string; tasks: ComplianceTaskRecord[] }[];
}

interface ControlCenterViewProps {
  sessionToken: string | null;
  onRefreshBootstrap: () => void;
  onGoToAccess: () => void;
  onSelectTenant: (slug: string) => void;
}

export function ControlCenterView({
  sessionToken,
  onRefreshBootstrap,
  onGoToAccess,
  onSelectTenant,
}: ControlCenterViewProps) {
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Setup Wizard state (Create new publication)
  const [name, setName] = useState('Pacific Trade Dispatch');
  const [slug, setSlug] = useState('pacific-trade');
  const [kind, setKind] = useState<'OWNED_MEDIA' | 'SAAS_CUSTOMER'>('SAAS_CUSTOMER');
  const [category, setCategory] = useState('Trade & Logistics');
  const [hostname, setHostname] = useState('pacific-trade.worldnews.local');
  const [direction, setDirection] = useState<'LTR' | 'RTL'>('LTR');
  const [mission, setMission] = useState(
    'Independent maritime, customs, and supply-chain reporting with verified filing provenance.',
  );

  // Selected tenant for DNS TXT verify / provisioning / compliance
  const [selectedTenantId, setSelectedTenantId] = useState<string>('ten_arabia_desk');
  const [dnsTokenInput, setDnsTokenInput] = useState<string>('');
  const [killReason, setKillReason] = useState<string>('Manual editorial pause requested by desk');
  const [evidenceByTask, setEvidenceByTask] = useState<Record<string, string>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/control-center/overview');
      if (!res.ok) throw new Error('Unable to load control center overview.');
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

  const requireTokenHeader = (): Record<string, string> | null => {
    if (!sessionToken) {
      setNotice({
        kind: 'error',
        text: 'Sign in with a Network Owner account in the Access tab before executing Control Center mutations.',
      });
      return null;
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionToken}`,
    };
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    const headers = requireTokenHeader();
    if (!headers) return;
    headers['Idempotency-Key'] = `create-${slug}`;

    const res = await fetch('/api/v1/tenants', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name,
        slug,
        kind,
        primaryCategory: category,
        editorialMission: mission,
        hostname,
        language: direction === 'RTL' ? 'ar' : 'en',
        locale: direction === 'RTL' ? 'ar-AE' : 'en-US',
        script: direction === 'RTL' ? 'Arab' : 'Latn',
        direction,
        country: direction === 'RTL' ? 'AE' : 'SG',
        timezone: direction === 'RTL' ? 'Asia/Dubai' : 'Asia/Singapore',
        currency: direction === 'RTL' ? 'AED' : 'SGD',
        planCode: kind === 'OWNED_MEDIA' ? 'NETWORK_PILOT' : 'SAAS_GROWTH',
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.error?.message ?? 'Failed to create publication.' });
      return;
    }
    setSelectedTenantId(body.tenant.id);
    setDnsTokenInput(body.tenant.domains[0]?.verificationToken ?? '');
    setNotice({
      kind: 'ok',
      text: body.idempotentReplay
        ? `Idempotent replay returned existing draft "${body.tenant.slug}".`
        : `Created DRAFT publication "${body.tenant.slug}". Next: verify its DNS TXT token below.`,
    });
    await loadOverview();
    onRefreshBootstrap();
  };

  const handleVerifyDns = async (tenantId: string) => {
    const headers = requireTokenHeader();
    if (!headers) return;
    const res = await fetch(`/api/v1/tenants/${tenantId}/domains/verify`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ verificationToken: dnsTokenInput }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.reason ?? body?.error?.message ?? 'DNS verification failed.' });
      return;
    }
    setNotice({ kind: 'ok', text: body.reason });
    await loadOverview();
    onRefreshBootstrap();
  };

  const handleProvision = async (tenantId: string, targetStatus: 'STAGING' | 'ACTIVE') => {
    const headers = requireTokenHeader();
    if (!headers) return;
    headers['Idempotency-Key'] = `prov-${tenantId}-${targetStatus.toLowerCase()}`;
    const res = await fetch(`/api/v1/tenants/${tenantId}/provision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetStatus }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.error?.message ?? 'Provisioning failed.' });
      return;
    }
    setNotice({
      kind: 'ok',
      text: body.idempotentReplay
        ? `Idempotent replay: job ${body.job.id} already completed (${body.tenant.status}).`
        : `Provisioned tenant "${body.tenant.slug}" to ${body.tenant.status} (job ${body.job.id}).`,
    });
    await loadOverview();
    onRefreshBootstrap();
  };

  const handleToggleSuspend = async (tenant: TenantRecord) => {
    const headers = requireTokenHeader();
    if (!headers) return;
    const suspended = tenant.status !== 'SUSPENDED';
    const res = await fetch(`/api/v1/tenants/${tenant.id}/suspend`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        suspended,
        reason: suspended ? 'Network operator governance hold' : 'Governance review cleared',
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.error?.message ?? 'Lifecycle change rejected.' });
      return;
    }
    setNotice({
      kind: 'ok',
      text: `Publication "${tenant.slug}" moved to ${body.tenant.status}.`,
    });
    await loadOverview();
    onRefreshBootstrap();
  };

  const handleToggleKillSwitch = async (ks: KillSwitchRecord) => {
    const headers = requireTokenHeader();
    if (!headers) return;
    const res = await fetch('/api/v1/ai/kill-switch', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        scope: ks.scope,
        tenantId: ks.tenantId,
        agentId: ks.agentId,
        engaged: !ks.engaged,
        reason: killReason.trim() || 'Operator toggle',
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.error?.message ?? 'Kill-switch toggle denied.' });
      return;
    }
    setNotice({
      kind: 'ok',
      text: `${ks.scope} kill switch ${body.killSwitch.engaged ? 'ENGAGED (paused)' : 'RELEASED'}. Logged to audit chain.`,
    });
    await loadOverview();
    onRefreshBootstrap();
  };

  const handleCompleteCompliance = async (tenantId: string, taskId: string) => {
    const headers = requireTokenHeader();
    if (!headers) return;
    const note = evidenceByTask[taskId] ?? '';
    const res = await fetch(`/api/v1/tenants/${tenantId}/compliance/${taskId}/complete`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ evidenceNote: note }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.error?.message ?? 'Provide evidence note (8+ chars).' });
      return;
    }
    setNotice({
      kind: 'ok',
      text: `Task "${taskId}" saved as OPERATOR_MARKED_COMPLETE with evidence note.`,
    });
    await loadOverview();
    onRefreshBootstrap();
  };

  if (loading || !overview) {
    return <div className="py-10 text-sm text-[#57534E]">Loading Network Control Center...</div>;
  }

  const selectedTenant =
    overview.tenants.find((t) => t.id === selectedTenantId) ?? overview.tenants[0];
  const selectedTasks =
    overview.complianceByTenant.find((c) => c.tenantId === selectedTenant?.id)?.tasks ?? [];

  return (
    <div className="space-y-12">
      {!sessionToken && (
        <div className="border border-[#D6CEBE] bg-[#F7F4EE] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#44403C]">
          <span>
            Viewing Network Control Center in read-only mode. Claim/sign in with{' '}
            <span className="font-mono">owner@worldnews.local</span> to run provisioning, DNS checks, or kill switches.
          </span>
          <button
            type="button"
            onClick={onGoToAccess}
            className="px-3 py-1.5 bg-[#1E3A5F] text-white font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Access Tab
          </button>
        </div>
      )}

      {notice && (
        <div
          className={`border p-4 text-xs ${
            notice.kind === 'ok'
              ? 'border-[#14532D]/40 bg-white text-[#14532D]'
              : 'border-[#9A3412]/40 bg-white text-[#9A3412]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 1. Tenant Directory */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Publication Directory ({overview.tenants.length})
        </h2>
        <div className="overflow-x-auto border border-[#D6CEBE] bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#D6CEBE] bg-[#F7F4EE] text-xs text-[#57534E]">
                <th className="py-3 px-4 font-medium">Publication</th>
                <th className="py-3 px-4 font-medium">Model</th>
                <th className="py-3 px-4 font-medium">Domain / DNS</th>
                <th className="py-3 px-4 font-medium">Lifecycle</th>
                <th className="py-3 px-4 font-medium text-right">Wizard</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D8]">
              {overview.tenants.map((t) => {
                const dom = t.domains[0];
                return (
                  <tr
                    key={t.id}
                    className={t.id === selectedTenant?.id ? 'bg-[#FBF9F5]' : ''}
                  >
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTenantId(t.id);
                          setDnsTokenInput(dom?.verificationToken ?? '');
                        }}
                        className="text-left cursor-pointer"
                      >
                        <p className="font-medium text-[#1C1917] underline-offset-2 hover:underline">
                          {t.name}
                        </p>
                        <p className="text-xs text-[#57534E]">
                          {t.slug} · {t.localeProfile.locale} ({t.localeProfile.direction})
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#44403C] whitespace-nowrap">{t.kind}</td>
                    <td className="py-3 px-4 text-xs text-[#44403C]">
                      <p className="font-mono">{dom?.hostname}</p>
                      <p className={dom?.status === 'VERIFIED' ? 'text-[#14532D]' : 'text-[#9A3412]'}>
                        {dom?.status}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#1E3A5F] whitespace-nowrap">
                      {t.status}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-right">
                      {t.wizardStepCompleted}/10
                    </td>
                    <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectTenant(t.slug)}
                        className="text-xs font-medium underline text-[#1E3A5F] hover:text-[#172B47] cursor-pointer"
                      >
                        Open Portal
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleSuspend(t)}
                        className="text-xs underline text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                      >
                        {t.status === 'SUSPENDED' ? 'Reactivate' : 'Suspend'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. 10-Step Idempotent Publication Setup Wizard */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 border border-[#D6CEBE] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              Create New Publication (Steps 1–5)
            </h2>
            <PlusCircle className="w-4 h-4 text-[#57534E]" />
          </div>
          <form onSubmit={handleCreateTenant} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="block text-[#57534E]">
              Publication Name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              />
            </label>
            <label className="block text-[#57534E]">
              Tenant Slug
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                required
                pattern="[a-z0-9\-]+"
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm font-mono text-[#1C1917]"
              />
            </label>
            <label className="block text-[#57534E]">
              Primary Hostname
              <input
                value={hostname}
                onChange={(e) => setHostname(e.target.value)}
                required
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm font-mono text-[#1C1917]"
              />
            </label>
            <label className="block text-[#57534E]">
              Primary Category
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              />
            </label>
            <label className="block text-[#57534E]">
              Commercial Model (D2.0-1)
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as 'OWNED_MEDIA' | 'SAAS_CUSTOMER')}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              >
                <option value="OWNED_MEDIA">Owned Media</option>
                <option value="SAAS_CUSTOMER">SaaS Customer</option>
              </select>
            </label>
            <label className="block text-[#57534E]">
              Script Direction (D2.0-4)
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'LTR' | 'RTL')}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              >
                <option value="LTR">LTR (English / Latin)</option>
                <option value="RTL">RTL (Arabic / Amiri)</option>
              </select>
            </label>
            <label className="block text-[#57534E] sm:col-span-2">
              Editorial Mission
              <textarea
                rows={2}
                value={mission}
                onChange={(e) => setMission(e.target.value)}
                required
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              />
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white cursor-pointer"
              >
                Create Draft Tenant &amp; Generate DNS Token
              </button>
            </div>
          </form>

          <div className="border-t border-[#E5E0D8] pt-5 space-y-2">
            <p className="text-xs font-medium text-[#1C1917]">Canonical 10-Step Provisioning Checklist</p>
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#44403C]">
              {overview.wizardSteps.map((s) => (
                <li
                  key={s.code}
                  className={`border px-3 py-2 ${
                    selectedTenant && s.step <= selectedTenant.wizardStepCompleted
                      ? 'border-[#14532D]/40 bg-[#FBF9F5]'
                      : 'border-[#E5E0D8]'
                  }`}
                >
                  <span className="font-mono text-[#57534E]">{String(s.step).padStart(2, '0')}.</span>{' '}
                  <span className="font-medium text-[#1C1917]">{s.title}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Selected Tenant DNS Verify + Provision + Compliance */}
        {selectedTenant && (
          <div className="lg:col-span-5 space-y-6">
            <div className="border border-[#D6CEBE] bg-white p-6 space-y-4">
              <h3 className="font-editorial text-xl font-semibold text-[#1C1917]">
                Verify DNS &amp; Provision: {selectedTenant.slug}
              </h3>
              <p className="text-xs text-[#57534E]">
                Expected TXT token for <span className="font-mono">{selectedTenant.domains[0]?.hostname}</span>:{' '}
                <span className="font-mono text-[#1C1917]">
                  {selectedTenant.domains[0]?.verificationToken}
                </span>
              </p>
              <div className="flex gap-2">
                <input
                  value={dnsTokenInput}
                  onChange={(e) => setDnsTokenInput(e.target.value)}
                  placeholder="Paste DNS TXT token"
                  className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-xs font-mono text-[#1C1917]"
                />
                <button
                  type="button"
                  onClick={() => handleVerifyDns(selectedTenant.id)}
                  className="px-3 py-2 text-xs font-medium bg-[#1C1917] text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Verify TXT
                </button>
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5E0D8]">
                <button
                  type="button"
                  onClick={() => handleProvision(selectedTenant.id, 'STAGING')}
                  className="px-3 py-1.5 text-xs font-medium border border-[#1C1917] cursor-pointer"
                >
                  Provision Staging
                </button>
                <button
                  type="button"
                  onClick={() => handleProvision(selectedTenant.id, 'ACTIVE')}
                  className="px-3 py-1.5 text-xs font-medium bg-[#1E3A5F] text-white cursor-pointer"
                >
                  Activate Publication
                </button>
              </div>
            </div>

            {/* Global / Tenant Kill-Switch Console */}
            <div className="border border-[#D6CEBE] bg-white p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-2">
                <h3 className="font-editorial text-xl font-semibold text-[#1C1917]">
                  Kill-Switch Console
                </h3>
                <Power className="w-4 h-4 text-[#57534E]" />
              </div>
              <input
                value={killReason}
                onChange={(e) => setKillReason(e.target.value)}
                className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-xs text-[#1C1917]"
                placeholder="Reason logged to audit ledger"
              />
              <div className="divide-y divide-[#E5E0D8]">
                {overview.killSwitches.map((ks) => (
                  <div key={ks.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="text-xs">
                      <p className="font-medium text-[#1C1917]">
                        {ks.scope} {ks.tenantId ? `(${ks.tenantId})` : ''}
                      </p>
                      <p className={ks.engaged ? 'text-[#9A3412]' : 'text-[#14532D]'}>
                        {ks.engaged ? 'ENGAGED — AI PAUSED' : 'Disengaged'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleKillSwitch(ks)}
                      className={`px-3 py-1 text-xs font-medium cursor-pointer ${
                        ks.engaged
                          ? 'bg-[#14532D] text-white'
                          : 'border border-[#9A3412] text-[#9A3412]'
                      }`}
                    >
                      {ks.engaged ? 'Release' : 'Engage Pause'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. Compliance Operator-Marked Complete Register */}
      {selectedTenant && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-[#57534E]" />
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              Compliance Checklist — {selectedTenant.slug}
            </h2>
          </div>
          <p className="text-xs text-[#57534E]">
            Items are strictly recorded as &ldquo;operator-marked complete&rdquo; with supporting evidence notes — never presented as automated legal approval.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {selectedTasks.map((task) => (
              <div key={task.id} className="border border-[#D6CEBE] bg-white p-5 space-y-2.5">
                <p className="text-xs text-[#57534E]">
                  {task.category} · {task.status.replaceAll('_', ' ')}
                </p>
                <p className="text-sm font-medium text-[#1C1917]">{task.title}</p>
                <p className="text-xs text-[#44403C]">{task.evidenceNote}</p>
                {task.status !== 'OPERATOR_MARKED_COMPLETE' && (
                  <div className="flex gap-2 pt-2">
                    <input
                      value={evidenceByTask[task.id] ?? ''}
                      onChange={(e) =>
                        setEvidenceByTask((prev) => ({ ...prev, [task.id]: e.target.value }))
                      }
                      placeholder="Enter evidence reference note..."
                      className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-1.5 text-xs text-[#1C1917]"
                    />
                    <button
                      type="button"
                      onClick={() => handleCompleteCompliance(selectedTenant.id, task.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#1C1917] text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Mark Complete
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Provisioning Jobs History */}
      {overview.provisioningJobs.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
            Idempotent Provisioning Jobs
          </h2>
          <div className="border border-[#D6CEBE] bg-white divide-y divide-[#E5E0D8] text-xs">
            {overview.provisioningJobs.map((job) => (
              <div key={job.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[#1C1917]">
                    {job.id} · key={job.idempotencyKey}
                  </p>
                  <p className="text-[#57534E]">{job.log.join(' · ')}</p>
                </div>
                <span className="font-medium text-[#14532D] whitespace-nowrap">
                  {job.status} ({job.targetStatus})
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
