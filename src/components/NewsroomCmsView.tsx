import { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  History,
  ShieldCheck,
  Image as ImageIcon,
  AlertTriangle,
  Plus,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import type { TenantRecord } from '../modules/tenant/types';
import {
  ALLOWED_EDITORIAL_TRANSITIONS,
  type ContentTypeLabel,
  type EditorialStatus,
  type RiskClassification,
  type VerificationStatus,
} from '../modules/editorial/state-machine';
import type {
  ArticleBlock,
  ArticleBlockType,
  ArticleDetailPayload,
  ArticleRevisionRecord,
  CorrectionNoticeRecord,
  CorrectionNoticeType,
  MediaAssetRecord,
  MediaLicenseType,
  MediaUploadSessionRecord,
} from '../modules/editorial/cms-store';
import type { ArticleSummary } from '../modules/editorial/state-machine';

interface WorkspaceArticleRow {
  article: ArticleSummary;
  ownerUserId: string | null;
  attachedMediaIds: string[];
  revisionCount: number;
  currentVersion: number;
  claimCounts: { total: number; verified: number; flagged: number };
  correctionCount: number;
}

interface WorkspacePayload {
  tenantId: string;
  actorRole: string;
  articles: WorkspaceArticleRow[];
  media: MediaAssetRecord[];
  corrections: CorrectionNoticeRecord[];
}

interface NewsroomCmsViewProps {
  activeTenant: TenantRecord;
  sessionToken: string | null;
  onRefreshBootstrap: () => void;
  onGoToAccess: () => void;
}

type EditorSubTab = 'editor' | 'revisions' | 'claims' | 'corrections';
type MainMode = 'stories' | 'media';

const VERIFICATION_OPTIONS: VerificationStatus[] = [
  'UNASSESSED',
  'NEEDS_EVIDENCE',
  'PARTIALLY_VERIFIED',
  'VERIFIED',
  'DISPUTED',
  'UNVERIFIABLE',
  'FALSE',
  'MISLEADING',
  'OUTDATED',
];

const BLOCK_TYPES: ArticleBlockType[] = ['paragraph', 'heading', 'quote', 'callout', 'bullet_list'];
const LICENSE_TYPES: MediaLicenseType[] = [
  'OWNED',
  'LICENSED',
  'CREATIVE_COMMONS',
  'PRESS_KIT',
  'FAIR_USE_PENDING',
  'RESTRICTED',
];

export function NewsroomCmsView({
  activeTenant,
  sessionToken,
  onRefreshBootstrap,
  onGoToAccess,
}: NewsroomCmsViewProps) {
  const [mode, setMode] = useState<MainMode>('stories');
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArticleDetailPayload | null>(null);
  const [revisions, setRevisions] = useState<ArticleRevisionRecord[]>([]);
  const [subTab, setSubTab] = useState<EditorSubTab>('editor');

  // Block editor state
  const [title, setTitle] = useState('');
  const [deck, setDeck] = useState('');
  const [categorySlug, setCategorySlug] = useState(activeTenant.categories[0]?.slug ?? 'markets');
  const [contentType, setContentType] = useState<ContentTypeLabel>('ORIGINAL');
  const [riskLevel, setRiskLevel] = useState<RiskClassification>('LOW');
  const [conflictDisclosure, setConflictDisclosure] = useState('');
  const [blocks, setBlocks] = useState<ArticleBlock[]>([]);
  const [attachedMediaIds, setAttachedMediaIds] = useState<string[]>([]);
  const [revSummary, setRevSummary] = useState('Editorial update');

  // New draft composer
  const [showNewDraft, setShowNewDraft] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDeck, setNewDeck] = useState('');
  const [newRisk, setNewRisk] = useState<RiskClassification>('LOW');
  const [newContentType, setNewContentType] = useState<ContentTypeLabel>('ORIGINAL');
  const [newInitialStatus, setNewInitialStatus] = useState<'IDEA' | 'DRAFT'>('DRAFT');
  const [newConflict, setNewConflict] = useState('');

  // Claim verification form
  const [claimText, setClaimText] = useState('');
  const [claimSourceTitle, setClaimSourceTitle] = useState('');
  const [claimSourceUrl, setClaimSourceUrl] = useState('https://www.bis.org/press/index.htm');
  const [claimNote, setClaimNote] = useState('');

  // Correction / retraction form
  const [corrType, setCorrType] = useState<CorrectionNoticeType>('CORRECTION');
  const [corrReason, setCorrReason] = useState('');
  const [corrSummary, setCorrSummary] = useState('');
  const [corrPrev, setCorrPrev] = useState('');
  const [corrNext, setCorrNext] = useState('');

  // Media upload session form
  const [uploadName, setUploadName] = useState('briefing-photo.jpg');
  const [uploadMime, setUploadMime] = useState<'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif'>('image/jpeg');
  const [uploadLicense, setUploadLicense] = useState<MediaLicenseType>('LICENSED');
  const [uploadCredit, setUploadCredit] = useState('');
  const [uploadAlt, setUploadAlt] = useState('');
  const [uploadApproved, setUploadApproved] = useState(false);
  const [lastSession, setLastSession] = useState<MediaUploadSessionRecord | null>(null);

  const authHeaders = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (sessionToken) h.Authorization = `Bearer ${sessionToken}`;
    return h;
  }, [sessionToken]);

  const loadWorkspace = useCallback(async () => {
    if (!sessionToken) {
      setWorkspace(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/tenants/${activeTenant.id}/cms/workspace`, {
        headers: authHeaders(),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error?.message ?? 'Unable to load newsroom workspace.');
      }
      setWorkspace(body as WorkspacePayload);
      if (body.articles?.length > 0 && !selectedArticleId) {
        setSelectedArticleId(body.articles[0].article.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workspace request failed.');
      setWorkspace(null);
    } finally {
      setLoading(false);
    }
  }, [activeTenant.id, authHeaders, selectedArticleId, sessionToken]);

  const loadArticleDetail = useCallback(
    async (articleId: string) => {
      if (!sessionToken) return;
      try {
        const [detRes, revRes] = await Promise.all([
          fetch(`/api/v1/tenants/${activeTenant.id}/articles/${articleId}`, {
            headers: authHeaders(),
          }),
          fetch(`/api/v1/tenants/${activeTenant.id}/articles/${articleId}/revisions`, {
            headers: authHeaders(),
          }),
        ]);
        if (!detRes.ok) return;
        const det = (await detRes.json()) as ArticleDetailPayload;
        setDetail(det);
        setTitle(det.article.title);
        setDeck(det.article.deck);
        setCategorySlug(det.article.categorySlug);
        setContentType(det.article.contentType);
        setRiskLevel(det.article.riskLevel);
        setConflictDisclosure(det.article.conflictDisclosure ?? '');
        setBlocks(det.blocks);
        setAttachedMediaIds(det.attachedMedia.map((m) => m.id));
        if (revRes.ok) {
          const revBody = await revRes.json();
          setRevisions(revBody.items ?? []);
        }
      } catch {
        // non-fatal background load
      }
    },
    [activeTenant.id, authHeaders, sessionToken],
  );

  useEffect(() => {
    setSelectedArticleId(null);
    setDetail(null);
    loadWorkspace();
  }, [activeTenant.id, sessionToken]);

  useEffect(() => {
    if (selectedArticleId && sessionToken) {
      loadArticleDetail(selectedArticleId);
    }
  }, [selectedArticleId, sessionToken, loadArticleDetail]);

  if (!sessionToken) {
    return (
      <div className="border border-[#D6CEBE] bg-white p-8 space-y-4">
        <h2 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Newsroom Editorial Workspace
        </h2>
        <p className="text-sm text-[#44403C] max-w-2xl leading-relaxed">
          Sign in with an individual Reporter, Editor-in-Chief, or Platform Owner account to create drafts, manage immutable revisions, verify claims, enforce media rights, and issue public corrections or retractions.
        </p>
        <button
          type="button"
          onClick={onGoToAccess}
          className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white hover:bg-[#172B47] cursor-pointer"
        >
          Go to Access &amp; Sign In
        </button>
      </div>
    );
  }

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/v1/tenants/${activeTenant.id}/articles`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        title: newTitle,
        deck: newDeck,
        categorySlug: activeTenant.categories[0]?.slug ?? 'markets',
        contentType: newContentType,
        riskLevel: newRisk,
        initialStatus: newInitialStatus,
        conflictDisclosure: newConflict || null,
        blocks: [{ type: 'paragraph', content: newDeck }],
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Failed to create draft.');
      return;
    }
    setShowNewDraft(false);
    setNewTitle('');
    setNewDeck('');
    setNewConflict('');
    setFeedback(`Created "${body.article.title}" (${body.article.status}).`);
    await loadWorkspace();
    setSelectedArticleId(body.article.id);
    onRefreshBootstrap();
  };

  const handleSaveRevision = async () => {
    if (!detail) return;
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/v1/tenants/${activeTenant.id}/articles/${detail.article.id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({
        title,
        deck,
        categorySlug,
        contentType,
        riskLevel,
        conflictDisclosure: conflictDisclosure || null,
        blocks: blocks.filter((b) => b.content.trim().length > 0),
        attachedMediaIds,
        summary: revSummary.trim() || 'Saved editorial revision',
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Could not save revision.');
      return;
    }
    setFeedback(`Saved Revision v${body.currentVersion} (audit-logged).`);
    setRevSummary('Editorial update');
    await loadArticleDetail(detail.article.id);
    await loadWorkspace();
    onRefreshBootstrap();
  };

  const handleRestoreRevision = async (version: number) => {
    if (!detail) return;
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/v1/tenants/${activeTenant.id}/articles/${detail.article.id}/revisions/${version}/restore`,
      { method: 'POST', headers: authHeaders() },
    );
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Restore failed.');
      return;
    }
    setFeedback(`Restored content from v${version} as new Revision v${body.currentVersion}.`);
    await loadArticleDetail(detail.article.id);
    await loadWorkspace();
    onRefreshBootstrap();
  };

  const handleTransition = async (toStatus: EditorialStatus) => {
    if (!detail) return;
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/v1/tenants/${activeTenant.id}/articles/${detail.article.id}/transition`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ toStatus }),
      },
    );
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? `Transition to ${toStatus} rejected.`);
      return;
    }
    setFeedback(`Status updated to ${body.article.status}.`);
    await loadArticleDetail(detail.article.id);
    await loadWorkspace();
    onRefreshBootstrap();
  };

  const handleAddClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/v1/tenants/${activeTenant.id}/articles/${detail.article.id}/claims`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          claimText,
          sourceTitle: claimSourceTitle,
          sourceUrl: claimSourceUrl,
          evidenceNote: claimNote,
        }),
      },
    );
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Could not add claim.');
      return;
    }
    setClaimText('');
    setClaimSourceTitle('');
    setClaimNote('');
    setFeedback('Claim added to VerificationRecord checklist.');
    await loadArticleDetail(detail.article.id);
    await loadWorkspace();
    onRefreshBootstrap();
  };

  const handleUpdateClaim = async (claimId: string, status: VerificationStatus) => {
    if (!detail) return;
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/v1/tenants/${activeTenant.id}/articles/${detail.article.id}/claims/${claimId}`,
      {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ status }),
      },
    );
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Unable to update claim verification status.');
      return;
    }
    setFeedback(`Claim marked ${status}; overall article status is now ${body.verificationStatus}.`);
    await loadArticleDetail(detail.article.id);
    await loadWorkspace();
    onRefreshBootstrap();
  };

  const handleIssueCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/v1/tenants/${activeTenant.id}/articles/${detail.article.id}/corrections`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          type: corrType,
          reason: corrReason,
          publicSummary: corrSummary,
          previousText: corrPrev || null,
          correctedText: corrNext || null,
        }),
      },
    );
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Unable to issue notice.');
      return;
    }
    setCorrReason('');
    setCorrSummary('');
    setCorrPrev('');
    setCorrNext('');
    setFeedback(`Issued public ${corrType} notice (${body.article.status}).`);
    await loadArticleDetail(detail.article.id);
    await loadWorkspace();
    onRefreshBootstrap();
  };

  const handleCreateUploadAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const sessRes = await fetch('/api/v1/media/upload-session', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        tenantId: activeTenant.id,
        filename: uploadName,
        mimeType: uploadMime,
        sizeBytes: 245760,
      }),
    });
    const sessBody = await sessRes.json();
    if (!sessRes.ok) {
      setError(sessBody?.error?.message ?? 'Failed to initialize upload session.');
      return;
    }
    const session = sessBody.session as MediaUploadSessionRecord;
    setLastSession(session);

    const regRes = await fetch(`/api/v1/tenants/${activeTenant.id}/media`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        objectKey: session.objectKey,
        filename: session.filename,
        mimeType: session.mimeType,
        sizeBytes: 245760,
        licenseType: uploadLicense,
        creditLine: uploadCredit,
        territoryScope: 'GLOBAL',
        usageApproved: uploadApproved,
        altText: uploadAlt,
      }),
    });
    const regBody = await regRes.json();
    if (!regRes.ok) {
      setError(regBody?.error?.message ?? 'Failed to register media asset metadata.');
      return;
    }
    setUploadCredit('');
    setUploadAlt('');
    setUploadApproved(false);
    setFeedback(`Registered "${regBody.asset.filename}" (${regBody.asset.rights.licenseType}).`);
    await loadWorkspace();
  };

  const handleToggleMediaApproval = async (asset: MediaAssetRecord) => {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/v1/tenants/${activeTenant.id}/media/${asset.id}/rights`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({
        usageApproved: !asset.rights.usageApproved,
        licenseType: asset.rights.licenseType === 'FAIR_USE_PENDING' && !asset.rights.usageApproved
          ? 'LICENSED'
          : asset.rights.licenseType,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message ?? 'Unable to update media rights.');
      return;
    }
    setFeedback(`Updated rights for "${asset.filename}" (approved: ${body.asset.rights.usageApproved ? 'Yes' : 'No'}).`);
    await loadWorkspace();
    if (selectedArticleId) await loadArticleDetail(selectedArticleId);
  };

  const filteredArticles = (workspace?.articles ?? []).filter(
    (row) => statusFilter === 'ALL' || row.article.status === statusFilter,
  );
  const nextTransitions = detail ? ALLOWED_EDITORIAL_TRANSITIONS[detail.article.status] : [];

  return (
    <div className="space-y-6">
      {/* Workspace Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#D6CEBE] bg-white px-5 py-4">
        <div className="space-y-0.5">
          <p className="text-xs text-[#57534E]">
            Tenant: {activeTenant.brand.wordmark}
            <span aria-hidden="true" className="mx-2">·</span>
            Active Role: <span className="font-mono text-[#1C1917]">{workspace?.actorRole ?? '—'}</span>
          </p>
          <p className="text-xs text-[#44403C]">
            Server-side RBAC enforces reporter vs editor gates, MediaRights clearance, and market-moving claim verification.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMode('stories')}
            className={`px-3 py-1.5 text-xs font-medium border cursor-pointer ${
              mode === 'stories' ? 'bg-[#1C1917] text-white border-[#1C1917]' : 'border-[#D6CEBE] text-[#44403C]'
            }`}
          >
            Stories &amp; Desk ({workspace?.articles.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setMode('media')}
            className={`px-3 py-1.5 text-xs font-medium border cursor-pointer ${
              mode === 'media' ? 'bg-[#1C1917] text-white border-[#1C1917]' : 'border-[#D6CEBE] text-[#44403C]'
            }`}
          >
            Media &amp; Rights ({workspace?.media.length ?? 0})
          </button>
        </div>
      </div>

      {error && (
        <div className="border border-[#9A3412]/50 bg-white px-4 py-3 text-xs text-[#9A3412] flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="border border-[#14532D]/40 bg-white px-4 py-3 text-xs text-[#14532D]">
          {feedback}
        </div>
      )}

      {loading && !workspace ? (
        <div className="h-64 bg-[#EBE6DF] animate-pulse" />
      ) : mode === 'media' ? (
        /* MEDIA LIBRARY & RIGHTS MANAGER */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleCreateUploadAndRegister} className="lg:col-span-5 border border-[#D6CEBE] bg-white p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E5E0D8] pb-3">
              <ImageIcon className="w-4 h-4 text-[#1E3A5F]" />
              <h3 className="font-editorial text-xl font-semibold text-[#1C1917]">
                Upload Session &amp; Rights Intake
              </h3>
            </div>
            <label className="block text-xs text-[#57534E]">
              Filename
              <input
                type="text"
                required
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                className="mt-1 w-full border border-[#D6CEBE] px-3 py-2 text-sm bg-[#FBF9F5]"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-[#57534E]">
                MIME Type
                <select
                  value={uploadMime}
                  onChange={(e) => setUploadMime(e.target.value as typeof uploadMime)}
                  className="mt-1 w-full border border-[#D6CEBE] px-2 py-2 text-xs bg-[#FBF9F5]"
                >
                  <option value="image/jpeg">image/jpeg</option>
                  <option value="image/png">image/png</option>
                  <option value="image/webp">image/webp</option>
                  <option value="image/avif">image/avif</option>
                </select>
              </label>
              <label className="block text-xs text-[#57534E]">
                License Type
                <select
                  value={uploadLicense}
                  onChange={(e) => setUploadLicense(e.target.value as MediaLicenseType)}
                  className="mt-1 w-full border border-[#D6CEBE] px-2 py-2 text-xs bg-[#FBF9F5]"
                >
                  {LICENSE_TYPES.map((lt) => (
                    <option key={lt} value={lt}>{lt}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs text-[#57534E]">
              Credit Line
              <input
                type="text"
                required
                value={uploadCredit}
                onChange={(e) => setUploadCredit(e.target.value)}
                placeholder="e.g. Reuters / Bureau Archive"
                className="mt-1 w-full border border-[#D6CEBE] px-3 py-2 text-sm bg-[#FBF9F5]"
              />
            </label>
            <label className="block text-xs text-[#57534E]">
              Accessible Alt Text
              <input
                type="text"
                required
                value={uploadAlt}
                onChange={(e) => setUploadAlt(e.target.value)}
                placeholder="Describe subject matter for readers & screen readers"
                className="mt-1 w-full border border-[#D6CEBE] px-3 py-2 text-sm bg-[#FBF9F5]"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-[#44403C]">
              <input
                type="checkbox"
                checked={uploadApproved}
                onChange={(e) => setUploadApproved(e.target.checked)}
              />
              Rights cleared &amp; approved for publication
            </label>
            <button
              type="submit"
              className="w-full py-2 text-xs font-medium bg-[#1E3A5F] text-white hover:bg-[#172B47] cursor-pointer"
            >
              Initialize Upload Session &amp; Register Asset
            </button>
            {lastSession && (
              <div className="border-t border-[#E5E0D8] pt-3 text-[11px] text-[#57534E] font-mono space-y-1">
                <p>Session: {lastSession.sessionId}</p>
                <p>Mode: {lastSession.storageMode}</p>
                <p className="break-all">Key: {lastSession.objectKey}</p>
              </div>
            )}
          </form>

          <div className="lg:col-span-7 border border-[#D6CEBE] bg-white divide-y divide-[#E5E0D8]">
            {(workspace?.media ?? []).map((asset) => (
              <div key={asset.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-medium text-[#1C1917] break-all">{asset.filename}</p>
                  <p className="text-xs text-[#57534E]">
                    License: {asset.rights.licenseType}
                    <span aria-hidden="true" className="mx-2">·</span>
                    Credit: {asset.rights.creditLine || 'MISSING'}
                  </p>
                  <p className="text-xs text-[#44403C]">
                    Alt: {asset.rights.altText || 'MISSING'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleMediaApproval(asset)}
                  className={`px-3 py-1.5 text-xs font-medium border shrink-0 cursor-pointer ${
                    asset.rights.usageApproved
                      ? 'border-[#14532D] text-[#14532D] bg-[#FBF9F5]'
                      : 'border-[#9A3412] text-[#9A3412] bg-white'
                  }`}
                >
                  {asset.rights.usageApproved ? 'Approved (Revoke)' : 'Blocked (Approve)'}
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* STORIES, BLOCK EDITOR, REVISIONS, CLAIMS & CORRECTIONS */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Rail: Article Queue */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-[#D6CEBE] bg-white px-2.5 py-1.5 text-xs text-[#1C1917]"
              >
                <option value="ALL">All Statuses</option>
                {(['IDEA', 'DRAFT', 'SUBMITTED', 'FACT_CHECK', 'EDITOR_REVIEW', 'APPROVED', 'PUBLISHED', 'CORRECTED', 'RETRACTED'] as EditorialStatus[]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowNewDraft((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium bg-[#1E3A5F] text-white hover:bg-[#172B47] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Draft
              </button>
            </div>

            {showNewDraft && (
              <form onSubmit={handleCreateDraft} className="border border-[#D6CEBE] bg-white p-4 space-y-3">
                <p className="text-xs font-semibold text-[#1C1917]">New Story Pitch / Draft</p>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Headline"
                  className="w-full border border-[#D6CEBE] px-2.5 py-1.5 text-xs bg-[#FBF9F5]"
                />
                <textarea
                  required
                  minLength={8}
                  rows={2}
                  value={newDeck}
                  onChange={(e) => setNewDeck(e.target.value)}
                  placeholder="Summary deck"
                  className="w-full border border-[#D6CEBE] px-2.5 py-1.5 text-xs bg-[#FBF9F5]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newInitialStatus}
                    onChange={(e) => setNewInitialStatus(e.target.value as 'IDEA' | 'DRAFT')}
                    className="border border-[#D6CEBE] px-1.5 py-1 text-[11px] bg-[#FBF9F5]"
                  >
                    <option value="IDEA">IDEA</option>
                    <option value="DRAFT">DRAFT</option>
                  </select>
                  <select
                    value={newRisk}
                    onChange={(e) => setNewRisk(e.target.value as RiskClassification)}
                    className="border border-[#D6CEBE] px-1.5 py-1 text-[11px] bg-[#FBF9F5]"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MARKET_MOVING">MARKET_MOVING</option>
                  </select>
                  <select
                    value={newContentType}
                    onChange={(e) => setNewContentType(e.target.value as ContentTypeLabel)}
                    className="border border-[#D6CEBE] px-1.5 py-1 text-[11px] bg-[#FBF9F5]"
                  >
                    <option value="ORIGINAL">ORIGINAL</option>
                    <option value="ANALYSIS">ANALYSIS</option>
                    <option value="OPINION">OPINION</option>
                    <option value="DATA_BULLETIN">DATA_BULLETIN</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={newConflict}
                  onChange={(e) => setNewConflict(e.target.value)}
                  placeholder="Conflict-of-interest disclosure"
                  className="w-full border border-[#D6CEBE] px-2.5 py-1.5 text-xs bg-[#FBF9F5]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewDraft(false)}
                    className="px-3 py-1 text-xs border border-[#D6CEBE] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 text-xs bg-[#1C1917] text-white cursor-pointer"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}

            <div className="border border-[#D6CEBE] bg-white divide-y divide-[#E5E0D8]">
              {filteredArticles.map((row) => (
                <button
                  key={row.article.id}
                  type="button"
                  onClick={() => setSelectedArticleId(row.article.id)}
                  className={`w-full text-left p-4 space-y-1 transition-colors cursor-pointer ${
                    selectedArticleId === row.article.id ? 'bg-[#F7F4EE]' : 'hover:bg-[#FBF9F5]'
                  }`}
                >
                  <p className="text-[11px] text-[#57534E]">
                    {row.article.status}
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    {row.article.riskLevel}
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    v{row.currentVersion}
                  </p>
                  <p className="text-sm font-medium text-[#1C1917] leading-snug">
                    {row.article.title}
                  </p>
                  <p className="text-[11px] text-[#57534E]">
                    Claims: {row.claimCounts.verified}/{row.claimCounts.total} verified
                    {row.correctionCount > 0 ? ` · ${row.correctionCount} notice(s)` : ''}
                  </p>
                </button>
              ))}
            </div>
          </aside>

          {/* Right Workspace Pane */}
          <div className="lg:col-span-8">
            {!detail ? (
              <div className="border border-[#D6CEBE] bg-white p-10 text-center text-sm text-[#57534E]">
                Select a story from the queue to edit, verify claims, inspect revisions, or issue corrections.
              </div>
            ) : (
              <div className="border border-[#D6CEBE] bg-white p-6 space-y-6">
                {/* Lifecycle Transition Bar */}
                <div className="border-b border-[#E5E0D8] pb-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[#57534E]">
                      Status: <strong className="text-[#1C1917]">{detail.article.status}</strong>
                      <span aria-hidden="true" className="mx-2">·</span>
                      Verification: <strong className="text-[#1C1917]">{detail.article.verificationStatus}</strong>
                      <span aria-hidden="true" className="mx-2">·</span>
                      Revision: <span className="font-mono">v{detail.currentVersion}</span>
                    </p>
                    <p className="text-[11px] text-[#57534E]">ID: {detail.article.id}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-[#57534E] mr-1">Move to:</span>
                    {nextTransitions.length === 0 ? (
                      <span className="text-[11px] text-[#78716C]">Terminal state (ARCHIVED)</span>
                    ) : (
                      nextTransitions.map((next) => (
                        <button
                          key={next}
                          type="button"
                          onClick={() => handleTransition(next)}
                          className={`px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                            next === 'PUBLISHED'
                              ? 'border-[#14532D] text-[#14532D] hover:bg-[#14532D] hover:text-white'
                              : next === 'RETRACTED'
                                ? 'border-[#9A3412] text-[#9A3412] hover:bg-[#9A3412] hover:text-white'
                                : 'border-[#D6CEBE] text-[#1C1917] hover:bg-[#F7F4EE]'
                          }`}
                        >
                          {next}
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {/* Editor Sub-Tabs */}
                <div className="flex flex-wrap items-center gap-1 p-1 border border-[#D6CEBE] bg-[#FBF9F5] w-fit">
                  {(
                    [
                      ['editor', 'Block Editor', FileText],
                      ['revisions', `Revisions (${revisions.length})`, History],
                      ['claims', `Claims (${detail.claims.length})`, ShieldCheck],
                      ['corrections', `Notices (${detail.corrections.length})`, AlertTriangle],
                    ] as [EditorSubTab, string, typeof FileText][]
                  ).map(([tab, label, Icon]) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setSubTab(tab)}
                      className={`px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                        subTab === tab ? 'bg-[#1C1917] text-white' : 'text-[#44403C]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                {subTab === 'editor' && (
                  <div className="space-y-4">
                    <label className="block text-xs text-[#57534E]">
                      Headline
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="mt-1 w-full border border-[#D6CEBE] px-3 py-2 text-base font-editorial font-semibold bg-[#FBF9F5]"
                      />
                    </label>
                    <label className="block text-xs text-[#57534E]">
                      Deck / Standfirst
                      <textarea
                        rows={2}
                        value={deck}
                        onChange={(e) => setDeck(e.target.value)}
                        className="mt-1 w-full border border-[#D6CEBE] px-3 py-2 text-sm bg-[#FBF9F5]"
                      />
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block text-xs text-[#57534E]">
                        Desk Category
                        <select
                          value={categorySlug}
                          onChange={(e) => setCategorySlug(e.target.value)}
                          className="mt-1 w-full border border-[#D6CEBE] px-2 py-2 text-xs bg-[#FBF9F5]"
                        >
                          {activeTenant.categories.map((c) => (
                            <option key={c.id} value={c.slug}>{c.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs text-[#57534E]">
                        Content Label
                        <select
                          value={contentType}
                          onChange={(e) => setContentType(e.target.value as ContentTypeLabel)}
                          className="mt-1 w-full border border-[#D6CEBE] px-2 py-2 text-xs bg-[#FBF9F5]"
                        >
                          {(['ORIGINAL', 'ANALYSIS', 'OPINION', 'PRESS_RELEASE', 'SPONSORED', 'DATA_BULLETIN'] as ContentTypeLabel[]).map((ct) => (
                            <option key={ct} value={ct}>{ct}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs text-[#57534E]">
                        Risk Level
                        <select
                          value={riskLevel}
                          onChange={(e) => setRiskLevel(e.target.value as RiskClassification)}
                          className="mt-1 w-full border border-[#D6CEBE] px-2 py-2 text-xs bg-[#FBF9F5]"
                        >
                          {(['LOW', 'MEDIUM', 'HIGH', 'MARKET_MOVING'] as RiskClassification[]).map((rk) => (
                            <option key={rk} value={rk}>{rk}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="block text-xs text-[#57534E]">
                      Conflict-of-Interest Disclosure (required by Business Pilot policy)
                      <input
                        type="text"
                        value={conflictDisclosure}
                        onChange={(e) => setConflictDisclosure(e.target.value)}
                        className="mt-1 w-full border border-[#D6CEBE] px-3 py-2 text-xs bg-[#FBF9F5]"
                      />
                    </label>

                    {/* Structured Blocks */}
                    <div className="space-y-3 border-t border-[#E5E0D8] pt-4">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-[#1C1917]">Content Blocks ({blocks.length})</p>
                        <button
                          type="button"
                          onClick={() =>
                            setBlocks((prev) => [
                              ...prev,
                              { id: `blk_new_${Date.now()}`, type: 'paragraph', content: '' },
                            ])
                          }
                          className="text-xs text-[#1E3A5F] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Block
                        </button>
                      </div>
                      {blocks.map((block, idx) => (
                        <div key={block.id} className="border border-[#E5E0D8] bg-[#FBF9F5] p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <select
                              value={block.type}
                              onChange={(e) =>
                                setBlocks((prev) =>
                                  prev.map((b, i) =>
                                    i === idx ? { ...b, type: e.target.value as ArticleBlockType } : b,
                                  ),
                                )
                              }
                              className="border border-[#D6CEBE] bg-white px-2 py-1 text-[11px]"
                            >
                              {BLOCK_TYPES.map((bt) => (
                                <option key={bt} value={bt}>{bt}</option>
                              ))}
                            </select>
                            {blocks.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setBlocks((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-[#9A3412] cursor-pointer"
                                aria-label="Remove block"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={2}
                            value={block.content}
                            onChange={(e) =>
                              setBlocks((prev) =>
                                prev.map((b, i) => (i === idx ? { ...b, content: e.target.value } : b)),
                              )
                            }
                            className="w-full border border-[#D6CEBE] bg-white px-2.5 py-1.5 text-sm"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Attached Media Selection */}
                    <div className="border-t border-[#E5E0D8] pt-4 space-y-2">
                      <p className="text-xs font-medium text-[#1C1917]">Attached Media Assets (Rights Checked on Publish)</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(workspace?.media ?? []).map((asset) => {
                          const checked = attachedMediaIds.includes(asset.id);
                          return (
                            <label key={asset.id} className="flex items-start gap-2 border border-[#E5E0D8] p-2.5 text-xs bg-[#FBF9F5]">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setAttachedMediaIds((prev) =>
                                    e.target.checked
                                      ? [...prev, asset.id]
                                      : prev.filter((id) => id !== asset.id),
                                  );
                                }}
                              />
                              <span className="min-w-0">
                                <span className="block font-medium text-[#1C1917] break-all">{asset.filename}</span>
                                <span className={asset.rights.usageApproved ? 'text-[#14532D]' : 'text-[#9A3412]'}>
                                  {asset.rights.licenseType} · {asset.rights.usageApproved ? 'Approved' : 'Blocked'}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-[#E5E0D8]">
                      <input
                        type="text"
                        value={revSummary}
                        onChange={(e) => setRevSummary(e.target.value)}
                        placeholder="Revision note (e.g. Updated quote attribution)"
                        className="flex-1 border border-[#D6CEBE] px-3 py-2 text-xs bg-[#FBF9F5]"
                      />
                      <button
                        type="button"
                        onClick={handleSaveRevision}
                        className="px-5 py-2 text-xs font-medium bg-[#1E3A5F] text-white hover:bg-[#172B47] cursor-pointer"
                      >
                        Save New Revision
                      </button>
                    </div>
                  </div>
                )}

                {subTab === 'revisions' && (
                  <div className="divide-y divide-[#E5E0D8] border border-[#E5E0D8]">
                    {revisions.map((rev) => (
                      <div key={rev.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-[#1C1917]">
                            v{rev.version} — {rev.summary}
                            {rev.restoredFromVersion ? ` (from v${rev.restoredFromVersion})` : ''}
                          </p>
                          <p className="text-xs text-[#57534E]">
                            {rev.authorName} · {rev.createdAt.slice(0, 19).replace('T', ' ')} UTC
                          </p>
                        </div>
                        {rev.version !== detail.currentVersion && (
                          <button
                            type="button"
                            onClick={() => handleRestoreRevision(rev.version)}
                            className="px-3 py-1.5 text-xs border border-[#D6CEBE] hover:bg-[#F7F4EE] flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Restore as New Head
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {subTab === 'claims' && (
                  <div className="space-y-5">
                    <div className="divide-y divide-[#E5E0D8] border border-[#E5E0D8]">
                      {detail.claims.length === 0 ? (
                        <p className="p-4 text-xs text-[#57534E]">
                          No claims attached yet. HIGH and MARKET_MOVING stories require at least one VERIFIED claim before publishing.
                        </p>
                      ) : (
                        detail.claims.map((claim) => (
                          <div key={claim.id} className="p-4 space-y-2">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <p className="text-sm text-[#1C1917] font-medium">{claim.claimText}</p>
                              <select
                                value={claim.status}
                                onChange={(e) => handleUpdateClaim(claim.id, e.target.value as VerificationStatus)}
                                className="border border-[#D6CEBE] bg-[#FBF9F5] px-2 py-1 text-[11px] shrink-0"
                              >
                                {VERIFICATION_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            </div>
                            <p className="text-xs text-[#57534E]">
                              Source: {claim.sourceTitle} · {claim.sourceUrl}
                            </p>
                            {claim.evidenceNote && (
                              <p className="text-xs text-[#44403C]">{claim.evidenceNote}</p>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handleAddClaim} className="border border-[#D6CEBE] bg-[#FBF9F5] p-4 space-y-3">
                      <p className="text-xs font-semibold text-[#1C1917]">Attach Claim &amp; Source Evidence</p>
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={claimText}
                        onChange={(e) => setClaimText(e.target.value)}
                        placeholder="Factual claim requiring verification"
                        className="w-full border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          required
                          value={claimSourceTitle}
                          onChange={(e) => setClaimSourceTitle(e.target.value)}
                          placeholder="Source document title"
                          className="border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs"
                        />
                        <input
                          type="url"
                          required
                          value={claimSourceUrl}
                          onChange={(e) => setClaimSourceUrl(e.target.value)}
                          placeholder="https://..."
                          className="border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                      <input
                        type="text"
                        value={claimNote}
                        onChange={(e) => setClaimNote(e.target.value)}
                        placeholder="Verification note / filing section reference"
                        className="w-full border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-4 py-1.5 text-xs font-medium bg-[#1C1917] text-white cursor-pointer"
                      >
                        Add Claim Record
                      </button>
                    </form>
                  </div>
                )}

                {subTab === 'corrections' && (
                  <div className="space-y-5">
                    <div className="divide-y divide-[#E5E0D8] border border-[#E5E0D8]">
                      {detail.corrections.length === 0 ? (
                        <p className="p-4 text-xs text-[#57534E]">No public correction or retraction notices issued for this article.</p>
                      ) : (
                        detail.corrections.map((c) => (
                          <div key={c.id} className="p-4 space-y-1">
                            <p className="text-xs font-semibold text-[#9A3412]">
                              {c.type} · {c.issuedAt.slice(0, 19).replace('T', ' ')} UTC
                            </p>
                            <p className="text-sm text-[#1C1917]">{c.publicSummary}</p>
                            <p className="text-xs text-[#57534E]">Reason: {c.reason} · Issued by {c.issuedByName}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handleIssueCorrection} className="border border-[#D6CEBE] bg-[#FBF9F5] p-4 space-y-3">
                      <p className="text-xs font-semibold text-[#1C1917]">Issue Public Notice</p>
                      <select
                        value={corrType}
                        onChange={(e) => setCorrType(e.target.value as CorrectionNoticeType)}
                        className="border border-[#D6CEBE] bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="CLARIFICATION">CLARIFICATION</option>
                        <option value="UPDATE">UPDATE</option>
                        <option value="CORRECTION">CORRECTION (transitions status to CORRECTED)</option>
                        <option value="RETRACTION">RETRACTION (transitions status to RETRACTED)</option>
                      </select>
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={corrSummary}
                        onChange={(e) => setCorrSummary(e.target.value)}
                        placeholder="Public reader-facing correction summary"
                        className="w-full border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={corrReason}
                        onChange={(e) => setCorrReason(e.target.value)}
                        placeholder="Editorial rationale (audit-logged)"
                        className="w-full border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={corrPrev}
                          onChange={(e) => setCorrPrev(e.target.value)}
                          placeholder="Previous wording (optional)"
                          className="border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={corrNext}
                          onChange={(e) => setCorrNext(e.target.value)}
                          placeholder="Corrected wording (optional)"
                          className="border border-[#D6CEBE] bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-1.5 text-xs font-medium bg-[#9A3412] text-white cursor-pointer"
                      >
                        Publish Transparent Notice
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
