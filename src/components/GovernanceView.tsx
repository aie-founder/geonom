import { useState } from 'react';
import type { BootstrapPayload } from '../types/api';
import { ControlCenterView } from './ControlCenterView';
import { NewsroomCmsView } from './NewsroomCmsView';
import { AiIngestionView } from './AiIngestionView';

interface GovernanceViewProps {
  data: BootstrapPayload;
  sessionToken: string | null;
  onRefreshBootstrap: () => void;
  onGoToAccess: () => void;
  onSelectTenant: (slug: string) => void;
}

export function GovernanceView({
  data,
  sessionToken,
  onRefreshBootstrap,
  onGoToAccess,
  onSelectTenant,
}: GovernanceViewProps) {
  const { activeTenant, roles, sources, aiAgents, aiPolicies, killSwitches, complianceTasks, usage } = data;
  const [sectionTab, setSectionTab] = useState<'control-center' | 'newsroom' | 'ai-ingestion' | 'policies'>('control-center');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'NETWORK' | 'TENANT'>('ALL');

  const visibleRoles = roles.filter((r) => roleFilter === 'ALL' || r.scope === roleFilter);

  return (
    <div className="space-y-10">
      <div className="border-b border-[#D6CEBE] pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="font-editorial text-3xl lg:text-4xl font-semibold text-[#1C1917]">
            Network Control Center &amp; Governance
          </h1>
          <p className="text-sm text-[#57534E] max-w-3xl">
            Active scope: {activeTenant.name} ({activeTenant.id}) · Decisions D2.0-1 through D2.0-5 enforced server-side.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 border border-[#D6CEBE] bg-white w-fit shrink-0">
          <button
            type="button"
            onClick={() => setSectionTab('control-center')}
            className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
              sectionTab === 'control-center' ? 'bg-[#1C1917] text-white' : 'text-[#44403C]'
            }`}
          >
            Control Center &amp; Wizard
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('newsroom')}
            className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
              sectionTab === 'newsroom' ? 'bg-[#1C1917] text-white' : 'text-[#44403C]'
            }`}
          >
            Newsroom CMS
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('ai-ingestion')}
            className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
              sectionTab === 'ai-ingestion' ? 'bg-[#1C1917] text-white' : 'text-[#44403C]'
            }`}
          >
            AI &amp; Ingestion
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('policies')}
            className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
              sectionTab === 'policies' ? 'bg-[#1C1917] text-white' : 'text-[#44403C]'
            }`}
          >
            Policies, Sources &amp; RBAC
          </button>
        </div>
      </div>

      {sectionTab === 'control-center' ? (
        <ControlCenterView
          sessionToken={sessionToken}
          onRefreshBootstrap={onRefreshBootstrap}
          onGoToAccess={onGoToAccess}
          onSelectTenant={onSelectTenant}
        />
      ) : sectionTab === 'newsroom' ? (
        <NewsroomCmsView
          activeTenant={activeTenant}
          sessionToken={sessionToken}
          onRefreshBootstrap={onRefreshBootstrap}
          onGoToAccess={onGoToAccess}
        />
      ) : sectionTab === 'ai-ingestion' ? (
        <AiIngestionView
          activeTenant={activeTenant}
          sessionToken={sessionToken}
          onRefreshBootstrap={onRefreshBootstrap}
          onGoToAccess={onGoToAccess}
        />
      ) : (
        <div className="space-y-12">

      {/* SaaS Usage Metering Strip */}
      {usage && (
        <section className="space-y-4">
          <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            Tenant Usage Metering ({usage.period})
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 border border-[#D6CEBE] bg-white p-6">
            <div>
              <p className="text-xs text-[#57534E]">Active Users</p>
              <p className="text-2xl font-mono tabular-nums font-semibold text-[#1C1917] mt-1">
                {usage.activeUsers} / {usage.maxUsers}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#57534E]">Articles Published</p>
              <p className="text-2xl font-mono tabular-nums font-semibold text-[#1C1917] mt-1">
                {usage.articlesPublished} / {usage.maxArticlesPerMonth}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#57534E]">AI Tokens Used</p>
              <p className="text-2xl font-mono tabular-nums font-semibold text-[#1C1917] mt-1">
                {usage.aiTokensUsed.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#57534E]">Storage Used</p>
              <p className="text-2xl font-mono tabular-nums font-semibold text-[#1C1917] mt-1">
                {usage.storageGbUsed} / {usage.maxStorageGb} GB
              </p>
            </div>
          </div>
        </section>
      )}

      {/* AI Policies & Kill Switches */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            AI Policy Matrix &amp; Agents
          </h2>
          <div className="border border-[#D6CEBE] bg-white divide-y divide-[#E5E0D8]">
            {aiPolicies.map((pol) => (
              <div key={pol.id} className="p-4 space-y-1">
                <p className="text-sm font-medium text-[#1C1917]">{pol.contentClass.replaceAll('_', ' ')}</p>
                <p className="text-xs text-[#57534E]">
                  Max Risk: {pol.maxRiskLevel}
                  <span aria-hidden="true" className="mx-2">·</span>
                  Auto-Publish: {pol.allowAutoPublish ? 'Allowed' : 'Blocked'}
                  <span aria-hidden="true" className="mx-2">·</span>
                  Human Review: {pol.requireHumanReview ? 'Required' : 'Optional'}
                  <span aria-hidden="true" className="mx-2">·</span>
                  Min Sources: {pol.minEvidenceSources}
                </p>
              </div>
            ))}
            {aiAgents.map((agent) => (
              <div key={agent.id} className="p-4 bg-[#FBF9F5] space-y-1">
                <p className="text-sm font-medium text-[#1C1917]">
                  Agent: {agent.displayName} ({agent.active ? 'Active' : 'Paused'})
                </p>
                <p className="text-xs text-[#57534E]">
                  {agent.capability} · Max Risk: {agent.maxRiskAllowed}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            Kill Switches &amp; Compliance Register
          </h2>
          <div className="border border-[#D6CEBE] bg-white divide-y divide-[#E5E0D8]">
            {killSwitches.map((ks) => (
              <div key={ks.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#1C1917]">{ks.scope} Kill Switch</p>
                  <p className="text-xs text-[#57534E]">
                    {ks.tenantId ? `Tenant: ${ks.tenantId}` : 'Applies across all network publications'}
                  </p>
                </div>
                <span className={`text-xs font-medium ${ks.engaged ? 'text-[#9A3412]' : 'text-[#14532D]'}`}>
                  {ks.engaged ? 'Engaged (Paused)' : 'Ready (Disengaged)'}
                </span>
              </div>
            ))}
            {complianceTasks.map((task) => (
              <div key={task.id} className="p-4 space-y-1 bg-[#FBF9F5]">
                <p className="text-sm font-medium text-[#1C1917]">{task.title}</p>
                <p className="text-xs text-[#57534E]">
                  {task.category} · Status: {task.status.replaceAll('_', ' ')}
                </p>
                <p className="text-xs text-[#44403C]">{task.evidenceNote}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Approved Source Registry */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Approved Source Allowlist
        </h2>
        <div className="overflow-x-auto border border-[#D6CEBE] bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#D6CEBE] bg-[#F7F4EE] text-xs text-[#57534E]">
                <th className="py-3 px-4 font-medium">Source</th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Full-Text Store</th>
                <th className="py-3 px-4 font-medium">AI Auto-Publish</th>
                <th className="py-3 px-4 font-medium text-right">Delay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D8]">
              {sources.map((src) => (
                <tr key={src.id}>
                  <td className="py-3 px-4">
                    <p className="font-medium text-[#1C1917]">{src.name}</p>
                    <p className="text-xs text-[#57534E]">{src.licenseSummary}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#44403C] whitespace-nowrap">{src.sourceType}</td>
                  <td className="py-3 px-4 text-xs text-[#44403C]">
                    {src.policy.allowFullTextStore ? 'Permitted' : 'Denied'}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#44403C]">
                    {src.policy.allowAiAutoPublish ? 'Permitted' : 'Human Required'}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-[#44403C]">
                    {src.policy.delaySeconds}s
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* RBAC Matrix */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            RBAC Role Definitions ({roles.length})
          </h2>
          <div className="flex items-center gap-1 p-1 border border-[#D6CEBE] bg-white w-fit">
            {(['ALL', 'NETWORK', 'TENANT'] as const).map((scope) => (
              <button
                key={scope}
                type="button"
                onClick={() => setRoleFilter(scope)}
                className={`px-3 py-1 text-xs font-medium cursor-pointer ${
                  roleFilter === scope ? 'bg-[#1C1917] text-white' : 'text-[#44403C]'
                }`}
              >
                {scope === 'ALL' ? 'All Actors' : scope === 'NETWORK' ? 'Network (5)' : 'Tenant (12)'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleRoles.map((role) => (
            <div key={role.code} className="border border-[#D6CEBE] bg-white p-5 space-y-2">
              <p className="text-xs text-[#57534E]">{role.scope} Actor</p>
              <h3 className="text-sm font-semibold text-[#1C1917]">{role.name}</h3>
              <p className="text-xs text-[#44403C] leading-relaxed">{role.description}</p>
              <p className="text-[11px] font-mono text-[#57534E] pt-1">
                {role.permissions.join(' · ')}
              </p>
            </div>
          ))}
        </div>
      </section>
        </div>
      )}
    </div>
  );
}
