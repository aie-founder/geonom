import { useCallback, useEffect, useState } from 'react';
import {
  Play,
  Pause,
  Save,
  Plus,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import type { TenantRecord } from '../modules/tenant/types';
import type {
  AutonomousCadence,
  OutletAiProfile,
  PipelineRunRecord,
} from '../modules/ai/autonomous-pipeline';
import type { ApprovedFeedConfig, ApprovedFeedType } from '../modules/ai/feed-discovery';
import type { KillSwitchRecord } from '../modules/ai/policy-engine';

interface AutonomousOverviewPayload {
  tenantId: string;
  liveGeminiConfigured: boolean;
  profile: OutletAiProfile;
  runs: PipelineRunRecord[];
  killSwitches: KillSwitchRecord[];
}

interface AutonomousDeskPanelProps {
  activeTenant: TenantRecord;
  sessionToken: string | null;
  onAfterRun: () => void;
}

const STAGE_BADGE_COLORS: Record<string, string> = {
  POLICY_CHECK: 'bg-[#F0ECE4] text-[#44403C]',
  DISCOVERED: 'bg-[#DBEAFE] text-[#1E3A8A]',
  FILTERED: 'bg-[#FEF3C7] text-[#92400E]',
  DRAFTED: 'bg-[#EDE9FE] text-[#5B21B6]',
  VERIFIED: 'bg-[#E0E7FF] text-[#3730A3]',
  PUBLISHED: 'bg-[#DCFCE7] text-[#14532D]',
  ESCALATED: 'bg-[#FFEDD5] text-[#9A3412]',
  HALTED: 'bg-[#FEE2E2] text-[#991B1B]',
};

export function AutonomousDeskPanel({
  activeTenant,
  sessionToken,
  onAfterRun,
}: AutonomousDeskPanelProps) {
  const [overview, setOverview] = useState<AutonomousOverviewPayload | null>(null);
  const [mission, setMission] = useState('');
  const [topicsText, setTopicsText] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [region, setRegion] = useState('GLOBAL');
  const [cadence, setCadence] = useState<AutonomousCadence>('MANUAL');
  const [maxStories, setMaxStories] = useState(5);
  const [autoPublishLowRisk, setAutoPublishLowRisk] = useState(false);
  const [feeds, setFeeds] = useState<ApprovedFeedConfig[]>([]);

  const [newFeedName, setNewFeedName] = useState('');
  const [newFeedType, setNewFeedType] = useState<ApprovedFeedType>('RSS');
  const [newFeedUrl, setNewFeedUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const authHeaders = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (sessionToken) h.Authorization = `Bearer ${sessionToken}`;
    return h;
  }, [sessionToken]);

  const hydrateForm = (profile: OutletAiProfile) => {
    setMission(profile.mission);
    setTopicsText(profile.topics.join(', '));
    setKeywordsText(profile.keywords.join(', '));
    setRegion(profile.region);
    setCadence(profile.cadence);
    setMaxStories(profile.maxStoriesPerRun);
    setAutoPublishLowRisk(profile.autoPublishLowRisk);
    setFeeds(profile.approvedFeeds);
  };

  const loadOverview = useCallback(async () => {
    if (!sessionToken) return;
    try {
      const res = await fetch(`/api/v1/tenants/${activeTenant.id}/autonomous/overview`, {
        headers: authHeaders(),
      });
      const body = await res.json();
      if (!res.ok) {
        setNotice({ kind: 'error', text: body?.error?.message ?? 'Unable to load autonomous desk.' });
        return;
      }
      const data = body as AutonomousOverviewPayload;
      setOverview(data);
      hydrateForm(data.profile);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load autonomous desk.',
      });
    }
  }, [activeTenant.id, authHeaders, sessionToken]);

  useEffect(() => {
    setNotice(null);
    loadOverview();
  }, [loadOverview]);

  const parseCsv = (val: string) =>
    val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/tenants/${activeTenant.id}/autonomous/profile`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          mission,
          topics: parseCsv(topicsText),
          keywords: parseCsv(keywordsText),
          region,
          cadence,
          maxStoriesPerRun: Number(maxStories),
          autoPublishLowRisk,
          approvedFeeds: feeds,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setNotice({ kind: 'error', text: body?.error?.message ?? 'Failed to save AI profile.' });
        return;
      }
      setOverview((prev) => (prev ? { ...prev, profile: body.profile } : prev));
      hydrateForm(body.profile);
      setNotice({ kind: 'ok', text: 'Saved autonomous AI instruction profile for this channel.' });
      onAfterRun();
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePause = async () => {
    if (!overview) return;
    setNotice(null);
    const nextPaused = overview.profile.enabled;
    const res = await fetch(`/api/v1/tenants/${activeTenant.id}/autonomous/pause`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        paused: nextPaused,
        reason: nextPaused ? 'Paused directly from Autonomous AI Desk.' : 'Resumed from Autonomous AI Desk.',
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ kind: 'error', text: body?.error?.message ?? 'Unable to update pause state.' });
      return;
    }
    setOverview((prev) => (prev ? { ...prev, profile: body.profile } : prev));
    setNotice({
      kind: 'ok',
      text: body.profile.enabled ? 'Autonomous desk RESUMED for this channel.' : 'Autonomous desk PAUSED for this channel.',
    });
  };

  const handleRunNow = async () => {
    setRunning(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/tenants/${activeTenant.id}/autonomous/run`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({}),
      });
      const body = await res.json();
      if (!res.ok) {
        if (body?.run) {
          setNotice({
            kind: 'error',
            text: `Run halted (${body.run.status}): ${body.run.stages?.[0]?.detail ?? 'Blocked by safety control.'}`,
          });
          await loadOverview();
          return;
        }
        setNotice({ kind: 'error', text: body?.error?.message ?? 'Autonomous pipeline run failed.' });
        return;
      }
      const r = body.run as PipelineRunRecord;
      setNotice({
        kind: 'ok',
        text: `Autonomous Desk finished: ${r.discoveredCount} discovered · ${r.publishedCount} auto-published · ${r.escalatedCount} escalated · ${r.quarantinedCount} quarantined.`,
      });
      await loadOverview();
      onAfterRun();
    } finally {
      setRunning(false);
    }
  };

  const handleAddFeed = () => {
    const trimmedName = newFeedName.trim();
    const trimmedUrl = newFeedUrl.trim();
    if (!trimmedName || !trimmedUrl) return;
    const newItem: ApprovedFeedConfig = {
      id: `feed_${Date.now().toString(36)}`,
      name: trimmedName,
      type: newFeedType,
      url: trimmedUrl,
      licenseSummary: 'Approved public feed metadata; attribution required.',
      attributionReq: `Cite ${trimmedName} and canonical source URL.`,
      active: true,
    };
    setFeeds((prev) => [...prev, newItem]);
    setNewFeedName('');
    setNewFeedUrl('');
  };

  const activeKillSwitch = overview?.killSwitches.find((k) => k.engaged);
  const latestRun = overview?.runs[0] ?? null;

  return (
    <section className="border border-[#1E3A5F]/30 bg-white p-6 space-y-6">
      {/* Header + Primary Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E5E0D8] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
              Autonomous AI News Desk
            </h2>
            <span
              className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-sm ${
                !overview?.profile.enabled || activeKillSwitch
                  ? 'bg-[#FEE2E2] text-[#991B1B]'
                  : 'bg-[#DCFCE7] text-[#14532D]'
              }`}
            >
              {activeKillSwitch
                ? `HALTED (${activeKillSwitch.scope} KILL SWITCH)`
                : overview?.profile.enabled
                  ? 'ACTIVE'
                  : 'PAUSED'}
            </span>
          </div>
          <p className="text-xs text-[#57534E] max-w-2xl">
            Configure this outlet&apos;s mission, keywords, and approved RSS/Atom/JSON feeds. One click runs SSRF-safe discovery, deduplication, injection quarantine, drafting, and policy-bounded publishing or human escalation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTogglePause}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border cursor-pointer ${
              overview?.profile.enabled
                ? 'border-[#9A3412]/50 text-[#9A3412] hover:bg-[#FFF7ED]'
                : 'border-[#14532D]/50 text-[#14532D] hover:bg-[#F0FDF4]'
            }`}
          >
            {overview?.profile.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {overview?.profile.enabled ? 'Pause Desk' : 'Resume Desk'}
          </button>
          <button
            type="button"
            onClick={handleRunNow}
            disabled={running || !overview?.profile.enabled || Boolean(activeKillSwitch)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white disabled:opacity-50 cursor-pointer"
          >
            {running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {running ? 'Running Pipeline...' : 'Run Autonomous Desk Now'}
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`border px-4 py-3 text-xs flex items-start gap-2 ${
            notice.kind === 'error'
              ? 'border-[#9A3412]/50 text-[#9A3412] bg-[#FFF7ED]'
              : 'border-[#14532D]/40 text-[#14532D] bg-[#F0FDF4]'
          }`}
        >
          {notice.kind === 'error' ? (
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Per-Outlet AI Instruction Profile */}
        <form onSubmit={handleSaveProfile} className="xl:col-span-6 space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
            Channel AI Instruction Profile ({activeTenant.brand.wordmark})
          </h3>

          <label className="block text-xs text-[#57534E]">
            Editorial Mission &amp; Tone Mandate
            <textarea
              rows={2}
              value={mission}
              onChange={(e) => setMission(e.target.value)}
              className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-3 py-2 text-xs text-[#1C1917]"
              placeholder="e.g., Cover concise, verified regional business, trade, and technology developments."
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs text-[#57534E]">
              Target Topics (comma-separated)
              <input
                type="text"
                value={topicsText}
                onChange={(e) => setTopicsText(e.target.value)}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-2 text-xs text-[#1C1917]"
                placeholder="Macroeconomy, Trade, Clearing"
              />
            </label>
            <label className="block text-xs text-[#57534E]">
              Discovery Keywords (comma-separated)
              <input
                type="text"
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-2 text-xs text-[#1C1917]"
                placeholder="supply chain, port, liquidity, AI"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block text-xs text-[#57534E]">
              Region
              <input
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-2 text-xs text-[#1C1917]"
              />
            </label>
            <label className="block text-xs text-[#57534E]">
              Cadence
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as AutonomousCadence)}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2 py-2 text-xs text-[#1C1917]"
              >
                <option value="MANUAL">Manual (On-Demand)</option>
                <option value="HOURLY">Hourly</option>
                <option value="EVERY_6H">Every 6 Hours</option>
                <option value="DAILY">Daily Digest</option>
              </select>
            </label>
            <label className="block text-xs text-[#57534E]">
              Max Stories / Run
              <input
                type="number"
                min={1}
                max={10}
                value={maxStories}
                onChange={(e) => setMaxStories(Number(e.target.value))}
                className="mt-1 w-full border border-[#D6CEBE] bg-[#FBF9F5] px-2.5 py-2 text-xs text-[#1C1917]"
              />
            </label>
          </div>

          <label className="flex items-start gap-2.5 border border-[#E5E0D8] bg-[#FBF9F5] p-3 text-xs text-[#1C1917] cursor-pointer">
            <input
              type="checkbox"
              checked={autoPublishLowRisk}
              onChange={(e) => setAutoPublishLowRisk(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium">Auto-publish low-risk, well-evidenced stories</span>
              <span className="block text-[11px] text-[#57534E] mt-0.5">
                High-risk, disputed, prompt-injection flagged, and MARKET_MOVING stories ALWAYS escalate to a human editor regardless of this setting (Decision D2.0-3 &amp; D2.0-5).
              </span>
            </span>
          </label>

          {/* Approved Feeds */}
          <div className="space-y-2 border-t border-[#E5E0D8] pt-3">
            <p className="text-xs font-medium text-[#1C1917]">
              Approved Discovery Feeds ({feeds.length})
            </p>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {feeds.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-2 border border-[#E5E0D8] bg-[#FBF9F5] px-2.5 py-1.5 text-[11px]"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[#1C1917]">{f.name}</span>{' '}
                    <span className="font-mono text-[#57534E]">[{f.type}]</span>
                    <p className="text-[#57534E] truncate">{f.url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFeeds((prev) => prev.filter((item) => item.id !== f.id))}
                    className="text-[#9A3412] hover:opacity-75 p-1 cursor-pointer shrink-0"
                    title="Remove feed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {feeds.length === 0 && (
                <p className="text-[11px] text-[#57534E] italic">No approved feeds configured yet.</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
              <input
                type="text"
                placeholder="Feed name"
                value={newFeedName}
                onChange={(e) => setNewFeedName(e.target.value)}
                className="sm:col-span-3 border border-[#D6CEBE] bg-white px-2 py-1.5 text-xs"
              />
              <select
                value={newFeedType}
                onChange={(e) => setNewFeedType(e.target.value as ApprovedFeedType)}
                className="sm:col-span-2 border border-[#D6CEBE] bg-white px-1.5 py-1.5 text-xs"
              >
                <option value="RSS">RSS</option>
                <option value="ATOM">ATOM</option>
                <option value="JSON_FEED">JSON</option>
                <option value="OFFICIAL_API">API</option>
              </select>
              <input
                type="url"
                placeholder="https://official-source.org/feed.xml"
                value={newFeedUrl}
                onChange={(e) => setNewFeedUrl(e.target.value)}
                className="sm:col-span-5 border border-[#D6CEBE] bg-white px-2 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleAddFeed}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 border border-[#1C1917] px-2 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F7F4EE] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1C1917] text-white disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving Profile...' : 'Save AI Instruction Profile'}
          </button>
        </form>

        {/* RIGHT: Live Pipeline Stage Log & Recent Outcomes */}
        <div className="xl:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
              Live Pipeline Stage Log
            </h3>
            {latestRun && (
              <span className="text-[11px] font-mono text-[#57534E]">
                Run {latestRun.id} · {latestRun.status}
              </span>
            )}
          </div>

          {!latestRun ? (
            <div className="border border-dashed border-[#D6CEBE] bg-[#FBF9F5] p-6 text-xs text-[#57534E] space-y-1">
              <p className="font-medium text-[#1C1917]">No autonomous runs recorded for this outlet yet.</p>
              <p>Save your approved feeds and instructions, then click &ldquo;Run Autonomous Desk Now&rdquo;.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Stage Timeline */}
              <div className="border border-[#E5E0D8] bg-[#FBF9F5] p-3 space-y-2">
                {latestRun.stages.map((s, idx) => (
                  <div key={`${s.stage}-${idx}`} className="flex items-start gap-2.5 text-xs">
                    <span
                      className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded-sm shrink-0 ${
                        STAGE_BADGE_COLORS[s.stage] ?? 'bg-[#E5E0D8] text-[#1C1917]'
                      }`}
                    >
                      {s.stage}
                    </span>
                    <span className="text-[#44403C] leading-snug">{s.detail}</span>
                  </div>
                ))}
              </div>

              {/* Per-Feed Reachability */}
              {latestRun.feedResults.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {latestRun.feedResults.map((fr) => (
                    <span
                      key={fr.feedId}
                      className={`text-[10px] px-2 py-0.5 border font-mono ${
                        fr.ok
                          ? 'border-[#14532D]/30 bg-[#F0FDF4] text-[#14532D]'
                          : 'border-[#9A3412]/30 bg-[#FFF7ED] text-[#9A3412]'
                      }`}
                      title={fr.error ?? fr.feedUrl}
                    >
                      {fr.feedName}: {fr.ok ? 'OK' : fr.error?.slice(0, 36) ?? 'ERR'}
                    </span>
                  ))}
                </div>
              )}

              {/* Story Outcomes */}
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {latestRun.outcomes.map((o, i) => (
                  <div
                    key={`${o.externalUrl}-${i}`}
                    className="border border-[#E5E0D8] bg-white p-3 space-y-1 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-[#1C1917] leading-snug">{o.headline}</p>
                      <span
                        className={`text-[10px] font-mono uppercase px-1.5 py-0.5 shrink-0 ${
                          o.decision === 'PUBLISHED'
                            ? 'bg-[#DCFCE7] text-[#14532D]'
                            : o.decision === 'ESCALATED_TO_HUMAN'
                              ? 'bg-[#FFEDD5] text-[#9A3412]'
                              : o.decision === 'QUARANTINED' || o.decision === 'BLOCKED_KILL_SWITCH'
                                ? 'bg-[#FEE2E2] text-[#991B1B]'
                                : 'bg-[#F0ECE4] text-[#57534E]'
                        }`}
                      >
                        {o.decision}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#57534E]">{o.reason}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#57534E] pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        {o.isMarketMoving && <AlertTriangle className="w-3 h-3 text-[#9A3412]" />}
                        Risk: {o.riskLevel} · Rel: {o.relevanceScore} · Mode: {o.aiMode}
                      </span>
                      <a
                        href={o.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#1E3A5F] hover:underline"
                      >
                        Source <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
