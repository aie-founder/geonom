import { useCallback, useEffect, useState } from 'react';
import { CheckSquare, ShieldCheck, Globe, Power } from 'lucide-react';
import type { BootstrapPayload } from '../types/api';
import type { PublicUserSummary } from '../modules/auth/session';
import type { ComplianceTaskRecord } from '../modules/db/seed';
import type { KillSwitchRecord } from '../modules/ai/policy-engine';
import { AccessView } from './AccessView';

interface SettingsViewProps {
  data: BootstrapPayload;
  sessionToken: string | null;
  currentUser: PublicUserSummary | null;
  onAuthChange: (token: string | null, user: PublicUserSummary | null) => void;
  onRefreshBootstrap: () => void;
}

export function SettingsView({
  data,
  sessionToken,
  currentUser,
  onAuthChange,
  onRefreshBootstrap,
}: SettingsViewProps) {
  const { activeTenant, roles, usage } = data;
  const [tab, setTab] = useState<'account' | 'domains' | 'compliance' | 'roles'>('account');
  const [dnsTokenInput, setDnsTokenInput] = useState(
    activeTenant.domains[0]?.verificationToken ?? '',
  );
  const [evidenceByTask, setEvidenceByTask] = useState<Record<string, string>>({});
  const [tasks, setTasks] = useState<ComplianceTaskRecord[]>(data.complianceTasks);
  const [killSwitches, setKillSwitches] = useState<KillSwitchRecord[]>(data.killSwitches);
  const [killReason, setKillReason] = useState('Operator safety pause');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDnsTokenInput(activeTenant.domains[0]?.verificationToken ?? '');
    setTasks(data.complianceTasks);
    setKillSwitches(data.killSwitches);
  }, [activeTenant, data.complianceTasks, data.killSwitches]);

  const authHeaders = useCallback((): Record<string, string> | null => {
    if (!sessionToken) {
      setNotice({
        kind: 'error',
        text: 'Sign in under Account & Access first to perform administrative changes.',
      });
      return null;
    }
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` };
  }, [sessionToken]);

  const handleVerifyDns = async () => {
    const headers = authHeaders();
    if (!headers) return;
    const res = await fetch(`/api/v1/tenants/${activeTenant.id}/domains/verify`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ verificationToken: dnsTokenInput }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.reason ?? body?.error?.message ?? 'DNS check failed.' });
      return;
    }
    setNotice({ kind: 'ok', text: body.reason });
    onRefreshBootstrap();
  };

  const handleProvision = async (targetStatus: 'STAGING' | 'ACTIVE') => {
    const headers = authHeaders();
    if (!headers) return;
    headers['Idempotency-Key'] = `prov-${activeTenant.id}-${targetStatus.toLowerCase()}`;
    const res = await fetch(`/api/v1/tenants/${activeTenant.id}/provision`, {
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
      text: `Portal "${activeTenant.name}" transitioned to ${body.tenant.status}.`,
    });
    onRefreshBootstrap();
  };

  const handleCompleteCompliance = async (taskId: string) => {
    const headers = authHeaders();
    if (!headers) return;
    const res = await fetch(
      `/api/v1/tenants/${activeTenant.id}/compliance/${taskId}/complete`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ evidenceNote: evidenceByTask[taskId] ?? '' }),
      },
    );
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.error?.message ?? 'Enter an evidence note (8+ chars).' });
      return;
    }
    setNotice({ kind: 'ok', text: 'Marked operator-complete with supporting evidence note.' });
    onRefreshBootstrap();
  };

  const handleToggleKillSwitch = async (ks: KillSwitchRecord) => {
    const headers = authHeaders();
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
      text: `${ks.scope} AI kill switch ${body.killSwitch.engaged ? 'ENGAGED' : 'RELEASED'}.`,
    });
    onRefreshBootstrap();
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D6CEBE] pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#57534E]">
            Active Outlet: {activeTenant.name} · Plan: {activeTenant.planCode}
          </p>
          <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-[#1C1917]">
            Team, Domains &amp; Settings
          </h1>
          <p className="text-sm text-[#57534E] max-w-2xl">
            Manage individual newsroom accounts, custom domain verification, compliance records, safety pause switches, and role permissions.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 border border-[#D6CEBE] bg-white w-fit">
          {(
            [
              ['account', 'Account & Access'],
              ['domains', 'Domains & Launch'],
              ['compliance', 'Compliance & Safety'],
              ['roles', 'Roles & Usage'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === key ? 'bg-[#1C1917] text-white' : 'text-[#44403C]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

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

      {tab === 'account' && (
        <AccessView
          activeTenantId={activeTenant.id}
          sessionToken={sessionToken}
          currentUser={currentUser}
          onAuthChange={onAuthChange}
        />
      )}

      {tab === 'domains' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-[#D6CEBE] bg-white p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E5E0D8] pb-3">
              <Globe className="w-4 h-4 text-[#1E3A5F]" />
              <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
                Domain Verification — {activeTenant.domains[0]?.hostname}
              </h2>
            </div>
            <p className="text-xs text-[#57534E]">
              Current DNS Status:{' '}
              <strong className={activeTenant.domains[0]?.status === 'VERIFIED' ? 'text-[#14532D]' : 'text-[#9A3412]'}>
                {activeTenant.domains[0]?.status}
              </strong>{' '}
              · Outlet Status: <strong>{activeTenant.status}</strong>
            </p>
            <p className="text-xs text-[#57534E]">
              Expected TXT record token:{' '}
              <span className="font-mono text-[#1C1917] select-all">
                {activeTenant.domains[0]?.verificationToken}
              </span>
            </p>
            <div className="flex gap-2">
              <input
                value={dnsTokenInput}
                onChange={(e) => setDnsTokenInput(e.target.value)}
                className="flex-1 border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-xs font-mono text-[#1C1917]"
                placeholder="Paste DNS TXT token"
              />
              <button
                type="button"
                onClick={handleVerifyDns}
                className="px-4 py-2 text-xs font-medium bg-[#1C1917] text-white cursor-pointer whitespace-nowrap"
              >
                Verify TXT
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-3 border-t border-[#E5E0D8]">
              <button
                type="button"
                onClick={() => handleProvision('STAGING')}
                className="px-4 py-2 text-xs font-medium border border-[#1C1917] text-[#1C1917] cursor-pointer"
              >
                Move to Staging
              </button>
              <button
                type="button"
                onClick={() => handleProvision('ACTIVE')}
                className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white cursor-pointer"
              >
                Activate Live Outlet
              </button>
            </div>
          </div>

          <div className="border border-[#D6CEBE] bg-white p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E5E0D8] pb-3">
              <Power className="w-4 h-4 text-[#9A3412]" />
              <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
                Emergency AI Pause Controls
              </h2>
            </div>
            <input
              value={killReason}
              onChange={(e) => setKillReason(e.target.value)}
              placeholder="Audit reason for pausing or resuming"
              className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-xs text-[#1C1917]"
            />
            <div className="divide-y divide-[#E5E0D8]">
              {killSwitches.map((ks) => (
                <div key={ks.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-medium text-[#1C1917]">
                      {ks.scope} Switch {ks.tenantId ? `(${activeTenant.slug})` : '(All Outlets)'}
                    </p>
                    <p className={ks.engaged ? 'text-[#9A3412]' : 'text-[#14532D]'}>
                      {ks.engaged ? 'PAUSED' : 'Ready'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleKillSwitch(ks)}
                    className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      ks.engaged ? 'bg-[#14532D] text-white' : 'border border-[#9A3412] text-[#9A3412]'
                    }`}
                  >
                    {ks.engaged ? 'Resume' : 'Pause AI'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {tab === 'compliance' && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-[#57534E]" />
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              Editorial &amp; Legal Compliance Checklist
            </h2>
          </div>
          <p className="text-xs text-[#57534E]">
            Every item is recorded strictly as &ldquo;operator-marked complete&rdquo; with an evidence note — never as automated legal approval.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tasks.map((task) => (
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
                      placeholder="Evidence reference note..."
                      className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-1.5 text-xs text-[#1C1917]"
                    />
                    <button
                      type="button"
                      onClick={() => handleCompleteCompliance(task.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#1C1917] text-white cursor-pointer whitespace-nowrap"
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

      {tab === 'roles' && (
        <div className="space-y-8">
          {usage && (
            <section className="space-y-3">
              <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
                Outlet Usage ({usage.period})
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border border-[#D6CEBE] bg-white p-5">
                <div>
                  <p className="text-xs text-[#57534E]">Team Members</p>
                  <p className="text-xl font-mono font-semibold mt-1">{usage.activeUsers} / {usage.maxUsers}</p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E]">Published Stories</p>
                  <p className="text-xl font-mono font-semibold mt-1">{usage.articlesPublished} / {usage.maxArticlesPerMonth}</p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E]">AI Tokens</p>
                  <p className="text-xl font-mono font-semibold mt-1">{usage.aiTokensUsed.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E]">Media Storage</p>
                  <p className="text-xl font-mono font-semibold mt-1">{usage.storageGbUsed} / {usage.maxStorageGb} GB</p>
                </div>
              </div>
            </section>
          )}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1E3A5F]" />
              <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
                Permission Roles ({roles.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {roles.map((r) => (
                <div key={r.code} className="border border-[#D6CEBE] bg-white p-4 space-y-1.5">
                  <p className="text-[11px] uppercase tracking-wide text-[#57534E]">{r.scope}</p>
                  <p className="text-sm font-semibold text-[#1C1917]">{r.name}</p>
                  <p className="text-xs text-[#44403C]">{r.description}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
