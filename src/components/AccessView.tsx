import { useCallback, useEffect, useState } from 'react';
import { Lock, ShieldCheck, Globe, KeyRound } from 'lucide-react';
import type { PublicUserSummary } from '../modules/auth/session';
import type { EnvVariableStatus } from '../modules/config/env-status';
import type { AuditEventRecord } from '../modules/audit/logger';

interface AccessViewProps {
  activeTenantId: string;
  sessionToken: string | null;
  currentUser: PublicUserSummary | null;
  onAuthChange: (token: string | null, user: PublicUserSummary | null) => void;
}

interface HostCheckResult {
  status: number;
  resolved: boolean;
  reason?: string;
  slug?: string;
  direction?: string;
}

export function AccessView({
  activeTenantId,
  sessionToken,
  currentUser,
  onAuthChange,
}: AccessViewProps) {
  const [profiles, setProfiles] = useState<PublicUserSummary[]>([]);
  const [authMode, setAuthMode] = useState<string>('local-individual-scrypt');
  const [selectedEmail, setSelectedEmail] = useState<string>('owner@worldnews.local');
  const [password, setPassword] = useState<string>('');
  const [authActionMessage, setAuthActionMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Host resolver test state
  const [hostInput, setHostInput] = useState<string>('business.worldnews.local');
  const [hostResult, setHostResult] = useState<HostCheckResult | null>(null);

  // RBAC & Audit probe state
  const [probeOutput, setProbeOutput] = useState<{ label: string; status: number; body: string } | null>(null);
  const [auditVerification, setAuditVerification] = useState<{
    valid: boolean;
    totalEvents: number;
    reason: string;
  } | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);

  // Read-only env readiness report
  const [envItems, setEnvItems] = useState<EnvVariableStatus[]>([]);

  const loadProfilesAndEnv = useCallback(async () => {
    const [profRes, envRes] = await Promise.all([
      fetch('/api/v1/auth/profiles'),
      fetch('/api/v1/config/env-status'),
    ]);
    if (profRes.ok) {
      const p = (await profRes.json()) as { mode: string; items: PublicUserSummary[] };
      setAuthMode(p.mode);
      setProfiles(p.items);
    }
    if (envRes.ok) {
      const e = (await envRes.json()) as { items: EnvVariableStatus[] };
      setEnvItems(e.items);
    }
  }, []);

  useEffect(() => {
    loadProfilesAndEnv().catch(() => {});
  }, [loadProfilesAndEnv]);

  const selectedProfile = profiles.find((p) => p.email === selectedEmail);

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthActionMessage(null);
    setAuthBusy(true);
    const endpoint = selectedProfile && !selectedProfile.claimed ? '/api/v1/auth/claim' : '/api/v1/auth/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: selectedEmail, password }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setAuthError(payload?.error?.message ?? 'Authentication failed.');
        return;
      }
      setPassword('');
      onAuthChange(payload.token, payload.user);
      setAuthActionMessage(
        endpoint.endsWith('/claim')
          ? `Account ${payload.user.email} claimed and signed in (session token held in memory only).`
          : `Signed in as ${payload.user.email}.`,
      );
      await loadProfilesAndEnv();
    } catch {
      setAuthError('Unable to reach authentication endpoint.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (sessionToken) {
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
      }).catch(() => {});
    }
    onAuthChange(null, null);
    setAuditVerification(null);
    setAuditEvents([]);
    setProbeOutput(null);
    setAuthActionMessage('Session revoked and cleared from memory.');
  };

  const handleResolveHost = async (hostToTest: string) => {
    setHostInput(hostToTest);
    const res = await fetch(`/api/v1/tenant/resolve?host=${encodeURIComponent(hostToTest)}`);
    const body = await res.json();
    setHostResult({
      status: res.status,
      resolved: Boolean(body.resolved),
      reason: body.reason,
      slug: body.slug,
      direction: body.direction,
    });
  };

  const runProtectedProbe = async (label: string, url: string) => {
    const headers: Record<string, string> = {};
    if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
    const res = await fetch(url, { headers });
    const body = await res.json();
    setProbeOutput({
      label,
      status: res.status,
      body: JSON.stringify(body, null, 2).slice(0, 600),
    });
  };

  const handleVerifyAuditChain = async () => {
    if (!sessionToken) {
      setProbeOutput({
        label: 'Verify Audit Chain',
        status: 401,
        body: 'Sign in with a Network Auditor/Owner account first.',
      });
      return;
    }
    const res = await fetch('/api/v1/audit-events/verify', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    const body = await res.json();
    if (!res.ok) {
      setProbeOutput({
        label: 'Verify Audit Chain',
        status: res.status,
        body: body?.error?.message ?? 'Forbidden',
      });
      return;
    }
    setAuditVerification(body.verification);
    setAuditEvents(body.recentEvents ?? []);
  };

  return (
    <div className="space-y-12">
      <div className="border-b border-[#D6CEBE] pb-6 space-y-2">
        <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-[#1C1917]">
          Access Control, Host Resolver &amp; Audit Ledger
        </h1>
        <p className="text-sm text-[#57534E] max-w-3xl">
          Milestone M2 enforces individual accounts (no shared admin password), opaque hashed Bearer sessions held only in memory, verified host resolution, and SHA-256 hash-chained audit logging.
        </p>
      </div>

      {/* Section 1: Individual Sign-In / First-Run Account Claim */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 border border-[#D6CEBE] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              Individual Account Access
            </h2>
            <Lock className="w-4 h-4 text-[#57534E]" />
          </div>
          <p className="text-xs text-[#57534E]">
            Auth Mode: <span className="font-mono text-[#1C1917]">{authMode}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            No hardcoded passwords — unclaimed profiles set their own password on first run (scrypt + random salt).
          </p>

          {currentUser ? (
            <div className="space-y-4">
              <div className="border border-[#D6CEBE] bg-[#FBF9F5] p-4 space-y-1.5 text-sm">
                <p className="font-medium text-[#1C1917]">{currentUser.displayName}</p>
                <p className="text-xs text-[#57534E]">{currentUser.email}</p>
                <p className="text-xs text-[#44403C]">
                  Network Roles: {currentUser.networkRoles.length ? currentUser.networkRoles.join(', ') : 'None'}
                </p>
                <p className="text-xs text-[#44403C]">
                  Tenant Memberships:{' '}
                  {currentUser.tenantMemberships
                    .map((m) => `${m.tenantId} [${m.roles.join(', ')}]`)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 text-xs font-medium border border-[#1C1917] text-[#1C1917] hover:bg-[#1C1917] hover:text-white transition-colors cursor-pointer"
              >
                Sign Out &amp; Revoke Session
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitAuth} className="space-y-4">
              <label className="block text-xs text-[#57534E]">
                Select Individual Account
                <select
                  value={selectedEmail}
                  onChange={(e) => setSelectedEmail(e.target.value)}
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.email}>
                      {p.displayName} — {p.email} ({p.claimed ? 'Claimed' : 'Unclaimed'})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs text-[#57534E]">
                {selectedProfile && !selectedProfile.claimed
                  ? 'Choose Your Password (min 8 characters — locks claim)'
                  : 'Password'}
                <input
                  type="password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
                  placeholder="Enter at least 8 characters"
                />
              </label>

              {authError && <p className="text-xs text-[#9A3412]">{authError}</p>}
              {authActionMessage && <p className="text-xs text-[#14532D]">{authActionMessage}</p>}

              <button
                type="submit"
                disabled={authBusy}
                className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white hover:bg-[#172B47] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {authBusy
                  ? 'Processing...'
                  : selectedProfile && !selectedProfile.claimed
                    ? 'Claim Account & Sign In'
                    : 'Sign In'}
              </button>
            </form>
          )}
        </div>

        {/* Section 2: Host Resolver Test */}
        <div className="lg:col-span-5 border border-[#D6CEBE] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              Tenant Host Resolver
            </h2>
            <Globe className="w-4 h-4 text-[#57534E]" />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={hostInput}
              onChange={(e) => setHostInput(e.target.value)}
              className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm font-mono text-[#1C1917]"
              aria-label="Host header to test"
            />
            <button
              type="button"
              onClick={() => handleResolveHost(hostInput)}
              className="px-4 py-2 text-xs font-medium bg-[#1C1917] text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Resolve
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => handleResolveHost('business.worldnews.local')}
              className="underline text-[#1E3A5F] cursor-pointer"
            >
              Verified Pilot
            </button>
            <button
              type="button"
              onClick={() => handleResolveHost('ar-business.worldnews.local')}
              className="underline text-[#57534E] cursor-pointer"
            >
              Pending DNS
            </button>
            <button
              type="button"
              onClick={() => handleResolveHost('rogue.example.invalid')}
              className="underline text-[#9A3412] cursor-pointer"
            >
              Unknown Host
            </button>
          </div>
          {hostResult && (
            <div className="border-t border-[#E5E0D8] pt-3 text-xs space-y-1 font-mono text-[#1C1917]">
              <p>HTTP {hostResult.status} · {hostResult.resolved ? 'RESOLVED' : 'REJECTED'}</p>
              <p className="text-[#57534E]">Reason: {hostResult.reason}</p>
              {hostResult.slug && <p className="text-[#14532D]">Tenant: {hostResult.slug} ({hostResult.direction})</p>}
            </div>
          )}
        </div>
      </section>

      {/* Section 3: Server-Side RBAC & Tamper-Evident Audit Verifier */}
      <section className="border border-[#D6CEBE] bg-white p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
          <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            RBAC Probes &amp; Hash-Chained Audit Ledger
          </h2>
          <ShieldCheck className="w-4 h-4 text-[#57534E]" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => runProtectedProbe('GET Pilot Members', `/api/v1/tenants/${activeTenantId}/members`)}
            className="px-3 py-1.5 text-xs font-medium border border-[#D6CEBE] hover:border-[#1C1917] cursor-pointer"
          >
            Test Members ({activeTenantId})
          </button>
          <button
            type="button"
            onClick={() => runProtectedProbe('GET Cross-Tenant Arabia Members', '/api/v1/tenants/ten_arabia_desk/members')}
            className="px-3 py-1.5 text-xs font-medium border border-[#D6CEBE] hover:border-[#1C1917] cursor-pointer"
          >
            Test Cross-Tenant (ten_arabia_desk)
          </button>
          <button
            type="button"
            onClick={() => runProtectedProbe('GET Tenant Audit Events', `/api/v1/tenants/${activeTenantId}/audit-events`)}
            className="px-3 py-1.5 text-xs font-medium border border-[#D6CEBE] hover:border-[#1C1917] cursor-pointer"
          >
            Read Tenant Audit Log
          </button>
          <button
            type="button"
            onClick={handleVerifyAuditChain}
            className="px-3 py-1.5 text-xs font-medium bg-[#1E3A5F] text-white cursor-pointer"
          >
            Verify Audit Chain Integrity
          </button>
        </div>

        {probeOutput && (
          <div className="border border-[#E5E0D8] bg-[#FBF9F5] p-4 space-y-1">
            <p className="text-xs font-medium text-[#1C1917]">
              {probeOutput.label} · HTTP <span className="font-mono">{probeOutput.status}</span>
            </p>
            <pre className="text-[11px] font-mono text-[#44403C] whitespace-pre-wrap overflow-x-auto">
              {probeOutput.body}
            </pre>
          </div>
        )}

        {auditVerification && (
          <div className="space-y-3">
            <p className={`text-xs font-medium ${auditVerification.valid ? 'text-[#14532D]' : 'text-[#9A3412]'}`}>
              Chain Status: {auditVerification.valid ? 'INTACT' : 'TAMPERED'} · {auditVerification.totalEvents} events · {auditVerification.reason}
            </p>
            <div className="overflow-x-auto border border-[#E5E0D8]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F4EE] border-b border-[#E5E0D8] text-[#57534E]">
                    <th className="py-2 px-3 font-medium">Seq</th>
                    <th className="py-2 px-3 font-medium">Action</th>
                    <th className="py-2 px-3 font-medium">Tenant</th>
                    <th className="py-2 px-3 font-medium">Actor</th>
                    <th className="py-2 px-3 font-medium">Hash Prefix</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D8]">
                  {auditEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 px-3 font-mono tabular-nums">{ev.seq}</td>
                      <td className="py-2 px-3 font-medium text-[#1C1917]">{ev.action}</td>
                      <td className="py-2 px-3 font-mono text-[#57534E]">{ev.tenantId ?? 'network'}</td>
                      <td className="py-2 px-3 font-mono text-[#57534E]">{ev.actorUserId ?? 'system'}</td>
                      <td className="py-2 px-3 font-mono text-[#57534E]">{ev.eventHash.slice(0, 12)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Section 4: Read-Only Environment Configuration Readiness */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              Environment Variable Readiness (Read-Only)
            </h2>
            <p className="text-xs text-[#57534E] mt-1">
              For security, secret values are never entered or stored in the browser UI. Populate them anytime via AI Studio Secrets, local .env, or Antigravity Secret Manager.
            </p>
          </div>
          <KeyRound className="w-4 h-4 text-[#57534E] shrink-0" />
        </div>

        <div className="overflow-x-auto border border-[#D6CEBE] bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#D6CEBE] bg-[#F7F4EE] text-xs text-[#57534E]">
                <th className="py-3 px-4 font-medium">Variable</th>
                <th className="py-3 px-4 font-medium">Stage</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Current Safe Fallback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D8]">
              {envItems.map((item) => (
                <tr key={item.key}>
                  <td className="py-3 px-4 font-mono text-xs text-[#1C1917] whitespace-nowrap">
                    {item.key}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#57534E] whitespace-nowrap">{item.stage}</td>
                  <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${item.configured ? 'text-[#14532D]' : 'text-[#57534E]'}`}>
                    {item.configured ? 'Configured' : 'Not Set (Fallback Active)'}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#44403C]">{item.fallbackBehavior}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
