import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  Crown,
  Hand,
  Layers,
  Link2,
  LogOut,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Undo2,
  UserCheck,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react';
import { useI18n, type Translate } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { backend } from '../lib/backendIndex';
import { errorCode } from '../lib/errors';
import type {
  ActivityItem,
  Announcement,
  KhatmaDetail,
  KhatmaPart,
  Lang,
  Member,
  PartDescriptor,
  UpdateKhatmaPatch,
  Visibility,
} from '../lib/types';
import {
  cn,
  fmtDate,
  fmtNum,
  fmtRelative,
  pct,
  pluralDaysLabel,
  pluralPagesLabel,
} from '../lib/format';
import {
  expectedEndDate,
  khatmaDayInfo,
  normalizeArabic,
  partLabel,
  partPages,
  partsForDay,
} from '../lib/quran';
import { copyText, useAsync } from '../lib/hooks';
import {
  Avatar,
  EmptyState,
  ProgressBar,
  ProgressRing,
  SectionTitle,
  Skeleton,
  StatusPill,
  TypePill,
  modeLabel,
} from '../components/ui/Basics';
import { Button } from '../components/ui/Button';
import { ConfirmDialog, Modal } from '../components/ui/Modal';

type PartFilter = 'all' | 'unassigned' | 'mine' | 'open' | 'completed';

const PAGE_SIZE = 30;

/* ───────────────────────── activity helpers ───────────────────────── */

function toPartDescriptor(raw: unknown): PartDescriptor | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.partIndex !== 'number' || typeof p.kind !== 'string') return null;
  return {
    partIndex: p.partIndex as number,
    kind: p.kind as PartDescriptor['kind'],
    juzNumber: (p.juzNumber as number | null | undefined) ?? null,
    hizbNumber: (p.hizbNumber as number | null | undefined) ?? null,
    surahNumber: (p.surahNumber as number | null | undefined) ?? null,
    dayNumber: (p.dayNumber as number | null | undefined) ?? null,
    startPage: Number(p.startPage ?? 1),
    endPage: Number(p.endPage ?? 1),
  };
}

function describeActivity(a: ActivityItem, t: Translate, lang: Lang): string {
  const key = `act.${a.type}`;
  const d = a.data || {};
  const part = toPartDescriptor(d.part);
  const text = t(key, {
    actor: a.actorName || '',
    part: part ? partLabel(part, lang, t) : '',
    assignee: String(d.assigneeName ?? ''),
    member: String(d.memberName ?? d.name ?? ''),
    newOwner: String(d.newOwnerName ?? ''),
  });
  return text === key ? a.type : text;
}

function activityIcon(type: string) {
  switch (type) {
    case 'khatma_created':
      return Sparkles;
    case 'khatma_updated':
      return Pencil;
    case 'member_joined':
      return UserPlus;
    case 'member_left':
    case 'member_removed':
      return UserMinus;
    case 'part_claimed':
      return Hand;
    case 'part_released':
    case 'part_uncompleted':
      return Undo2;
    case 'part_assigned':
      return UserCheck;
    case 'part_completed':
      return CheckCircle2;
    case 'announcement_posted':
      return Megaphone;
    case 'khatma_completed':
      return Sparkles;
    case 'ownership_transferred':
      return Crown;
    default:
      return Clock;
  }
}

/* ───────────────────────── page ───────────────────────── */

export default function KhatmaDetailPage() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const params = useParams();
  const id = params.id || '';
  const meId = user?.id || '';

  const { data: detail, loading, error, reload, setData } = useAsync<KhatmaDetail>(
    () => backend.khatmas.detail(id),
    [id, meId]
  );

  const khatma = detail?.khatma;

  useEffect(() => {
    document.title = khatma ? `${khatma.title} · ${t('common.appName')}` : `${t('khatmas.title')} · ${t('common.appName')}`;
  }, [khatma, t]);

  const isGroup = khatma?.type === 'group';
  const isMember = !!detail?.isMember;

  /* side data: activity + announcements */
  const {
    data: activity,
    loading: actLoading,
    error: actError,
    reload: reloadActivity,
  } = useAsync<ActivityItem[]>(() => backend.khatmas.activity(id), [id], { enabled: !!detail });
  const {
    data: announcements,
    reload: reloadAnnouncements,
  } = useAsync<Announcement[]>(() => backend.khatmas.announcements(id), [id], { enabled: !!detail && isGroup });

  const refreshSide = () => {
    reloadActivity();
    if (isGroup) reloadAnnouncements();
  };

  // Realtime: refresh whenever anything changes in this khatma.
  useEffect(() => {
    if (!id) return;
    const unsub = backend.realtime.subscribeKhatma(id, () => {
      reload();
      reloadActivity();
      reloadAnnouncements();
    });
    return unsub;
  }, [id, reload, reloadActivity, reloadAnnouncements]);

  // Refresh side data when the khatma's updated signature changes (real-time fallback).
  const partsDoneCount = detail ? detail.parts.filter((p) => p.completedAt).length : 0;
  const membersCount = detail ? detail.members.length : 0;
  useEffect(() => {
    if (!detail) return;
    reloadActivity();
    if (detail.khatma.type === 'group') reloadAnnouncements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partsDoneCount, membersCount, detail?.khatma.completedAt, detail?.khatma.ownerId]);

  /* part filters */
  const [filter, setFilter] = useState<PartFilter>('all');
  const [partSearch, setPartSearch] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [filter, partSearch]);

  /* mutations */
  const [pendingPart, setPendingPart] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [bigBusy, setBigBusy] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [memberToTransfer, setMemberToTransfer] = useState<Member | null>(null);

  /* edit form */
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editVisibility, setEditVisibility] = useState<Visibility>('private');
  const [editStartDate, setEditStartDate] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  /* announcements */
  const [annText, setAnnText] = useState('');
  const [postingAnn, setPostingAnn] = useState(false);
  const [deletingAnnId, setDeletingAnnId] = useState<string | null>(null);

  const runPart = async (partId: string, fn: () => Promise<KhatmaDetail>, okMsg: string) => {
    if (pendingPart) return;
    setPendingPart(partId);
    try {
      const next = await fn();
      setData(next);
      toast.success(okMsg);
      refreshSide();
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
      reload();
    } finally {
      setPendingPart(null);
    }
  };

  if (loading && !detail) {
    return (
      <div className="page-enter space-y-5">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-56 !rounded-3xl" />
        <div className="grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-48 !rounded-2xl" />
          <Skeleton className="h-48 !rounded-2xl" />
        </div>
        <Skeleton className="h-96 !rounded-2xl" />
      </div>
    );
  }

  if (error && !detail) {
    return (
      <div className="card page-enter">
        <EmptyState
          icon={<BookOpen className="h-7 w-7" />}
          title={t('khatma.notFound')}
          action={
            <>
              <Link
                to="/khatmas"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
              >
                <ArrowRight className="h-4 w-4 ltr:rotate-180" /> {t('khatma.backToKhatmas')}
              </Link>
              <Button variant="secondary" onClick={reload} icon={<RefreshCw className="h-4 w-4" />}>
                {t('common.retry')}
              </Button>
            </>
          }
        />
      </div>
    );
  }

  if (!detail || !khatma) return null;

  const info = khatmaDayInfo(khatma);
  const total = detail.parts.length;
  const doneParts = detail.parts.filter((p) => !!p.completedAt);
  const doneCount = doneParts.length;
  const progress = pct(doneCount, total);
  const memberName = (uid: string | null | undefined) => {
    if (!uid) return '';
    if (uid === meId) return t('common.you');
    return detail.members.find((m) => m.userId === uid)?.name || '—';
  };
  /** Full name of a member, even when it is the current user (used for claimed-by labels). */
  const memberFullName = (uid: string | null | undefined) => {
    if (!uid) return '';
    return detail.members.find((m) => m.userId === uid)?.name || memberName(uid);
  };
  const assignedOpen = detail.parts.filter((p) => !p.completedAt && !!p.assignedTo).length;
  const unassignedCount = detail.parts.filter((p) => !p.completedAt && !p.assignedTo).length;
  const startDate = fmtDate(khatma.startDate, lang, { year: 'numeric' });
  const endDate = fmtDate(expectedEndDate(khatma.startDate, khatma.durationDays), lang, { year: 'numeric' });

  const bannerText =
    info.status === 'completed'
      ? isGroup
        ? t('detail.completedGroupMsg')
        : t('detail.completedMsg')
      : info.status === 'ended'
        ? t('detail.endedMsg')
        : info.status === 'upcoming'
          ? info.day === 0
            ? t('detail.upcomingMsgToday')
            : info.day === -1
              ? t('detail.upcomingMsgOne')
              : t('detail.upcomingMsg', { n: fmtNum(Math.max(1, 1 - info.day), lang) })
          : null;

  const todayParts = info.status === 'active' ? partsForDay(detail.parts, khatma.durationDays, info.day) : [];
  const todayDone = todayParts.filter((p) => !!p.completedAt).length;
  const todayPages = todayParts.reduce((sum, p) => sum + partPages(p), 0);
  const todayRemainingPages = todayParts.filter((p) => !p.completedAt).reduce((sum, p) => sum + partPages(p), 0);

  /* ── sharing ── */
  const shareText = t('detail.shareText', {
    title: khatma.title,
    done: fmtNum(doneCount, lang),
    total: fmtNum(total, lang),
    pct: fmtNum(progress, lang),
  });

  const shareProgress = async () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: khatma.title, text: shareText, url: window.location.href });
        return;
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
    }
    const ok = await copyText(shareText);
    if (ok) toast.success(t('common.copied'));
    else toast.error(t('common.error'));
  };

  /* ── membership ── */
  const joinPublic = async () => {
    if (joining) return;
    setJoining(true);
    try {
      const joinedId = await backend.khatmas.joinPublic(khatma.id);
      toast.success(t('detail.joinSuccess'));
      if (joinedId !== khatma.id) navigate(`/khatmas/${joinedId}`, { replace: true });
      else reload();
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
      reload();
    } finally {
      setJoining(false);
    }
  };

  const doLeave = async () => {
    setBigBusy(true);
    try {
      await backend.khatmas.leave(khatma.id);
      toast.success(t('detail.leaveSuccess'));
      navigate('/khatmas');
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
      setLeaveOpen(false);
    } finally {
      setBigBusy(false);
    }
  };

  const doDelete = async () => {
    setBigBusy(true);
    try {
      await backend.khatmas.remove(khatma.id);
      toast.success(t('detail.deleteSuccess'));
      navigate('/khatmas');
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
      setDeleteOpen(false);
    } finally {
      setBigBusy(false);
    }
  };

  const doRemoveMember = async () => {
    if (!memberToRemove) return;
    setBigBusy(true);
    try {
      const next = await backend.khatmas.removeMember(khatma.id, memberToRemove.userId);
      setData(next);
      toast.success(t('detail.removeMemberSuccess'));
      setMemberToRemove(null);
      refreshSide();
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
    } finally {
      setBigBusy(false);
    }
  };

  const doTransfer = async () => {
    if (!memberToTransfer) return;
    setBigBusy(true);
    try {
      const next = await backend.khatmas.transferOwnership(khatma.id, memberToTransfer.userId);
      setData(next);
      toast.success(t('detail.transferSuccess'));
      setMemberToTransfer(null);
      refreshSide();
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
    } finally {
      setBigBusy(false);
    }
  };

  /* ── edit ── */
  const openEdit = () => {
    setEditTitle(khatma.title);
    setEditDescription(khatma.description);
    setEditVisibility(khatma.visibility);
    setEditStartDate(khatma.startDate);
    setEditError(null);
    setEditOpen(true);
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    const title = editTitle.trim();
    if (title.length < 3) {
      setEditError(t('error.invalid_title'));
      return;
    }
    const patch: UpdateKhatmaPatch = {};
    if (title !== khatma.title) patch.title = title;
    if (editDescription.trim() !== khatma.description) patch.description = editDescription.trim();
    if (isGroup && editVisibility !== khatma.visibility) patch.visibility = editVisibility;
    if (editStartDate && editStartDate !== khatma.startDate) patch.startDate = editStartDate;
    if (Object.keys(patch).length === 0) {
      setEditOpen(false);
      return;
    }
    setBigBusy(true);
    try {
      const next = await backend.khatmas.update(khatma.id, patch);
      setData(next);
      toast.success(t('detail.editSuccess'));
      setEditOpen(false);
      refreshSide();
    } catch (err) {
      const code = errorCode(err);
      setEditError(t(`error.${code}`));
    } finally {
      setBigBusy(false);
    }
  };

  /* ── invite ── */
  const inviteUrl = `${window.location.origin}/join/${khatma.inviteCode}`;
  const copyInviteLink = async () => {
    const ok = await copyText(inviteUrl);
    if (ok) toast.success(t('detail.linkCopied'));
    else toast.error(t('common.error'));
  };
  const copyInviteCode = async () => {
    const ok = await copyText(khatma.inviteCode);
    if (ok) toast.success(t('detail.codeCopied'));
    else toast.error(t('common.error'));
  };
  const shareInvite = async () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: khatma.title, text: khatma.description || khatma.title, url: inviteUrl });
        return;
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
    }
    await copyInviteLink();
  };

  /* ── announcements ── */
  const submitAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = annText.trim();
    if (!body || postingAnn) return;
    setPostingAnn(true);
    try {
      await backend.khatmas.postAnnouncement(khatma.id, body);
      setAnnText('');
      toast.success(t('detail.announcementPosted'));
      reloadAnnouncements();
      reloadActivity();
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
    } finally {
      setPostingAnn(false);
    }
  };

  const deleteAnnouncement = async (annId: string) => {
    if (deletingAnnId) return;
    setDeletingAnnId(annId);
    try {
      await backend.khatmas.deleteAnnouncement(annId);
      toast.info(t('detail.announcementDeleted'));
      reloadAnnouncements();
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
    } finally {
      setDeletingAnnId(null);
    }
  };

  /* ── parts list filtering ── */
  const FILTERS: Array<{ id: PartFilter; key: string }> = [
    { id: 'all', key: 'detail.filterAll' },
    ...(isGroup
      ? ([
          { id: 'unassigned', key: 'detail.filterUnassigned' },
          { id: 'mine', key: 'detail.filterMine' },
        ] as Array<{ id: PartFilter; key: string }>)
      : []),
    { id: 'open', key: 'detail.filterOpen' },
    { id: 'completed', key: 'detail.filterCompleted' },
  ];

  const matchesFilter = (p: KhatmaPart, f: PartFilter): boolean => {
    switch (f) {
      case 'unassigned':
        return !p.completedAt && !p.assignedTo;
      case 'mine':
        return p.assignedTo === meId;
      case 'open':
        return !p.completedAt;
      case 'completed':
        return !!p.completedAt;
      default:
        return true;
    }
  };

  const searchNorm = normalizeArabic(partSearch);
  const matchesSearch = (p: KhatmaPart): boolean => {
    if (!partSearch.trim()) return true;
    const hay = normalizeArabic(
      `${partLabel(p, lang, t)} ${p.partIndex} ${p.startPage} ${p.endPage} ${memberName(p.assignedTo)} ${memberName(p.completedBy)}`
    );
    return hay.includes(searchNorm);
  };

  const filterCounts = Object.fromEntries(
    FILTERS.map((f) => [f.id, detail.parts.filter((p) => matchesFilter(p, f.id)).length])
  ) as Record<PartFilter, number>;

  const visibleParts = detail.parts.filter((p) => matchesFilter(p, filter) && matchesSearch(p)).slice(0, visible);
  const totalMatching = detail.parts.filter((p) => matchesFilter(p, filter) && matchesSearch(p)).length;

  const groupOpen = (userId: string) =>
    detail.parts.filter((p) => p.assignedTo === userId && !p.completedAt).length;
  const groupDone = (userId: string) => detail.parts.filter((p) => p.completedBy === userId).length;

  const readLink = (part: KhatmaPart) => `/quran/page/${part.startPage}?from=khatma&khatmaId=${khatma.id}`;

  const renderPartActions = (part: KhatmaPart) => {
    const isDone = !!part.completedAt;
    const isMine = part.assignedTo === meId;
    const busy = pendingPart === part.id;
    const anyBusy = pendingPart !== null;
    const canUndo = isDone && isMember && (detail.isOwner || part.completedBy === meId || part.assignedTo === meId);
    const assignSelect = isGroup && detail.isOwner && !isDone && (
      <select
        value={part.assignedTo || ''}
        disabled={busy || anyBusy}
        aria-label={t('detail.assignTo')}
        onChange={(e) => {
          const v = e.target.value || null;
          void runPart(
            part.id,
            () => backend.khatmas.assignPart(part.id, v),
            v ? t('detail.assignSuccess') : t('detail.unassignSuccess')
          );
        }}
        className="input-base !h-10 !w-auto max-w-[170px] !py-0 !text-[13px] font-semibold"
      >
        <option value="">{t('detail.unassigned')}</option>
        {detail.members.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.userId === meId ? `${m.name} (${t('common.you')})` : m.name}
          </option>
        ))}
      </select>
    );

    if (isDone) {
      return (
        <>
          {isMember && (
            <Link
              to={readLink(part)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold text-ink/80 transition-colors hover:border-brand/40 hover:text-brand"
            >
              <BookOpen className="h-3.5 w-3.5" /> {t('detail.openPart')}
            </Link>
          )}
          {canUndo && (
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              disabled={anyBusy}
              onClick={() => void runPart(part.id, () => backend.khatmas.uncompletePart(part.id), t('detail.uncompleteSuccess'))}
              icon={<Undo2 className="h-3.5 w-3.5" />}
            >
              {t('detail.undo')}
            </Button>
          )}
        </>
      );
    }

    if (!isMember) return null;

    if (!isGroup) {
      return (
        <>
          <Link
            to={readLink(part)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
          >
            <BookOpen className="h-3.5 w-3.5" /> {t('detail.readNow')}
          </Link>
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            disabled={anyBusy}
            onClick={() => void runPart(part.id, () => backend.khatmas.completePart(part.id), t('detail.completeSuccess'))}
            icon={<Check className="h-3.5 w-3.5" />}
          >
            {t('detail.markRead')}
          </Button>
        </>
      );
    }

    /* group, open part */
    if (isMine) {
      return (
        <>
          <Link
            to={readLink(part)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
          >
            <BookOpen className="h-3.5 w-3.5" /> {t('detail.readNow')}
          </Link>
          {assignSelect}
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            disabled={anyBusy}
            onClick={() => void runPart(part.id, () => backend.khatmas.completePart(part.id), t('detail.completeSuccess'))}
            icon={<Check className="h-3.5 w-3.5" />}
          >
            {t('detail.markRead')}
          </Button>
          <Button
            size="sm"
            variant="danger-ghost"
            loading={busy}
            disabled={anyBusy}
            onClick={() => void runPart(part.id, () => backend.khatmas.releasePart(part.id), t('detail.releaseSuccess'))}
          >
            {t('detail.release')}
          </Button>
        </>
      );
    }

    if (!part.assignedTo) {
      return (
        <>
          <Button
            size="sm"
            loading={busy}
            disabled={anyBusy}
            onClick={() => void runPart(part.id, () => backend.khatmas.claimPart(part.id), t('detail.claimSuccess'))}
            icon={<Hand className="h-3.5 w-3.5" />}
          >
            {t('detail.claim')}
          </Button>
          {assignSelect}
          {detail.isOwner && (
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              disabled={anyBusy}
              onClick={() => void runPart(part.id, () => backend.khatmas.completePart(part.id), t('detail.completeSuccess'))}
              icon={<Check className="h-3.5 w-3.5" />}
              title={t('detail.markRead')}
              aria-label={t('detail.markRead')}
            >
              {t('detail.markRead')}
            </Button>
          )}
        </>
      );
    }

    /* assigned to someone else */
    if (detail.isOwner) {
      return (
        <>
          {assignSelect}
          <Button
            size="sm"
            variant="ghost"
            loading={busy}
            disabled={anyBusy}
            onClick={() => void runPart(part.id, () => backend.khatmas.completePart(part.id), t('detail.completeSuccess'))}
            icon={<Check className="h-3.5 w-3.5" />}
          >
            {t('detail.markRead')}
          </Button>
        </>
      );
    }

    return null;
  };

  return (
    <div className="page-enter space-y-6">
      {/* Top row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/khatmas" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition-colors hover:text-brand">
          <ArrowRight className="h-4 w-4 ltr:rotate-180" /> {t('detail.back')}
        </Link>
        {info.status === 'active' && (
          <span className="inline-flex items-center gap-2 rounded-full border border-success/25 bg-success/[0.08] px-3 py-1 text-[11px] font-semibold text-success">
            <span className="live-dot scale-75" /> {t('detail.live')}
          </span>
        )}
      </div>

      {/* Hero */}
      <section className="forest-panel pattern-islamic relative overflow-hidden rounded-3xl p-6 shadow-lift sm:p-8">
        <div className="pointer-events-none absolute -end-20 -top-20 h-64 w-64 rounded-full bg-[#d6b060]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -start-16 h-56 w-56 rounded-full blur-3xl" style={{ background: 'rgb(var(--c-hero-accent) / 0.25)' }} />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-[#d6b060]/40 bg-[#d6b060]/15 px-2.5 py-1 text-[11px] font-semibold leading-none text-[#ecd698]">
              {info.status === 'completed' ? (
                <>✦ {t('khatma.statusCompleted')}</>
              ) : info.status === 'upcoming' ? (
                t('khatma.statusUpcoming')
              ) : info.status === 'ended' ? (
                t('khatma.statusEnded')
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <span className="live-dot scale-75" /> {t('khatma.statusActive')}
                </span>
              )}
            </span>
            <span className="rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[11px] font-semibold leading-none text-[#f6f2e8]">
              {isGroup ? t('khatma.typeGroup') : t('khatma.typePersonal')}
            </span>
            {isGroup && (
              <span className="rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[11px] font-semibold leading-none text-[#f6f2e8]">
                {khatma.visibility === 'public' ? t('khatma.visPublic') : t('khatma.visPrivate')}
              </span>
            )}
            {detail.isOwner && isGroup && (
              <span className="rounded-full border border-[#d6b060]/40 bg-[#d6b060]/15 px-2.5 py-1 text-[11px] font-semibold leading-none text-[#ecd698]">
                {t('detail.ownerBadge')}
              </span>
            )}
          </div>

          <h1 className="mt-4 font-display text-3xl font-bold leading-tight text-[#f7f2e4] sm:text-[40px]">{khatma.title}</h1>
          {khatma.description && (
            <p className="mt-2.5 max-w-2xl text-sm leading-7 text-[#f0ece2]/85">{khatma.description}</p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <MetaChip icon={<UserRound className="h-3.5 w-3.5" />} text={t('explore.ownerLine', { name: detail.ownerName })} />
            <MetaChip icon={<CalendarDays className="h-3.5 w-3.5" />} text={startDate} />
            <MetaChip icon={<Clock className="h-3.5 w-3.5" />} text={pluralDaysLabel(khatma.durationDays, lang)} />
            <MetaChip icon={<Layers className="h-3.5 w-3.5" />} text={modeLabel(khatma.divisionMode, t)} />
            {isGroup && (
              <MetaChip icon={<Users className="h-3.5 w-3.5" />} text={t('khatma.memberCount', { n: fmtNum(detail.members.length, lang) })} />
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void shareProgress()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-4 text-[13px] font-bold text-[#211603] shadow-gold transition-all hover:brightness-105"
            >
              <Share2 className="h-4 w-4" /> {t('detail.share')}
            </button>
            {detail.isOwner && isGroup && (
              <HeroGhost onClick={() => setInviteOpen(true)} icon={<Link2 className="h-4 w-4" />}>
                {t('detail.invite')}
              </HeroGhost>
            )}
            {detail.isOwner && (
              <HeroGhost onClick={openEdit} icon={<Pencil className="h-4 w-4" />}>
                {t('detail.edit')}
              </HeroGhost>
            )}
            {detail.isOwner ? (
              <HeroGhost onClick={() => setDeleteOpen(true)} icon={<Trash2 className="h-4 w-4" />} danger>
                {t('detail.delete')}
              </HeroGhost>
            ) : isGroup && isMember ? (
              <HeroGhost onClick={() => setLeaveOpen(true)} icon={<LogOut className="h-4 w-4" />} danger>
                {t('detail.leave')}
              </HeroGhost>
            ) : null}
          </div>
        </div>
      </section>

      {/* Non-member public notice */}
      {!isMember && isGroup && (
        <div className="card flex flex-col gap-4 border-gold/35 bg-gold-soft/50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold">
              <Users className="h-5 w-5" />
            </span>
            <p className="text-sm leading-7 text-ink/85">{t('detail.notMemberNotice')}</p>
          </div>
          <Button className="shrink-0" loading={joining} onClick={() => void joinPublic()} icon={<UserPlus className="h-4 w-4" />}>
            {t('detail.joinCta')}
          </Button>
        </div>
      )}

      {/* Status banner */}
      {bannerText && (
        <div
          className={cn(
            'flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm font-medium leading-relaxed sm:items-center',
            info.status === 'completed'
              ? 'border-gold/35 bg-gold-soft/60 text-ink'
              : info.status === 'upcoming'
                ? 'border-brand/25 bg-brand/[0.06] text-ink'
                : 'border-warning/35 bg-warning/[0.08] text-ink'
          )}
        >
          {info.status === 'completed' ? (
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-gold sm:mt-0" />
          ) : info.status === 'upcoming' ? (
            <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-brand sm:mt-0" />
          ) : (
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-warning sm:mt-0" />
          )}
          <span>{bannerText}</span>
        </div>
      )}

      {/* Overview + today */}
      <div className="grid items-stretch gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Overview */}
        <section className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold text-ink">{t('detail.progressTitle')}</h2>
            <TypePill type={khatma.type} visibility={khatma.visibility} />
          </div>

          <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-7">
            <ProgressRing value={progress} size={124} stroke={10} tone={info.status === 'completed' ? 'gold' : 'brand'}>
              <div className="text-center">
                <p className="num font-display text-[26px] font-bold leading-none text-ink">{fmtNum(progress, lang)}٪</p>
                <p className="mt-1 text-[10.5px] font-semibold text-muted">{t('khatma.progress')}</p>
              </div>
            </ProgressRing>

            <div className="min-w-0 flex-1 space-y-3 self-stretch">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-muted">
                  <span>{t('khatma.partOf', { done: fmtNum(doneCount, lang), total: fmtNum(total, lang) })}</span>
                  <span className="num text-ink">{fmtNum(progress, lang)}٪</span>
                </div>
                <ProgressBar
                  value={progress}
                  barClassName={info.status === 'completed' ? 'from-[#b8892f] to-[#e0bb6b]' : undefined}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {startDate} ← {endDate}
                </span>
                <span>
                  {info.status === 'completed'
                    ? t('khatma.completedOn', { date: fmtDate(khatma.completedAt || khatma.createdAt, lang, { year: 'numeric' }) })
                    : info.status === 'active'
                      ? t('khatma.dayXofY', { day: fmtNum(info.day, lang), total: fmtNum(info.total, lang) })
                      : info.status === 'upcoming'
                        ? t('khatma.startsIn', { n: fmtNum(Math.max(1, 1 - info.day), lang) })
                        : t('khatma.statusEnded')}
                </span>
              </div>
              {info.status === 'active' && (
                <p className="inline-flex items-center gap-1.5 rounded-full bg-gold-soft px-2.5 py-1 text-[11.5px] font-semibold text-gold">
                  <Clock className="h-3.5 w-3.5" />
                  {info.daysLeft <= 1
                    ? t('khatma.lastDay')
                    : info.daysLeft === 2
                      ? t('khatma.dayLeftOne')
                      : t('khatma.daysLeft', { n: fmtNum(info.daysLeft - 1, lang) })}
                </p>
              )}
            </div>
          </div>

          <div
            className={cn(
              'mt-5 grid grid-cols-2 gap-2.5 border-t border-line/70 pt-5',
              isGroup ? 'sm:grid-cols-4' : 'sm:grid-cols-4'
            )}
          >
            <MiniStat label={t('detail.statDone')} value={fmtNum(doneCount, lang)} tone="success" />
            <MiniStat
              label={t('detail.statPending')}
              value={fmtNum(isGroup ? assignedOpen : Math.max(0, total - doneCount), lang)}
              tone="brand"
            />
            {isGroup ? (
              <>
                <MiniStat label={t('detail.statUnassigned')} value={fmtNum(unassignedCount, lang)} tone="gold" />
                <MiniStat label={t('detail.statMembers')} value={fmtNum(detail.members.length, lang)} tone="muted" />
              </>
            ) : (
              <>
                <MiniStat label={t('khatma.label.day', { n: '' }).trim()} value={pluralDaysLabel(khatma.durationDays, lang)} tone="gold" />
                <MiniStat label={t('khatma.division')} value={modeLabel(khatma.divisionMode, t)} tone="muted" />
              </>
            )}
          </div>

          <p className="mt-4 rounded-xl bg-surface-2/50 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted">
            {isGroup ? t('detail.groupHint') : t('detail.personalHint')}
          </p>
        </section>

        {/* Today's portion */}
        <section className="card flex flex-col p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold text-ink">{t('detail.todayTitle')}</h2>
            {info.status === 'active' && (
              <span className="rounded-full bg-brand/10 px-2.5 py-1 text-[11.5px] font-bold text-brand">
                {t('khatma.dayXofY', { day: fmtNum(info.day, lang), total: fmtNum(info.total, lang) })}
              </span>
            )}
          </div>

          {info.status === 'completed' ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gold-soft text-gold">
                <Sparkles className="h-7 w-7" />
              </span>
              <p className="mt-2 font-display text-xl font-bold text-ink">{t('khatma.statusCompleted')}</p>
              <p className="max-w-xs text-[13px] leading-relaxed text-muted">
                {t('khatma.completedOn', { date: fmtDate(khatma.completedAt || khatma.createdAt, lang, { year: 'numeric' }) })}
              </p>
            </div>
          ) : info.status === 'upcoming' || info.status === 'ended' ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-surface-2 text-muted">
                <CalendarDays className="h-7 w-7" />
              </span>
              <p className="mt-2 max-w-xs text-[13px] leading-relaxed text-muted">
                {info.status === 'upcoming'
                  ? t('khatma.startsIn', { n: fmtNum(Math.max(1, 1 - info.day), lang) })
                  : t('detail.endedMsg')}
              </p>
            </div>
          ) : todayParts.length === 0 ? (
            <p className="mt-6 text-sm text-muted">{t('detail.todayNone')}</p>
          ) : (
            <>
              {todayDone === todayParts.length ? (
                <div className="mt-4 flex items-center gap-3 rounded-2xl border border-success/25 bg-success/[0.08] px-4 py-3.5">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
                  <p className="text-[13px] font-semibold leading-relaxed text-ink">{t('detail.todayDone')}</p>
                </div>
              ) : (
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-muted">
                    <span>{t('detail.scheduleHint')}</span>
                    <span className="num text-ink">
                      {fmtNum(todayDone, lang)} / {fmtNum(todayParts.length, lang)}
                    </span>
                  </div>
                  <ProgressBar value={pct(todayDone, todayParts.length)} />
                </div>
              )}

              <ul className="mt-4 max-h-[230px] flex-1 space-y-2 overflow-y-auto pe-1">
                {todayParts.slice(0, 8).map((p) => {
                  const done = !!p.completedAt;
                  return (
                    <li
                      key={p.id}
                      className={cn(
                        'flex items-center gap-3 rounded-xl border px-3 py-2.5',
                        done ? 'border-success/20 bg-success/[0.05]' : 'border-line bg-surface-2/40'
                      )}
                    >
                      <span
                        className={cn(
                          'grid h-8 w-8 shrink-0 place-items-center rounded-lg',
                          done ? 'bg-success/15 text-success' : 'bg-brand/10 text-brand'
                        )}
                      >
                        {done ? <Check className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold text-ink">{partLabel(p, lang, t)}</p>
                        <p className="truncate text-[11.5px] text-muted">
                          {pluralPagesLabel(partPages(p), lang)}
                          {isGroup && (
                            <>
                              {' · '}
                              {p.assignedTo
                                ? t(p.assignedTo === meId ? 'detail.claimedByYou' : 'detail.claimedBy', { name: memberFullName(p.assignedTo) })
                                : t('detail.unassigned')}
                            </>
                          )}
                        </p>
                      </div>
                      {isMember && !done && (
                        <Link
                          to={readLink(p)}
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 text-[12px] font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
                        >
                          {t('detail.readNow')}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>

              <p className="mt-4 border-t border-line/70 pt-3 text-xs font-semibold text-muted">
                {todayDone === todayParts.length
                  ? t('detail.todayPages', { n: fmtNum(todayPages, lang) })
                  : t('detail.todayPages', { n: fmtNum(todayRemainingPages, lang) })}
              </p>
            </>
          )}
        </section>
      </div>

      {/* Parts */}
      <section className="card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold text-ink">{t('detail.partsTitle')}</h2>
            <p className="mt-1 text-xs text-muted">
              {t('khatma.partOf', { done: fmtNum(doneCount, lang), total: fmtNum(total, lang) })}
            </p>
          </div>
          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={partSearch}
              onChange={(e) => setPartSearch(e.target.value)}
              placeholder={t('detail.searchParts')}
              aria-label={t('detail.searchParts')}
              className="input-base !py-2.5 !ps-10 !text-sm"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                filter === f.id
                  ? 'bg-brand text-white shadow-sm dark:text-brand-900'
                  : 'border border-line bg-surface text-ink/75 hover:border-brand/35 hover:text-ink'
              )}
            >
              {t(f.key)}
              <span className={filter === f.id ? 'text-white/80 dark:text-brand-900/70' : 'text-muted'}>
                {fmtNum(filterCounts[f.id] ?? 0, lang)}
              </span>
            </button>
          ))}
        </div>

        {visibleParts.length === 0 ? (
          <p className="mt-8 rounded-2xl bg-surface-2/50 px-4 py-10 text-center text-sm text-muted">{t('detail.noPartsMatch')}</p>
        ) : (
          <>
            <ul className="stagger mt-5 grid gap-2.5 xl:grid-cols-2">
              {visibleParts.map((part) => {
                const isDone = !!part.completedAt;
                const isMine = part.assignedTo === meId;
                const completedByName = part.completedBy ? memberName(part.completedBy) : '';
                const badge = isDone ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-gold/30 bg-gold-soft px-2 py-0.5 text-[10.5px] font-semibold text-gold">
                    <Check className="h-3 w-3" /> {t('khatma.statusCompleted')}
                  </span>
                ) : isGroup ? (
                  isMine ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand/10 px-2 py-0.5 text-[10.5px] font-semibold text-brand">
                      <UserRound className="h-3 w-3" /> {t('detail.claimedByYou', { name: memberFullName(part.assignedTo) })}
                    </span>
                  ) : part.assignedTo ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10.5px] font-semibold text-muted">
                      <UserRound className="h-3 w-3" /> {t('detail.claimedBy', { name: memberFullName(part.assignedTo) })}
                    </span>
                  ) : (
                    <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10.5px] font-semibold text-muted">
                      {t('detail.unassigned')}
                    </span>
                  )
                ) : (
                  <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10.5px] font-semibold text-muted">
                    {t('detail.statPending')}
                  </span>
                );

                return (
                  <li
                    key={part.id}
                    className={cn(
                      'rounded-2xl border p-4 transition-colors',
                      isDone ? 'border-success/20 bg-success/[0.035]' : isMine ? 'border-brand/30 bg-brand/[0.03]' : 'border-line bg-surface'
                    )}
                  >
                    <div className="flex flex-col gap-3.5">
                      <div className="flex items-start gap-3">
                        <span
                          className={cn(
                            'grid h-10 w-10 shrink-0 place-items-center rounded-xl border font-display text-sm font-bold',
                            isDone
                              ? 'border-success/30 bg-success/10 text-success'
                              : 'border-gold/35 bg-gold-soft/60 text-gold'
                          )}
                        >
                          {isDone ? <Check className="h-5 w-5" /> : fmtNum(part.partIndex, lang)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-lg font-bold leading-snug text-ink">{partLabel(part, lang, t)}</h3>
                            {badge}
                          </div>
                          <p className="mt-0.5 text-xs text-muted">
                            {t('khatma.partRange', { from: fmtNum(part.startPage, lang), to: fmtNum(part.endPage, lang) })} ·{' '}
                            {pluralPagesLabel(partPages(part), lang)}
                          </p>
                          {isDone && (
                            <p className="mt-1 text-[11.5px] font-medium text-gold">
                              {t('detail.completedBy', {
                                name: completedByName || '—',
                                when: fmtRelative(part.completedAt as string, lang),
                              })}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">{renderPartActions(part)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {totalMatching > PAGE_SIZE && (
              <div className="mt-5 flex justify-center gap-2">
                {visible < totalMatching ? (
                  <Button variant="secondary" size="sm" onClick={() => setVisible((n) => n + PAGE_SIZE)}>
                    {t('detail.showMore', { n: fmtNum(totalMatching - visible, lang) })}
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setVisible(PAGE_SIZE)}>
                    {t('detail.showLess')}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* Community: members, announcements, activity */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {isGroup && isMember && (
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-ink">
                <Users className="h-5 w-5 text-brand" /> {t('detail.membersTitle')}
              </h2>
              <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold text-muted">
                {fmtNum(detail.members.length, lang)}
              </span>
            </div>

            <ul className="mt-4 divide-y divide-line/70">
              {detail.members.map((m) => {
                const isMe = m.userId === meId;
                return (
                  <li key={m.userId} className="flex flex-wrap items-center gap-3 py-3 first:pt-1 last:pb-0 sm:flex-nowrap">
                    <Avatar name={m.name} color={m.avatarColor} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-ink">
                        <span className="truncate">{m.name}</span>
                        {isMe && (
                          <span className="rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand">{t('common.you')}</span>
                        )}
                        {m.role === 'owner' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-gold/35 bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-gold">
                            <Crown className="h-2.5 w-2.5" /> {t('detail.ownerBadge')}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {t('detail.memberDone', { n: fmtNum(groupDone(m.userId), lang) })} ·{' '}
                        {t('detail.memberOpen', { n: fmtNum(groupOpen(m.userId), lang) })} · {fmtDate(m.joinedAt, lang, { year: undefined })}
                      </p>
                    </div>
                    {detail.isOwner && m.role !== 'owner' && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => setMemberToTransfer(m)}
                          title={t('detail.transferOwner')}
                          aria-label={`${t('detail.transferOwner')} — ${m.name}`}
                          className="grid h-8 w-8 place-items-center rounded-lg text-muted/80 transition-colors hover:bg-gold-soft hover:text-gold"
                        >
                          <Crown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMemberToRemove(m)}
                          title={t('detail.removeMember')}
                          aria-label={`${t('detail.removeMember')} — ${m.name}`}
                          className="grid h-8 w-8 place-items-center rounded-lg text-muted/80 transition-colors hover:bg-danger/10 hover:text-danger"
                        >
                          <UserMinus className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {isGroup && isMember && (
          <section className="card p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-ink">
              <Megaphone className="h-5 w-5 text-gold" /> {t('detail.announcementsTitle')}
            </h2>

            {detail.isOwner && (
              <form onSubmit={submitAnnouncement} className="mt-4">
                <textarea
                  value={annText}
                  onChange={(e) => setAnnText(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder={t('detail.announcementPlaceholder')}
                  aria-label={t('detail.announcementPlaceholder')}
                  className="input-base resize-y !py-3 text-sm leading-relaxed"
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="num text-[11px] text-muted">{fmtNum(annText.length, lang)} / {fmtNum(1000, lang)}</span>
                  <Button type="submit" size="sm" loading={postingAnn} disabled={!annText.trim()} icon={<Send className="h-3.5 w-3.5 ltr:rotate-180" />}>
                    {t('detail.announcementPost')}
                  </Button>
                </div>
              </form>
            )}

            {!announcements || announcements.length === 0 ? (
              <p className="mt-5 rounded-2xl bg-surface-2/50 px-4 py-8 text-center text-sm text-muted">
                {t('detail.announcementsEmpty')}
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {announcements.map((a) => (
                  <li key={a.id} className="rounded-2xl border border-gold/25 bg-gold-soft/35 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={a.authorName || detail.ownerName || '?'} size="xs" />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-bold text-ink">{a.authorName || detail.ownerName}</p>
                          <p className="text-[11px] text-muted">{fmtRelative(a.createdAt, lang)}</p>
                        </div>
                      </div>
                      {detail.isOwner && (
                        <button
                          type="button"
                          disabled={deletingAnnId === a.id}
                          onClick={() => void deleteAnnouncement(a.id)}
                          aria-label={t('common.delete')}
                          title={t('common.delete')}
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <p className="mt-2.5 whitespace-pre-line text-sm leading-7 text-ink/90">{a.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className={cn('card p-5 sm:p-6', (!isGroup || !isMember) && 'lg:col-span-2')}>
          <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-ink">
            <Clock className="h-5 w-5 text-brand" /> {t('detail.activityTitle')}
          </h2>

          {actError && !activity ? (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-surface-2/50 px-4 py-4 text-sm text-muted">
              <span>{t('common.error')}</span>
              <Button size="sm" variant="secondary" onClick={reloadActivity} icon={<RefreshCw className="h-3.5 w-3.5" />}>
                {t('common.retry')}
              </Button>
            </div>
          ) : actLoading && !activity ? (
            <div className="mt-4 space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-11 !rounded-xl" />
              ))}
            </div>
          ) : !activity || activity.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-surface-2/50 px-4 py-8 text-center text-sm text-muted">{t('detail.activityEmpty')}</p>
          ) : (
            <ol className="mt-4 space-y-0">
              {activity.map((a, idx) => {
                const Icon = activityIcon(a.type);
                return (
                  <li key={a.id} className="relative flex gap-3.5 pb-5 last:pb-0">
                    {idx < activity.length - 1 && (
                      <span className="absolute start-[17px] top-9 h-[calc(100%-28px)] w-px bg-line" aria-hidden />
                    )}
                    <span className="relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-muted">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1 pt-1">
                      <p className="text-[13px] leading-6 text-ink/90">{describeActivity(a, t, lang)}</p>
                      <p className="mt-0.5 text-[11px] text-muted/85">{fmtRelative(a.createdAt, lang)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {/* ───────────── modals ───────────── */}

      {/* Edit */}
      <Modal
        open={editOpen}
        onClose={() => {
          if (!bigBusy) setEditOpen(false);
        }}
        busy={bigBusy}
        title={t('detail.editTitle')}
      >
        <form onSubmit={submitEdit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="edit-title" className="label-base">
              {t('detail.editName')}
            </label>
            <input
              id="edit-title"
              type="text"
              value={editTitle}
              maxLength={80}
              onChange={(e) => setEditTitle(e.target.value)}
              className="input-base"
            />
          </div>
          <div>
            <label htmlFor="edit-desc" className="label-base">
              {t('detail.editDescription')} <span className="font-normal text-muted">({t('common.optional')})</span>
            </label>
            <textarea
              id="edit-desc"
              value={editDescription}
              rows={3}
              maxLength={500}
              onChange={(e) => setEditDescription(e.target.value)}
              className="input-base resize-y !py-3 leading-relaxed"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {isGroup && (
              <div>
                <span className="label-base">{t('detail.editVisibility')}</span>
                <div className="grid grid-cols-2 gap-2">
                  {(['private', 'public'] as Visibility[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setEditVisibility(v)}
                      aria-pressed={editVisibility === v}
                      className={cn(
                        'h-11 rounded-xl border-2 px-3 text-sm font-bold transition-all',
                        editVisibility === v
                          ? 'border-brand bg-brand/10 text-brand'
                          : 'border-line bg-surface text-ink/75 hover:border-brand/30'
                      )}
                    >
                      {v === 'private' ? t('khatma.visPrivate') : t('khatma.visPublic')}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className={cn(!isGroup && 'sm:col-span-2')}>
              <label htmlFor="edit-start" className="label-base">
                {t('detail.editStartDate')}
              </label>
              <input
                id="edit-start"
                type="date"
                value={editStartDate}
                onChange={(e) => setEditStartDate(e.target.value)}
                className="input-base num"
              />
            </div>
          </div>
          {editError && (
            <p role="alert" className="rounded-xl border border-danger/30 bg-danger/[0.07] px-3.5 py-2.5 text-[13px] font-medium text-danger">
              {editError}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setEditOpen(false)} disabled={bigBusy}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={bigBusy} icon={<Check className="h-4 w-4" />}>
              {t('detail.editSave')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Invite */}
      {isGroup && (
        <Modal
          open={inviteOpen}
          onClose={() => setInviteOpen(false)}
          title={t('detail.inviteTitle')}
          description={t('detail.inviteDesc')}
        >
          <div className="space-y-4">
            <div className="rounded-2xl border border-gold/30 bg-gold-soft/50 px-4 py-5 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">{t('detail.copyCode')}</p>
              <p dir="ltr" className="mt-2 select-all font-mono text-3xl font-bold tracking-[0.35em] text-ink">
                {khatma.inviteCode}
              </p>
            </div>
            <div>
              <label htmlFor="invite-link" className="label-base">
                {t('detail.inviteTitle')}
              </label>
              <div className="flex gap-2">
                <input
                  id="invite-link"
                  type="text"
                  dir="ltr"
                  readOnly
                  value={inviteUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="input-base !text-[12.5px]"
                />
              </div>
            </div>
            {khatma.visibility === 'private' && (
              <p className="flex items-start gap-2 rounded-xl bg-surface-2/60 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-muted">
                <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-gold" /> {t('detail.privateInviteNote')}
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-3">
              <Button variant="secondary" onClick={() => void copyInviteLink()} icon={<Copy className="h-4 w-4" />}>
                {t('detail.copyLink')}
              </Button>
              <Button variant="secondary" onClick={() => void copyInviteCode()} icon={<Copy className="h-4 w-4" />}>
                {t('detail.copyCode')}
              </Button>
              <Button onClick={() => void shareInvite()} icon={<Share2 className="h-4 w-4" />}>
                {t('detail.shareInvite')}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete */}
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => {
          if (!bigBusy) setDeleteOpen(false);
        }}
        onConfirm={() => void doDelete()}
        title={t('detail.deleteTitle')}
        body={isGroup ? t('detail.deleteGroupBody') : t('detail.deleteBody')}
        confirmLabel={t('detail.deleteKhatma')}
        tone="danger"
        busy={bigBusy}
      />

      {/* Leave */}
      <ConfirmDialog
        open={leaveOpen}
        onClose={() => {
          if (!bigBusy) setLeaveOpen(false);
        }}
        onConfirm={() => void doLeave()}
        title={t('detail.leaveTitle')}
        body={t('detail.leaveBody')}
        confirmLabel={t('detail.leave')}
        tone="danger"
        busy={bigBusy}
      />

      {/* Remove member */}
      <ConfirmDialog
        open={!!memberToRemove}
        onClose={() => {
          if (!bigBusy) setMemberToRemove(null);
        }}
        onConfirm={() => void doRemoveMember()}
        title={memberToRemove ? t('detail.removeMemberTitle', { name: memberToRemove.name }) : ''}
        body={t('detail.removeMemberBody')}
        confirmLabel={t('detail.removeMember')}
        tone="danger"
        busy={bigBusy}
      />

      {/* Transfer ownership */}
      <ConfirmDialog
        open={!!memberToTransfer}
        onClose={() => {
          if (!bigBusy) setMemberToTransfer(null);
        }}
        onConfirm={() => void doTransfer()}
        title={memberToTransfer ? t('detail.transferTitle', { name: memberToTransfer.name }) : ''}
        body={memberToTransfer ? t('detail.transferBody', { name: memberToTransfer.name }) : undefined}
        confirmLabel={t('detail.transferOwner')}
        tone="gold"
        busy={bigBusy}
      />
    </div>
  );
}

/* ───────────────────────── small pieces ───────────────────────── */

function MetaChip({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[12px] font-medium text-[#e7eef2]">
      <span className="text-[#e2bd6d]">{icon}</span>
      {text}
    </span>
  );
}

function HeroGhost({
  children,
  icon,
  onClick,
  danger = false,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-[13px] font-semibold transition-colors',
        danger
          ? 'border-[#ffb4ab]/25 bg-white/[0.04] text-[#ffc9c2] hover:bg-[#ffb4ab]/15'
          : 'border-white/20 bg-white/[0.06] text-[#f4f0e4] hover:bg-white/[0.14]'
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function MiniStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'success' | 'brand' | 'gold' | 'muted';
}) {
  const toneCls = {
    success: 'text-success',
    brand: 'text-brand',
    gold: 'text-gold',
    muted: 'text-ink',
  }[tone];
  return (
    <div className="rounded-xl border border-line bg-surface-2/40 px-3 py-3 text-center">
      <p className={`truncate text-[17px] font-bold leading-tight ${toneCls}`}>{value}</p>
      <p className="mt-1 truncate text-[11px] text-muted">{label}</p>
    </div>
  );
}
