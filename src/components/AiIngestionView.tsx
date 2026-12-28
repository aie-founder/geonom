import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, Sparkles, Radio, CheckCircle2, XCircle } from 'lucide-react';
import type { TenantRecord } from '../modules/tenant/types';
import type { SourceRecord } from '../modules/ingestion/source-policy';
import type { IngestedSourceItem, StoryClusterRecord } from '../modules/ingestion/ingestion-store';
import type { AiAgentRecord, AiPolicyRule, KillSwitchRecord } from '../modules/ai/policy-engine';
import type { AiEscalationRecord, AiRunRecord, AiTaskType } from '../modules/ai/orchestrator';
import type { RiskClassification } from '../modules/editorial/state-machine';
import { AutonomousDeskPanel } from './AutonomousDeskPanel';

interface IngestionOverviewPayload {
  tenantId: string;
  sources: SourceRecord[];
  items: IngestedSourceItem[];
  clusters: StoryClusterRecord[];
}

interface AiOverviewPayload {
  tenantId: string;
  liveGeminiConfigured: boolean;
  agents: AiAgentRecord[];
  policies: AiPolicyRule[];
  killSwitches: KillSwitchRecord[];
  runs: AiRunRecord[];
  escalations: AiEscalationRecord[];
}

interface AiIngestionViewProps {
  activeTenant: TenantRecord;
  sessionToken: string | null;
  onRefreshBootstrap: () => void;
  onGoToAccess: () => void;
}

export function AiIngestionView({
  activeTenant,
  sessionToken,
  onRefreshBootstrap,
  onGoToAccess,
}: AiIngestionViewProps) {
  const [ingestion, setIngestion] = useState<IngestionOverviewPayload | null>(null);
  const [ai, setAi] = useState<AiOverviewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [runningAi, setRunningAi] = useState(false);

  // Register Source form
  const [srcName, setSrcName] = useState('');
  const [srcUrl, setSrcUrl] = useState('https://www.bis.org/press/index.htm');
  const [srcType, setSrcType] = useState<SourceRecord['sourceType']>('OFFICIAL_FILING');
  const [srcLicense, setSrcLicense] = useState('Official public release metadata; attribution required.');

  // Ingest batch form
  const [ingSourceId, setIngSourceId] = useState('');
  const [ingHeadline, setIngHeadline] = useState('');
  const [ingUrl, setIngUrl] = useState('https://www.bis.org/press/sample-update.htm');
  const [ingExcerpt, setIngExcerpt] = useState('');

  // AI Orchestrator form
  const [agentId, setAgentId] = useState('');
  const [taskType, setTaskType] = useState<AiTaskType>('RESEARCH_BRIEF');
  const [riskLevel, setRiskLevel] = useState<RiskClassification>('LOW');
  const [isMarketMoving, setIsMarketMoving] = useState(false);
  const [evidenceCount, setEvidenceCount] = useState(2);
  const [aiTitle, setAiTitle] = useState('Central bank quarterly clearing update');
  const [aiText, setAiText] = useState(
    'Participating clearing hubs published updated quarterly liquidity schedules for consultation. No immediate rate adjustment was announced.',
  );

  const authHeaders = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (sessionToken) h.Authorization = `Bearer ${sessionToken}`;
    return h;
  }, [sessionToken]);

  const loadAll = useCallback(async () => {
    if (!sessionToken) return;
    setError(null);
    try {
      const [ingRes, aiRes] = await Promise.all([
        fetch(`/api/v1/tenants/${activeTenant.id}/ingestion/overview`, { headers: authHeaders() }),
        fetch(`/api/v1/tenants/${activeTenant.id}/ai/overview`, { headers: authHeaders() }),
      ]);
      const ingBody = await ingRes.json();
      const aiBody = await aiRes.json();
      if (!ingRes.ok) throw new Error(ingBody?.error?.message ?? 'Unable to load ingestion overview.');
      if (!aiRes.ok) throw new Error(aiBody?.error?.message ?? 'Unable to load AI overview.');
      setIngestion(ingBody as IngestionOverviewPayload);
      setAi(aiBody as AiOverviewPayload);
      if (ingBody.sources?.length && !ingSourceId) setIngSourceId(ingBody.sources[0].id);
      if (aiBody.agents?.length && !agentId) setAgentId(aiBody.agents[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load M6 operations view.');
    }
  }, [activeTenant.id, agentId, authHeaders, ingSourceId, sessionToken]);

  useEffect(() => {
    setIngSourceId('');
    setAgentId('');
    loadAll();
  }, [activeTenant.id, sessionToken]);

  if (!sessionToken) {
    return (
      <div className="border border-[#D6CEBE] bg-white p-8 space-y-4">
        <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Source Ingestion &amp; Policy-Bounded AI
        </h2>
        <p className="text-sm text-[#44403C] max-w-2xl leading-relaxed">
          Sign in with an individual Reporter, Editor-in-Chief, or Platform Owner account to register allowlisted feeds, ingest &amp; cluster items, run policy-bounded Gemini workflows, inspect kill-switch enforcement, and resolve human escalations.
        </p>
        <button
          type="button"
          onClick={onGoToAccess}
          className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white cursor-pointer"
        >
          Go to Access &amp; Sign In
        </button>
      </div>
    );
  }

  const handleRegisterSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/v1/tenants/${activeTenant.id}/ingestion/sources`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        name: srcName,
        sourceType: srcType,
        baseUrl: srcUrl,
        licenseSummary: srcLicense,
        attributionReq: 'Cite issuing institution and canonical release URL.',
        allowFullTextStore: false,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Source registration rejected.');
      return;
    }
    setSrcName('');
    setFeedback(`Registered allowlisted source "${body.source.name}".`);
    await loadAll();
    onRefreshBootstrap();
  };

  const handleIngestItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/v1/tenants/${activeTenant.id}/ingestion/ingest`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        items: [
          {
            sourceId: ingSourceId || ingestion?.sources[0]?.id || '',
            externalUrl: ingUrl,
            headline: ingHeadline,
            excerpt: ingExcerpt,
          },
        ],
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Ingestion batch failed.');
      return;
    }
    setIngHeadline('');
    setIngExcerpt('');
    setFeedback(
      `Accepted ${body.accepted.length}, deduplicated ${body.deduplicatedCount}, quarantined ${body.quarantinedCount}, rejected ${body.rejected.length}, clusters updated ${body.clustersUpdated}.`,
    );
    await loadAll();
  };

  const handleRunAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setRunningAi(true);
    try {
      const res = await fetch(`/api/v1/tenants/${activeTenant.id}/ai/runs`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          agentId: agentId || ai?.agents[0]?.id || 'agt_research_brief',
          taskType,
          targetLanguage: activeTenant.localeProfile.language,
          riskLevel,
          isMarketMoving,
          evidenceSourceCount: Number(evidenceCount),
          provenanceSourceIds: ingSourceId ? [ingSourceId] : [],
          sourceTitle: aiTitle,
          sourceText: aiText,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (body?.run?.mode === 'blocked') {
          setError(`Blocked (${body.run.policyResult.decision}): ${body.run.policyResult.reason}`);
          await loadAll();
          return;
        }
        throw new Error(body?.error?.message ?? 'AI run failed.');
      }
      setFeedback(
        `AI Run completed (${body.run.mode}) · Decision: ${body.run.policyResult.decision}${
          body.run.escalationId ? ` · Escalated: ${body.run.escalationId}` : ''
        }`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute AI task.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleResolveEscalation = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/v1/tenants/${activeTenant.id}/ai/escalations/${id}/resolve`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          decision,
          note: decision === 'APPROVED'
            ? 'Reviewed by accountable editor against primary source evidence.'
            : 'Rejected during human editorial escalation review.',
        }),
      },
    );
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Unable to resolve escalation.');
      return;
    }
    setFeedback(`Escalation ${id} marked ${decision}.`);
    await loadAll();
  };

  return (
    <div className="space-y-8">
      {/* Autonomous Per-Outlet AI News Desk (M9) */}
      <AutonomousDeskPanel
        activeTenant={activeTenant}
        sessionToken={sessionToken}
        onAfterRun={() => {
          loadAll();
          onRefreshBootstrap();
        }}
      />

      {/* Status Banner */}
      <div className="border border-[#D6CEBE] bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-[#1C1917]">
            Gemini Runtime: {ai?.liveGeminiConfigured ? 'Live @google/genai (gemini-helium)' : 'Deterministic Fallback Mode (GEMINI_API_KEY not set)'}
          </p>
          <p className="text-xs text-[#57534E]">
            GLOBAL &gt; TENANT &gt; AGENT kill switches are checked server-side before every AI execution; untrusted feeds are scanned for prompt injection.
          </p>
        </div>
        <p className="text-xs font-mono text-[#57534E] shrink-0">
          Clusters: {ingestion?.clusters.length ?? 0} · Escalations: {ai?.escalations.filter((e) => e.status === 'PENDING_HUMAN_REVIEW').length ?? 0} pending
        </p>
      </div>

      {error && (
        <div className="border border-[#9A3412]/50 bg-white px-4 py-3 text-xs text-[#9A3412] flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="border border-[#14532D]/40 bg-white px-4 py-3 text-xs text-[#14532D]">
          {feedback}
        </div>
      )}

      {/* Policy-Bounded AI Studio + Escalation Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form onSubmit={handleRunAi} className="lg:col-span-6 border border-[#D6CEBE] bg-white p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E5E0D8] pb-3">
            <Sparkles className="w-4 h-4 text-[#1E3A5F]" />
            <h3 className="font-editorial text-xl font-semibold text-[#1C1917]">
              Policy-Bounded Gemini Orchestrator
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs text-[#57534E]">
              AI Agent
              <select
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2 py-2 text-xs"
              >
                {(ai?.agents ?? []).map((a) => (
                  <option key={a.id} value={a.id}>{a.displayName}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-[#57534E]">
              Task Type
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as AiTaskType)}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2 py-2 text-xs"
              >
                <option value="RESEARCH_BRIEF">RESEARCH_BRIEF</option>
                <option value="SUMMARY">SUMMARY</option>
                <option value="TRANSLATION">TRANSLATION</option>
                <option value="HEADLINE_SUGGESTIONS">HEADLINE_SUGGESTIONS</option>
                <option value="POLICY_CHECK">POLICY_CHECK</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block text-xs text-[#57534E]">
              Risk Level
              <select
                value={riskLevel}
                onChange={(e) => setRiskLevel(e.target.value as RiskClassification)}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2 py-2 text-xs"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="MARKET_MOVING">MARKET_MOVING</option>
              </select>
            </label>
            <label className="block text-xs text-[#57534E]">
              Evidence Sources
              <input
                type="number"
                min={0}
                max={20}
                value={evidenceCount}
                onChange={(e) => setEvidenceCount(Number(e.target.value))}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2 py-2 text-xs font-mono"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-[#44403C] pt-5">
              <input
                type="checkbox"
                checked={isMarketMoving}
                onChange={(e) => setIsMarketMoving(e.target.checked)}
              />
              Market-moving claim
            </label>
          </div>
          <label className="block text-xs text-[#57534E]">
            Source Title
            <input
              type="text"
              required
              value={aiTitle}
              onChange={(e) => setAiTitle(e.target.value)}
              className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs text-[#57534E]">
            Source Text (wrapped in untrusted-data delimiters &amp; scanned for prompt injection)
            <textarea
              rows={3}
              required
              value={aiText}
              onChange={(e) => setAiText(e.target.value)}
              className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-xs"
            />
          </label>
          <button
            type="submit"
            disabled={runningAi}
            className="w-full py-2 text-xs font-medium bg-[#1E3A5F] text-white hover:bg-[#172B47] disabled:opacity-60 cursor-pointer"
          >
            {runningAi ? 'Evaluating Policy & Running...' : 'Execute Policy-Bounded AI Task'}
          </button>
        </form>

        {/* Human Escalation Queue */}
        <section className="lg:col-span-6 border border-[#D6CEBE] bg-white p-6 space-y-4">
          <div className="border-b border-[#E5E0D8] pb-3">
            <h3 className="font-editorial text-xl font-semibold text-[#1C1917]">
              High-Risk &amp; Market-Moving Escalation Queue
            </h3>
            <p className="text-xs text-[#57534E]">
              Accountable editors approve or reject AI outputs flagged by policy or prompt-injection guards.
            </p>
          </div>
          <div className="divide-y divide-[#E5E0D8]">
            {(ai?.escalations ?? []).length === 0 ? (
              <p className="text-xs text-[#57534E] py-4">No escalated runs for this tenant.</p>
            ) : (
              (ai?.escalations ?? []).map((esc) => (
                <div key={esc.id} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-[#1C1917]">{esc.sourceTitle}</p>
                      <p className="text-[11px] text-[#57534E]">
                        {esc.taskType} · {esc.riskLevel} · Status: {esc.status}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-[#44403C]">{esc.reason}</p>
                  {esc.status === 'PENDING_HUMAN_REVIEW' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleResolveEscalation(esc.id, 'APPROVED')}
                        className="px-2.5 py-1 text-[11px] border border-[#14532D] text-[#14532D] flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveEscalation(esc.id, 'REJECTED')}
                        className="px-2.5 py-1 text-[11px] border border-[#9A3412] text-[#9A3412] flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Governed Source Ingestion & Story Clusters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-6">
          <form onSubmit={handleIngestItem} className="border border-[#D6CEBE] bg-white p-5 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#E5E0D8] pb-2">
              <Radio className="w-4 h-4 text-[#1E3A5F]" />
              <h3 className="font-editorial text-lg font-semibold text-[#1C1917]">
                Ingest Feed Candidate
              </h3>
            </div>
            <select
              value={ingSourceId}
              onChange={(e) => setIngSourceId(e.target.value)}
              className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-1.5 text-xs"
            >
              {(ingestion?.sources ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.active ? 'active' : 'inactive'})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={ingHeadline}
              onChange={(e) => setIngHeadline(e.target.value)}
              placeholder="Candidate headline"
              className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-1.5 text-xs"
            />
            <input
              type="url"
              required
              value={ingUrl}
              onChange={(e) => setIngUrl(e.target.value)}
              placeholder="https://..."
              className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-1.5 text-xs"
            />
            <textarea
              rows={2}
              required
              value={ingExcerpt}
              onChange={(e) => setIngExcerpt(e.target.value)}
              placeholder="Short source excerpt (truncated to 240 chars when full-text storage is disallowed)"
              className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="w-full py-2 text-xs font-medium bg-[#1C1917] text-white cursor-pointer"
            >
              Run Governed Ingest, Dedup &amp; Cluster
            </button>
          </form>

          <form onSubmit={handleRegisterSource} className="border border-[#D6CEBE] bg-white p-5 space-y-3">
            <h3 className="font-editorial text-lg font-semibold text-[#1C1917] border-b border-[#E5E0D8] pb-2">
              Register Allowlisted Source (SSRF-Guarded)
            </h3>
            <input
              type="text"
              required
              value={srcName}
              onChange={(e) => setSrcName(e.target.value)}
              placeholder="Source name"
              className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-1.5 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={srcType}
                onChange={(e) => setSrcType(e.target.value as SourceRecord['sourceType'])}
                className="border border-[#D6CEBE] bg-[#FBF9F5] px-2 py-1.5 text-xs"
              >
                <option value="OFFICIAL_FILING">OFFICIAL_FILING</option>
                <option value="CENTRAL_BANK">CENTRAL_BANK</option>
                <option value="GOV_STATS">GOV_STATS</option>
                <option value="APPROVED_RSS">APPROVED_RSS</option>
                <option value="LICENSED_API">LICENSED_API</option>
              </select>
              <input
                type="url"
                required
                value={srcUrl}
                onChange={(e) => setSrcUrl(e.target.value)}
                className="border border-[#D6CEBE] bg-[#FBF9F5] px-2 py-1.5 text-xs"
              />
            </div>
            <input
              type="text"
              required
              value={srcLicense}
              onChange={(e) => setSrcLicense(e.target.value)}
              placeholder="Licence summary"
              className="w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="w-full py-1.5 text-xs font-medium border border-[#1C1917] text-[#1C1917] cursor-pointer"
            >
              Validate &amp; Allowlist Source
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <section className="border border-[#D6CEBE] bg-white p-5 space-y-3">
            <h3 className="font-editorial text-lg font-semibold text-[#1C1917] border-b border-[#E5E0D8] pb-2">
              Story Clusters ({ingestion?.clusters.length ?? 0}) &amp; Ingested Items ({ingestion?.items.length ?? 0})
            </h3>
            <div className="divide-y divide-[#E5E0D8]">
              {(ingestion?.clusters ?? []).map((cl) => (
                <div key={cl.id} className="py-2.5 space-y-0.5">
                  <p className="text-sm font-medium text-[#1C1917]">{cl.label}</p>
                  <p className="text-[11px] text-[#57534E]">
                    {cl.itemIds.length} item(s) · {cl.sourceIds.length} source(s) · tokens: {cl.tokens.slice(0, 6).join(', ')}
                  </p>
                </div>
              ))}
              {(ingestion?.items ?? []).filter((i) => i.quarantined).map((item) => (
                <div key={item.id} className="py-2.5 text-xs text-[#9A3412]">
                  <strong>Quarantined:</strong> {item.headline} — {item.quarantineReason}
                </div>
              ))}
            </div>
          </section>

          <section className="border border-[#D6CEBE] bg-white p-5 space-y-3">
            <h3 className="font-editorial text-lg font-semibold text-[#1C1917] border-b border-[#E5E0D8] pb-2">
              Recent AI Execution Log ({ai?.runs.length ?? 0})
            </h3>
            <div className="divide-y divide-[#E5E0D8]">
              {(ai?.runs ?? []).slice(0, 6).map((run) => (
                <div key={run.id} className="py-2.5 space-y-1 text-xs">
                  <p className="font-medium text-[#1C1917]">
                    {run.taskType} · {run.mode} · {run.policyResult.decision}
                  </p>
                  <p className="text-[#57534E]">
                    Risk: {run.riskLevel} · Tokens est: {run.estimatedTokens}
                    {run.injectionFlags.length > 0 ? ` · Injection flags: ${run.injectionFlags.join(', ')}` : ''}
                  </p>
                  {run.output && <p className="text-[#44403C]">{run.output.summary}</p>}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
