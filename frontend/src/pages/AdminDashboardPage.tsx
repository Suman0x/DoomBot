import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowUpRight,
  Ban,
  Bot,
  Box,
  CheckCircle2,
  CreditCard,
  Crown,
  Database,
  Download,
  Eye,
  EyeOff,
  History,
  Megaphone,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  Star,
  Swords,
  Trash2,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { COMPONENT_MAP, isAdminEmail, RobotDesign, UserProfile } from '@doombot/shared';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  ModalShell,
  Skeleton,
  Textarea,
} from '../components/ui/Primitives';
import { EngineerAvatar } from '../components/EngineerAvatar';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { BlueprintInspectorModal } from '../components/BlueprintInspectorModal';

type AdminTab = 'overview' | 'users' | 'robots' | 'billing' | 'battles' | 'system';

interface AdminStats {
  totalUsers: number;
  suspendedUsers: number;
  totalRobots: number;
  publishedRobots: number;
  totalBattles: number;
  totalChallenges: number;
  apexOwners: number;
  apexConversionPct: number;
  totalRevenueInr: number;
  paidOrderCount: number;
  totalXp: number;
}

interface DailyPoint {
  date: string;
  signups: number;
  battles: number;
}

interface StoryFunnelItem {
  level: number;
  cleared: number;
}

interface PopularItem {
  id: string;
  count: number;
}

interface HealthInfo {
  database: string;
  dbLatencyMs: number;
  aiProvider: string;
  razorpayConfigured: boolean;
}

interface AdminUserRow extends UserProfile {
  robotCount?: number;
  isAdmin?: boolean;
  isSuspended?: boolean;
}

interface AdminRobotRow extends RobotDesign {
  isFeatured?: boolean;
}

interface AdminOrderRow {
  id: string;
  userId: string;
  userEmail: string;
  username: string;
  productType: string;
  amountInr: number;
  currency: string;
  status: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  createdAt: string;
}

interface AdminBattleRow {
  id: string;
  playerUserId: string;
  playerName: string;
  opponentName: string;
  mode: string;
  winner: 'player' | 'opponent' | 'draw';
  playerScore: number;
  opponentScore: number;
  xpEarned: number;
  isMultiplayer: boolean;
  createdAt: string;
}

interface PlatformSettings {
  announcementText: string;
  announcementTone: 'info' | 'warning' | 'success';
  maintenanceMode: boolean;
  pvpEnabled: boolean;
  apexCheckoutEnabled: boolean;
  aiCoachEnabled: boolean;
  updatedAt?: string;
}

interface AuditLogRow {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetLabel: string;
  details: string;
  createdAt: string;
}

function formatDate(value?: string) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateTime(value?: string) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const CornerArrowBtn: React.FC<{ onClick?: () => void; title?: string; inverted?: boolean }> = ({
  onClick,
  title,
  inverted = false,
}) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-label={title || 'Open section'}
    className={`h-8 w-8 rounded-full border flex items-center justify-center shrink-0 transition-all duration-150 cursor-pointer hover:scale-105 active:scale-95 ${
      inverted
        ? 'bg-black/10 border-black/15 text-zinc-950 hover:bg-black/15 light:bg-white/15 light:border-white/20 light:text-white light:hover:bg-white/25'
        : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)]'
    }`}
  >
    <ArrowUpRight className="h-3.5 w-3.5" />
  </button>
);

const HatchedBar: React.FC<{ pct: number; color?: string }> = ({
  pct,
  color = 'var(--text-primary)',
}) => {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="relative h-3.5 w-full rounded-full overflow-hidden bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
      {/* Subtle diagonal hatch pattern on track (matches reference retention bars) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            'repeating-linear-gradient(-55deg, transparent, transparent 4px, var(--border-strong) 4px, var(--border-strong) 6px)',
        }}
      />
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        className="relative h-full rounded-full flex items-center justify-end pr-0.5"
        style={{ backgroundColor: color }}
      >
        {clamped >= 8 && (
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--bg-panel)] shadow-xs" />
        )}
      </motion.div>
    </div>
  );
};

const SwitchToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  danger?: boolean;
}> = ({ checked, onChange, label, danger = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors cursor-pointer ${
      checked
        ? danger
          ? 'bg-[#EF4444] border-[#EF4444]'
          : 'bg-[var(--pill-active-bg)] border-[var(--pill-active-bg)]'
        : 'bg-[var(--bg-secondary)] border-[var(--border-strong)]'
    }`}
  >
    <motion.span
      layout
      transition={{ type: 'spring', stiffness: 520, damping: 32 }}
      className={`h-4.5 w-4.5 rounded-full shadow-sm ${
        checked ? 'bg-[var(--pill-active-fg)] ml-auto' : 'bg-[var(--text-secondary)] mr-auto'
      }`}
    />
  </button>
);

const TABS: { id: AdminTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'robots', label: 'Robots', icon: Bot },
  { id: 'billing', label: 'Billing', icon: CreditCard },
  { id: 'battles', label: 'Battles', icon: Swords },
  { id: 'system', label: 'System', icon: Settings2 },
];

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuthStore();
  const { addToast } = useUiStore();
  const isAdmin = isAdminEmail(user?.email);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [dailyTrend, setDailyTrend] = useState<DailyPoint[]>([]);
  const [storyFunnel, setStoryFunnel] = useState<StoryFunnelItem[]>([]);
  const [topChassis, setTopChassis] = useState<PopularItem[]>([]);
  const [topWeapons, setTopWeapons] = useState<PopularItem[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [robots, setRobots] = useState<AdminRobotRow[]>([]);
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [orderSummary, setOrderSummary] = useState({
    paidCount: 0,
    pendingCount: 0,
    failedCount: 0,
    totalRevenueInr: 0,
  });
  const [battles, setBattles] = useState<AdminBattleRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>({
    announcementText: '',
    announcementTone: 'info',
    maintenanceMode: false,
    pvpEnabled: true,
    apexCheckoutEnabled: true,
    aiCoachEnabled: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [userQuery, setUserQuery] = useState('');
  const [userSort, setUserSort] = useState<'newest' | 'xp' | 'elo' | 'robots'>('newest');
  const [robotQuery, setRobotQuery] = useState('');
  const [robotFilter, setRobotFilter] = useState<'all' | 'public' | 'draft' | 'featured'>('all');
  const [robotSort, setRobotSort] = useState<'newest' | 'power' | 'likes'>('newest');
  const [inspectedBot, setInspectedBot] = useState<AdminRobotRow | null>(null);

  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);
  const [editXp, setEditXp] = useState('0');
  const [editElo, setEditElo] = useState('1000');
  const [editApex, setEditApex] = useState(false);
  const [editSuspended, setEditSuspended] = useState(false);
  const [savingUser, setSavingUser] = useState(false);

  const [deletingUser, setDeletingUser] = useState<AdminUserRow | null>(null);
  const [deletingRobot, setDeletingRobot] = useState<AdminRobotRow | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const fetchAll = useCallback(async (isRefresh = false) => {
    if (!isAdmin) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [ov, us, rb, bl, bt, st, au] = await Promise.all([
        api.get('/admin/overview'),
        api.get('/admin/users'),
        api.get('/admin/robots'),
        api.get('/admin/billing').catch(() => ({
          data: { orders: [], summary: { paidCount: 0, pendingCount: 0, failedCount: 0, totalRevenueInr: 0 } },
        })),
        api.get('/admin/battles'),
        api.get('/admin/settings').catch(() => ({ data: { settings: null } })),
        api.get('/admin/audit').catch(() => ({ data: { logs: [] } })),
      ]);
      setStats(ov.data?.stats || null);
      setDailyTrend(ov.data?.dailyTrend || []);
      setStoryFunnel(ov.data?.storyFunnel || []);
      setTopChassis(ov.data?.topChassis || []);
      setTopWeapons(ov.data?.topWeapons || []);
      setHealth(ov.data?.health || null);
      setUsers(us.data?.users || []);
      setRobots(rb.data?.robots || []);
      setOrders(bl.data?.orders || []);
      if (bl.data?.summary) setOrderSummary(bl.data.summary);
      setBattles(bt.data?.battles || []);
      if (st.data?.settings) setSettings(st.data.settings);
      setAuditLogs(au.data?.logs || []);
    } catch (err: any) {
      addToast({
        title: err?.response?.data?.message || 'Failed to load admin telemetry',
        variant: 'error',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin, addToast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    const list = q
      ? users.filter(
          (u) =>
            u.username.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.rank.toLowerCase().includes(q)
        )
      : [...users];
    if (userSort === 'xp') list.sort((a, b) => (b.xp ?? 0) - (a.xp ?? 0));
    else if (userSort === 'elo') list.sort((a, b) => (b.elo ?? 1000) - (a.elo ?? 1000));
    else if (userSort === 'robots') list.sort((a, b) => (b.robotCount ?? 0) - (a.robotCount ?? 0));
    else list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return list;
  }, [users, userQuery, userSort]);

  const filteredRobots = useMemo(() => {
    const q = robotQuery.trim().toLowerCase();
    const list = robots.filter((r) => {
      if (robotFilter === 'public' && !r.isPublished) return false;
      if (robotFilter === 'draft' && r.isPublished) return false;
      if (robotFilter === 'featured' && !r.isFeatured) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.ownerUsername || '').toLowerCase().includes(q) ||
        r.chassisType.toLowerCase().includes(q)
      );
    });
    if (robotSort === 'power') list.sort((a, b) => (b.stats?.performanceScore || 0) - (a.stats?.performanceScore || 0));
    else if (robotSort === 'likes') list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    else list.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
    return list;
  }, [robots, robotQuery, robotFilter, robotSort]);

  if (!isAdmin) {
    return <Navigate to="/app/overview" replace />;
  }

  const openEditUser = (u: AdminUserRow) => {
    setEditingUser(u);
    setEditXp(String(u.xp ?? 0));
    setEditElo(String(u.elo ?? 1000));
    setEditApex(Boolean(u.entitlements?.apexParts));
    setEditSuspended(Boolean(u.isSuspended));
  };

  const handleSaveUser = async (extra?: { resetStory?: boolean }) => {
    if (!editingUser || savingUser) return;
    setSavingUser(true);
    try {
      const { data } = await api.patch(`/admin/users/${editingUser.id}`, {
        xp: Math.max(0, Number(editXp) || 0),
        elo: Math.max(0, Number(editElo) || 0),
        apexParts: editApex,
        isSuspended: editSuspended,
        ...(extra?.resetStory ? { resetStory: true } : {}),
      });
      setUsers((prev) => prev.map((u) => (u.id === editingUser.id ? { ...u, ...data.user } : u)));
      addToast({ title: `Updated @${editingUser.username}`, variant: 'success' });
      if (!extra?.resetStory) setEditingUser(null);
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Could not update user', variant: 'error' });
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserApex = async (u: AdminUserRow) => {
    const next = !u.entitlements?.apexParts;
    try {
      const { data } = await api.patch(`/admin/users/${u.id}`, { apexParts: next });
      setUsers((prev) => prev.map((row) => (row.id === u.id ? { ...row, ...data.user } : row)));
      addToast({ title: `${next ? 'Granted' : 'Revoked'} Apex Parts for @${u.username}`, variant: 'success' });
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Update failed', variant: 'error' });
    }
  };

  const handleToggleSuspend = async (u: AdminUserRow) => {
    const next = !u.isSuspended;
    try {
      const { data } = await api.patch(`/admin/users/${u.id}`, { isSuspended: next });
      setUsers((prev) => prev.map((row) => (row.id === u.id ? { ...row, ...data.user } : row)));
      addToast({ title: `${next ? 'Suspended' : 'Restored'} @${u.username}`, variant: next ? 'warning' : 'success' });
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Update failed', variant: 'error' });
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deletingUser || busyDelete) return;
    setBusyDelete(true);
    try {
      await api.delete(`/admin/users/${deletingUser.id}`);
      setUsers((prev) => prev.filter((u) => u.id !== deletingUser.id));
      setRobots((prev) => prev.filter((r) => r.ownerId !== deletingUser.id));
      addToast({ title: `Deleted @${deletingUser.username}`, variant: 'success' });
      setDeletingUser(null);
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Could not delete user', variant: 'error' });
    } finally {
      setBusyDelete(false);
    }
  };

  const handleTogglePublishRobot = async (r: AdminRobotRow) => {
    const next = !r.isPublished;
    try {
      const { data } = await api.patch(`/admin/robots/${r.id}`, { isPublished: next });
      setRobots((prev) => prev.map((row) => (row.id === r.id ? { ...row, ...data.robot } : row)));
      addToast({ title: `${r.name} is now ${next ? 'Published' : 'Draft'}`, variant: 'success' });
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Update failed', variant: 'error' });
    }
  };

  const handleToggleFeatureRobot = async (r: AdminRobotRow) => {
    const next = !r.isFeatured;
    try {
      const { data } = await api.patch(`/admin/robots/${r.id}`, { isFeatured: next });
      setRobots((prev) => prev.map((row) => (row.id === r.id ? { ...row, ...data.robot } : row)));
      addToast({ title: `${next ? 'Pinned' : 'Unpinned'} ${r.name} as Staff Pick`, variant: 'success' });
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Update failed', variant: 'error' });
    }
  };

  const handleConfirmDeleteRobot = async () => {
    if (!deletingRobot || busyDelete) return;
    setBusyDelete(true);
    try {
      await api.delete(`/admin/robots/${deletingRobot.id}`);
      setRobots((prev) => prev.filter((r) => r.id !== deletingRobot.id));
      if (inspectedBot?.id === deletingRobot.id) setInspectedBot(null);
      addToast({ title: `Deleted "${deletingRobot.name}"`, variant: 'success' });
      setDeletingRobot(null);
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Could not delete robot', variant: 'error' });
    } finally {
      setBusyDelete(false);
    }
  };

  const handleGrantOrder = async (order: AdminOrderRow) => {
    try {
      await api.post(`/admin/billing/${order.id}/grant`);
      addToast({ title: `Granted Apex Parts for ${order.userEmail || order.razorpayOrderId}`, variant: 'success' });
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Could not grant order', variant: 'error' });
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const { data } = await api.patch('/admin/settings', settings);
      if (data?.settings) setSettings(data.settings);
      window.dispatchEvent(new Event('doombot:platform-config-updated'));
      addToast({ title: 'Platform settings saved live', variant: 'success' });
      fetchAll(true);
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Could not save settings', variant: 'error' });
    } finally {
      setSavingSettings(false);
    }
  };

  const publishedRatioPct =
    stats && stats.totalRobots > 0
      ? Math.round((stats.publishedRobots / stats.totalRobots) * 100)
      : 0;
  const activeRatioPct =
    stats && stats.totalUsers > 0
      ? Math.round(((stats.totalUsers - stats.suspendedUsers) / stats.totalUsers) * 100)
      : 100;

  // Build smooth SVG trend path (mirrors reference "Total Earnings" curved chart)
  const chartData = useMemo(() => {
    const pts = dailyTrend.length > 0 ? dailyTrend : [{ date: '', signups: 0, battles: 0 }];
    const maxVal = Math.max(1, ...pts.flatMap((d) => [d.signups, d.battles]));
    const w = 420;
    const h = 150;
    const stepX = pts.length > 1 ? w / (pts.length - 1) : w;
    const toPath = (key: 'signups' | 'battles') => {
      if (pts.length < 2) return `M 0 ${h - 10} L ${w} ${h - 10}`;
      return pts
        .map((p, i) => {
          const x = i * stepX;
          const y = h - 12 - (p[key] / maxVal) * (h - 28);
          if (i === 0) return `M ${x.toFixed(1)} ${y.toFixed(1)}`;
          const prevX = (i - 1) * stepX;
          const prevY = h - 12 - (pts[i - 1][key] / maxVal) * (h - 28);
          const cx = ((prevX + x) / 2).toFixed(1);
          return `C ${cx} ${prevY.toFixed(1)}, ${cx} ${y.toFixed(1)}, ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
    };
    const totalSignups = pts.reduce((a, p) => a + p.signups, 0);
    const totalBattles = pts.reduce((a, p) => a + p.battles, 0);
    return {
      w,
      h,
      maxVal,
      signupsPath: toPath('signups'),
      battlesPath: toPath('battles'),
      totalSignups,
      totalBattles,
    };
  }, [dailyTrend]);

  const cardBase =
    'rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-panel)] transition-colors';

  return (
    <div className="p-4 sm:p-6 lg:px-8 max-w-[1400px] mx-auto space-y-5 pb-16">
      {/* TOP BAR (matches reference header: title left, pill nav center, actions right) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            Admin Console
          </h1>
          {health && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] font-mono-tech text-[10px] text-[var(--text-secondary)]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              DB {health.dbLatencyMs}ms
            </span>
          )}
        </div>

        {/* Center Crisp B&W Pill Navigation */}
        <div className="overflow-x-auto pb-0.5">
          <div className="inline-flex items-center gap-0.5 p-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'text-[var(--pill-active-fg)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="admin-pill-nav"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)] shadow-xs"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {settings.maintenanceMode && (
            <Badge tone="danger">
              <ShieldAlert className="h-3 w-3" /> Maintenance
            </Badge>
          )}
          <Button variant="secondary" size="sm" loading={refreshing} onClick={() => fetchAll(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-4"
        >
          {/* ======================== OVERVIEW (REFERENCE BENTO LAYOUT) ======================== */}
          {tab === 'overview' && (
            <div className="space-y-4">
              {/* Top 2-Zone Bento: 4 KPIs + Chart/Table on Left, Tall Story Funnel on Right */}
              <div className="grid lg:grid-cols-12 gap-4 items-stretch">
                {/* LEFT 9 COLS */}
                <div className="lg:col-span-9 flex flex-col gap-4">
                  {/* 4 SIGNATURE KPI CARDS (1 inverted monochrome hero + 3 crisp dark/white cards) */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                    {/* Hero Inverted Card */}
                    <div className="rounded-[22px] p-4 flex flex-col justify-between gap-4 bg-[#FFFFFF] text-[#09090B] border border-transparent shadow-sm light:bg-[#0B0B0F] light:text-[#FFFFFF]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium opacity-80">Total Engineers</span>
                        <CornerArrowBtn inverted onClick={() => setTab('users')} title="Manage Engineers" />
                      </div>
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          {loading ? (
                            <Skeleton className="h-7 w-16" />
                          ) : (
                            <div className="font-display text-2xl sm:text-3xl font-bold tracking-tight tabular-nums leading-none">
                              {(stats?.totalUsers ?? 0).toLocaleString()}
                            </div>
                          )}
                          <div className="text-[10px] opacity-65 mt-1.5 tabular-nums">
                            {stats?.suspendedUsers ?? 0} suspended
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-tech font-semibold bg-emerald-500/15 text-emerald-700 light:bg-emerald-500/20 light:text-emerald-300 whitespace-nowrap">
                          {activeRatioPct}% OK
                        </span>
                      </div>
                    </div>

                    {/* KPI 2: Robots */}
                    <div className={`${cardBase} p-4 flex flex-col justify-between gap-4`}>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">Total Robots</span>
                        <CornerArrowBtn onClick={() => setTab('robots')} title="Manage Robots" />
                      </div>
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          {loading ? (
                            <Skeleton className="h-7 w-16" />
                          ) : (
                            <div className="font-display text-2xl sm:text-3xl font-bold tracking-tight tabular-nums leading-none">
                              {(stats?.totalRobots ?? 0).toLocaleString()}
                            </div>
                          )}
                          <div className="text-[10px] text-[var(--text-secondary)] mt-1.5 tabular-nums">
                            {stats?.publishedRobots ?? 0} published
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-tech font-semibold bg-emerald-500/12 text-emerald-400 light:bg-emerald-100 light:text-emerald-800 whitespace-nowrap">
                          {publishedRatioPct}%
                        </span>
                      </div>
                    </div>

                    {/* KPI 3: Revenue */}
                    <div className={`${cardBase} p-4 flex flex-col justify-between gap-4`}>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">Total Revenue</span>
                        <CornerArrowBtn onClick={() => setTab('billing')} title="Open Billing" />
                      </div>
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          {loading ? (
                            <Skeleton className="h-7 w-20" />
                          ) : (
                            <div className="font-display text-2xl sm:text-3xl font-bold tracking-tight tabular-nums leading-none">
                              ₹{(stats?.totalRevenueInr ?? 0).toLocaleString()}
                            </div>
                          )}
                          <div className="text-[10px] text-[var(--text-secondary)] mt-1.5 tabular-nums">
                            {stats?.paidOrderCount ?? 0} paid orders
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-tech font-semibold bg-emerald-500/12 text-emerald-400 light:bg-emerald-100 light:text-emerald-800 whitespace-nowrap">
                          {stats?.apexConversionPct ?? 0}%
                        </span>
                      </div>
                    </div>

                    {/* KPI 4: Battles */}
                    <div className={`${cardBase} p-4 flex flex-col justify-between gap-4`}>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">Battles Logged</span>
                        <CornerArrowBtn onClick={() => setTab('battles')} title="Open Battles" />
                      </div>
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          {loading ? (
                            <Skeleton className="h-7 w-16" />
                          ) : (
                            <div className="font-display text-2xl sm:text-3xl font-bold tracking-tight tabular-nums leading-none">
                              {(stats?.totalBattles ?? 0).toLocaleString()}
                            </div>
                          )}
                          <div className="text-[10px] text-[var(--text-secondary)] mt-1.5 tabular-nums">
                            {(stats?.totalXp ?? 0).toLocaleString()} XP
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-tech font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] whitespace-nowrap">
                          {stats?.apexOwners ?? 0} Apex
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* MIDDLE ROW: CURVED ACTIVITY CHART + RECENT BATTLES MINI TABLE */}
                  <div className="grid md:grid-cols-12 gap-4 flex-1">
                    {/* Curved Activity Chart (mirrors "Total Earnings") */}
                    <div className={`${cardBase} md:col-span-7 p-5 flex flex-col justify-between gap-3`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="font-display text-base font-semibold tracking-tight">
                            14-Day Activity
                          </h2>
                          <div className="flex items-center gap-3 mt-1 text-[10px] font-mono-tech text-[var(--text-secondary)]">
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2 w-2 rounded-full bg-[var(--text-primary)]" /> Signups
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Battles
                            </span>
                          </div>
                        </div>
                        <CornerArrowBtn onClick={() => setTab('battles')} title="View Battles" />
                      </div>

                      <div className="relative flex items-center gap-3 pt-2">
                        <svg
                          viewBox={`0 0 ${chartData.w} ${chartData.h}`}
                          preserveAspectRatio="none"
                          className="w-full h-36 overflow-visible"
                          aria-hidden="true"
                        >
                          {[0.25, 0.5, 0.75, 1].map((frac) => (
                            <line
                              key={frac}
                              x1="0"
                              y1={chartData.h - 12 - frac * (chartData.h - 28)}
                              x2={chartData.w}
                              y2={chartData.h - 12 - frac * (chartData.h - 28)}
                              stroke="var(--border-subtle)"
                              strokeWidth="1"
                            />
                          ))}
                          <motion.path
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                            d={chartData.signupsPath}
                            fill="none"
                            stroke="var(--text-primary)"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                          />
                          <motion.path
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.6, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                            d={chartData.battlesPath}
                            fill="none"
                            stroke="#10B981"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                          />
                        </svg>

                        {/* Clean pill callouts on right (mirrors reference earnings pills) */}
                        <div className="flex flex-col gap-2 shrink-0">
                          <div className="px-3 py-1.5 rounded-full bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-mono-tech text-[11px] font-semibold tabular-nums text-center whitespace-nowrap">
                            {chartData.totalSignups} signups
                          </div>
                          <div className="px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 light:bg-emerald-100 light:text-emerald-800 light:border-emerald-200 font-mono-tech text-[11px] font-semibold tabular-nums text-center whitespace-nowrap">
                            {chartData.totalBattles} battles
                          </div>
                          <div className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-mono-tech text-[10px] tabular-nums text-center whitespace-nowrap">
                            Peak {chartData.maxVal}/day
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Recent Battles Mini Table (mirrors "Bookings") */}
                    <div className={`${cardBase} md:col-span-5 p-5 flex flex-col gap-3`}>
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-display text-base font-semibold tracking-tight">
                          Recent Battles
                        </h2>
                        <CornerArrowBtn onClick={() => setTab('battles')} title="View All Battles" />
                      </div>
                      <div className="overflow-x-auto flex-1">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[var(--border-subtle)] text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                            <tr>
                              <th className="pb-2 font-medium">Pilot</th>
                              <th className="pb-2 font-medium">vs</th>
                              <th className="pb-2 text-right font-medium">XP</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)]">
                            {battles.length === 0 ? (
                              <tr>
                                <td colSpan={3} className="py-6 text-center text-[11px] text-[var(--text-secondary)]">
                                  No battles yet
                                </td>
                              </tr>
                            ) : (
                              battles.slice(0, 5).map((b) => (
                                <tr key={b.id} className="hover:bg-[var(--bg-elevated)]/50 transition-colors">
                                  <td className="py-2 font-medium truncate max-w-[90px]">{b.playerName}</td>
                                  <td className="py-2 text-[var(--text-secondary)] truncate max-w-[90px]">{b.opponentName}</td>
                                  <td className="py-2 text-right font-mono-tech font-semibold tabular-nums">
                                    +{b.xpEarned}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT TALL SIDEBAR: STORY FUNNEL / POPULAR LOADOUTS (mirrors "Hot Destinations") */}
                <div className={`${cardBase} lg:col-span-3 p-5 flex flex-col gap-3`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-semibold tracking-tight">
                        Story Funnel
                      </h2>
                      <p className="text-[11px] text-[var(--text-secondary)]">Clears per level</p>
                    </div>
                    <CornerArrowBtn onClick={() => setTab('users')} title="Inspect Users" />
                  </div>

                  <div className="space-y-2 flex-1 overflow-y-auto scrollbar-sleek pr-0.5">
                    {storyFunnel.map((f) => (
                      <div
                        key={f.level}
                        className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[var(--bg-elevated)]/65 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="h-8 w-8 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-center font-mono-tech text-[11px] font-bold shrink-0">
                            {String(f.level).padStart(2, '0')}
                          </span>
                          <span className="text-xs font-medium truncate">Level {f.level}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-tech font-semibold tabular-nums bg-emerald-500/12 text-emerald-400 light:bg-emerald-100 light:text-emerald-800 shrink-0">
                          {f.cleared}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* BOTTOM ROW: ENGINEERS TABLE + PLATFORM RETENTION/HEALTH (mirrors "Total Packages" + "Customer Retention") */}
              <div className="grid lg:grid-cols-12 gap-4 items-stretch">
                <div className={`${cardBase} lg:col-span-9 p-5 space-y-3 overflow-hidden`}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-semibold tracking-tight">
                      Recent Engineers
                    </h2>
                    <div className="flex items-center gap-2">
                      <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-mono-tech text-[10px] text-[var(--text-secondary)]">
                        <Database className="h-3 w-3" /> {health?.aiProvider || 'engine'}
                      </span>
                      <CornerArrowBtn onClick={() => setTab('users')} title="Manage All Users" />
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--bg-elevated)]/70 text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                        <tr>
                          <th className="px-3 py-2.5 rounded-l-xl font-medium">Engineer</th>
                          <th className="px-3 py-2.5 font-medium">Rank</th>
                          <th className="px-3 py-2.5 font-medium">Level</th>
                          <th className="px-3 py-2.5 font-medium">XP</th>
                          <th className="px-3 py-2.5 font-medium">Robots</th>
                          <th className="px-3 py-2.5 rounded-r-xl text-right font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {users.slice(0, 5).map((u) => (
                          <tr key={u.id} className="hover:bg-[var(--bg-elevated)]/50 transition-colors">
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <EngineerAvatar username={u.username} color={u.avatarColor} icon={u.avatarIcon} size="sm" />
                                <div className="min-w-0">
                                  <div className="font-semibold truncate flex items-center gap-1.5">
                                    @{u.username}
                                    {u.isAdmin && <Badge tone="neutral" className="text-[9px] px-1.5 py-0">ADMIN</Badge>}
                                  </div>
                                  <div className="text-[10px] text-[var(--text-secondary)] truncate">{u.email}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-[var(--text-secondary)] whitespace-nowrap">{u.rank}</td>
                            <td className="px-3 py-2.5 font-mono-tech tabular-nums">LV.{u.level}</td>
                            <td className="px-3 py-2.5 font-mono-tech font-semibold tabular-nums">{u.xp.toLocaleString()}</td>
                            <td className="px-3 py-2.5 font-mono-tech tabular-nums">{u.robotCount ?? 0}</td>
                            <td className="px-3 py-2.5 text-right">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                  u.isSuspended
                                    ? 'bg-red-500/15 text-red-400 light:bg-red-100 light:text-red-800'
                                    : 'bg-emerald-500/15 text-emerald-400 light:bg-emerald-100 light:text-emerald-800'
                                }`}
                              >
                                {u.isSuspended ? 'Suspended' : 'Active'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Right Hatched Progress Bars Card (mirrors "Customer Retention") */}
                <div className={`${cardBase} lg:col-span-3 p-5 flex flex-col justify-between gap-4`}>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-base font-semibold tracking-tight">
                      Platform Health
                    </h2>
                    <CornerArrowBtn onClick={() => setTab('system')} title="Open System Settings" />
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">Published Ratio</span>
                        <span className="font-mono-tech font-semibold tabular-nums">{publishedRatioPct}%</span>
                      </div>
                      <HatchedBar pct={publishedRatioPct} />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">Apex Conversion</span>
                        <span className="font-mono-tech font-semibold tabular-nums">{stats?.apexConversionPct ?? 0}%</span>
                      </div>
                      <HatchedBar pct={stats?.apexConversionPct ?? 0} color="#10B981" />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">Active Accounts</span>
                        <span className="font-mono-tech font-semibold tabular-nums">{activeRatioPct}%</span>
                      </div>
                      <HatchedBar pct={activeRatioPct} />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Top Chassis</span>
                      <span className="font-medium truncate max-w-[120px]">
                        {topChassis[0] ? COMPONENT_MAP[topChassis[0].id]?.name || topChassis[0].id : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Top Weapon</span>
                      <span className="font-medium truncate max-w-[120px]">
                        {topWeapons[0] ? COMPONENT_MAP[topWeapons[0].id]?.name || topWeapons[0].id : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Razorpay</span>
                      <span className="font-mono-tech font-semibold text-emerald-400 light:text-emerald-700">
                        {health?.razorpayConfigured ? 'Connected' : 'Offline'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ======================== USERS ======================== */}
          {tab === 'users' && (
            <div className={`${cardBase} overflow-hidden`}>
              <div className="p-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-sm font-semibold">Manage Engineers ({filteredUsers.length})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={userSort}
                    onChange={(e) => setUserSort(e.target.value as any)}
                    className="h-8 px-2.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs cursor-pointer"
                  >
                    <option value="newest">Sort: Newest</option>
                    <option value="xp">Sort: Highest XP</option>
                    <option value="elo">Sort: Highest ELO</option>
                    <option value="robots">Sort: Most Robots</option>
                  </select>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={userQuery}
                      onChange={(e) => setUserQuery(e.target.value)}
                      placeholder="Search username or email..."
                      className="h-8 pl-8 pr-3 w-52 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--text-primary)]"
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      exportCsv(
                        'doombot-users.csv',
                        ['Username', 'Email', 'Level', 'XP', 'ELO', 'Robots', 'ApexParts', 'Suspended', 'Joined'],
                        filteredUsers.map((u) => [
                          u.username,
                          u.email,
                          u.level,
                          u.xp,
                          u.elo ?? 1000,
                          u.robotCount ?? 0,
                          Boolean(u.entitlements?.apexParts) ? 'yes' : 'no',
                          u.isSuspended ? 'yes' : 'no',
                          u.createdAt,
                        ])
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" /> CSV
                  </Button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-elevated)]/60 border-b border-[var(--border-subtle)] text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">Engineer</th>
                      <th className="px-4 py-3">Level / XP</th>
                      <th className="px-4 py-3">ELO</th>
                      <th className="px-4 py-3">Robots</th>
                      <th className="px-4 py-3">Apex</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[var(--bg-elevated)]/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <EngineerAvatar username={u.username} color={u.avatarColor} icon={u.avatarIcon} size="sm" />
                            <div className="min-w-0">
                              <Link to={`/u/${encodeURIComponent(u.username)}`} className="font-semibold hover:underline inline-flex items-center gap-1.5">
                                @{u.username}
                                {u.isAdmin && <Badge tone="neutral" className="text-[9px] px-1.5 py-0">ADMIN</Badge>}
                              </Link>
                              <div className="text-[10px] text-[var(--text-secondary)] truncate">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono-tech tabular-nums">
                          <div>LV.{u.level}</div>
                          <div className="text-[10px] text-[var(--text-secondary)]">{u.xp.toLocaleString()} XP</div>
                        </td>
                        <td className="px-4 py-3 font-mono-tech tabular-nums">{u.elo ?? 1000}</td>
                        <td className="px-4 py-3 font-mono-tech tabular-nums">{u.robotCount ?? 0}</td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => handleToggleUserApex(u)} className="cursor-pointer">
                            <Badge tone={u.entitlements?.apexParts ? 'warning' : 'neutral'}>
                              <Crown className="h-3 w-3" /> {u.entitlements?.apexParts ? 'Active' : 'Locked'}
                            </Badge>
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          {u.isSuspended ? <Badge tone="danger">Suspended</Badge> : <Badge tone="lime">Active</Badge>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button variant="secondary" size="sm" onClick={() => openEditUser(u)}>
                              <Pencil className="h-3 w-3" /> Edit
                            </Button>
                            {!u.isAdmin && (
                              <>
                                <button
                                  type="button"
                                  title={u.isSuspended ? 'Unsuspend user' : 'Suspend user'}
                                  onClick={() => handleToggleSuspend(u)}
                                  className="h-8 w-8 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-amber-500/60 text-[var(--text-secondary)] hover:text-amber-400 flex items-center justify-center cursor-pointer"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title={`Delete @${u.username}`}
                                  onClick={() => setDeletingUser(u)}
                                  className="h-8 w-8 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-red-500/50 hover:bg-red-500/10 text-[var(--text-secondary)] hover:text-red-400 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ======================== ROBOTS ======================== */}
          {tab === 'robots' && (
            <div className={`${cardBase} overflow-hidden`}>
              <div className="p-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-sm font-semibold">Robot Blueprints ({filteredRobots.length})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-0.5 text-[11px]">
                    {(['all', 'public', 'draft', 'featured'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setRobotFilter(f)}
                        className={`px-2.5 py-0.5 rounded-full capitalize cursor-pointer transition-colors ${
                          robotFilter === f
                            ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <select
                    value={robotSort}
                    onChange={(e) => setRobotSort(e.target.value as any)}
                    className="h-8 px-2.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs cursor-pointer"
                  >
                    <option value="newest">Sort: Newest</option>
                    <option value="power">Sort: Power</option>
                    <option value="likes">Sort: Likes</option>
                  </select>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={robotQuery}
                      onChange={(e) => setRobotQuery(e.target.value)}
                      placeholder="Filter robots..."
                      className="h-8 pl-8 pr-3 w-48 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--text-primary)]"
                    />
                  </div>
                </div>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredRobots.map((r) => (
                  <div key={r.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 flex items-center gap-3 hover:border-[var(--border-strong)] transition-colors">
                    <button
                      type="button"
                      onClick={() => setInspectedBot(r)}
                      title="Inspect in 3D"
                      className="h-14 w-14 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 overflow-hidden cursor-pointer"
                    >
                      <RobotPreviewSvg chassisType={r.chassisType} components={r.components} appearance={r.appearance} size={52} />
                    </button>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold truncate">{r.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {r.isFeatured && <Star className="h-3 w-3 text-amber-400 fill-current" />}
                          <Badge tone={r.isPublished ? 'lime' : 'neutral'} className="text-[9px] px-1.5 py-0">
                            {r.isPublished ? 'Public' : 'Draft'}
                          </Badge>
                        </div>
                      </div>
                      <div className="text-[10px] font-mono-tech text-[var(--text-secondary)] truncate tabular-nums">
                        @{r.ownerUsername} · {r.stats?.performanceScore || 0} PWR · {r.likes} likes
                      </div>
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setInspectedBot(r)}
                          className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] text-[10px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Box className="h-2.5 w-2.5" /> 3D
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePublishRobot(r)}
                          className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] text-[10px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {r.isPublished ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                          {r.isPublished ? 'Hide' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFeatureRobot(r)}
                          className={`px-1.5 py-0.5 rounded-md border text-[10px] inline-flex items-center cursor-pointer ${
                            r.isFeatured
                              ? 'border-amber-400/60 bg-amber-400/15 text-amber-400'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-amber-400'
                          }`}
                          title="Toggle Staff Pick"
                        >
                          <Star className={`h-2.5 w-2.5 ${r.isFeatured ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingRobot(r)}
                          className="px-1.5 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-red-500/50 hover:text-red-400 text-[10px] inline-flex items-center cursor-pointer"
                          title="Delete robot"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ======================== BILLING ======================== */}
          {tab === 'billing' && (
            <div className={`${cardBase} overflow-hidden`}>
              <div className="p-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-sm font-semibold">Razorpay Orders</h2>
                  <Badge tone="lime">₹{orderSummary.totalRevenueInr.toLocaleString()} Revenue</Badge>
                  <Badge tone="neutral">{orderSummary.paidCount} Paid</Badge>
                  <Badge tone="warning">{orderSummary.pendingCount} Pending</Badge>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    exportCsv(
                      'doombot-orders.csv',
                      ['OrderID', 'Email', 'Username', 'Product', 'AmountINR', 'Status', 'Date'],
                      orders.map((o) => [o.razorpayOrderId, o.userEmail, o.username, o.productType, o.amountInr, o.status, o.createdAt])
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </Button>
              </div>
              {orders.length === 0 ? (
                <div className="p-8">
                  <EmptyState icon={<CreditCard className="h-4 w-4" />} title="No payment orders yet" description="Razorpay checkouts will appear here automatically." />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-elevated)]/60 border-b border-[var(--border-subtle)] text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                      <tr>
                        <th className="px-4 py-3">Order ID</th>
                        <th className="px-4 py-3">Buyer</th>
                        <th className="px-4 py-3">Product</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {orders.map((o) => (
                        <tr key={o.id} className="hover:bg-[var(--bg-elevated)]/50">
                          <td className="px-4 py-3 font-mono-tech text-[11px]">{o.razorpayOrderId || o.id.slice(-8)}</td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{o.username ? `@${o.username}` : o.userId.slice(-6)}</div>
                            <div className="text-[10px] text-[var(--text-secondary)]">{o.userEmail || '—'}</div>
                          </td>
                          <td className="px-4 py-3 font-mono-tech text-[11px]">{o.productType}</td>
                          <td className="px-4 py-3 font-mono-tech font-semibold tabular-nums">₹{o.amountInr}</td>
                          <td className="px-4 py-3">
                            <Badge tone={o.status === 'paid' ? 'lime' : o.status === 'failed' ? 'danger' : 'warning'}>
                              {o.status.toUpperCase()}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 font-mono-tech text-[11px] text-[var(--text-secondary)]">{formatDateTime(o.createdAt)}</td>
                          <td className="px-4 py-3 text-right">
                            {o.status !== 'paid' ? (
                              <Button variant="secondary" size="sm" onClick={() => handleGrantOrder(o)}>
                                <CheckCircle2 className="h-3 w-3" /> Grant Apex
                              </Button>
                            ) : (
                              <span className="text-[10px] text-[var(--text-secondary)]">Fulfilled</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ======================== BATTLES ======================== */}
          {tab === 'battles' && (
            <div className={`${cardBase} overflow-hidden`}>
              <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold">Recent Battle Telemetry ({battles.length})</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-elevated)]/60 border-b border-[var(--border-subtle)] text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">Matchup</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3">Score</th>
                      <th className="px-4 py-3">XP</th>
                      <th className="px-4 py-3">Outcome</th>
                      <th className="px-4 py-3 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {battles.map((b) => (
                      <tr key={b.id} className="hover:bg-[var(--bg-elevated)]/50">
                        <td className="px-4 py-3 font-medium">
                          {b.playerName} <span className="text-[var(--text-secondary)]">vs</span> {b.opponentName}
                        </td>
                        <td className="px-4 py-3 font-mono-tech text-[11px] uppercase text-[var(--text-secondary)]">
                          {b.mode.replace(/_/g, ' ')} {b.isMultiplayer ? '(PvP)' : '(AI)'}
                        </td>
                        <td className="px-4 py-3 font-mono-tech tabular-nums">{b.playerScore} – {b.opponentScore}</td>
                        <td className="px-4 py-3 font-mono-tech tabular-nums text-emerald-400 light:text-emerald-700">+{b.xpEarned}</td>
                        <td className="px-4 py-3">
                          <Badge tone={b.winner === 'player' ? 'lime' : b.winner === 'draw' ? 'warning' : 'danger'}>
                            {b.winner.toUpperCase()}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right text-[var(--text-secondary)] font-mono-tech text-[11px]">
                          {formatDate(b.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ======================== SYSTEM & AUDIT ======================== */}
          {tab === 'system' && (
            <div className="grid lg:grid-cols-12 gap-4 items-start">
              <div className={`${cardBase} lg:col-span-5 p-5 space-y-4`}>
                <h2 className="font-display text-sm font-semibold flex items-center gap-2">
                  <Megaphone className="h-4 w-4" /> Announcement & Live Flags
                </h2>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">Global Announcement Banner</label>
                  <Textarea
                    rows={2}
                    maxLength={220}
                    placeholder="Leave empty to hide banner across the app..."
                    value={settings.announcementText}
                    onChange={(e) => setSettings((s) => ({ ...s, announcementText: e.target.value }))}
                  />
                  <div className="flex items-center gap-1.5 pt-1">
                    {(['info', 'warning', 'success'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, announcementTone: t }))}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] capitalize border cursor-pointer ${
                          settings.announcementTone === t
                            ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] border-transparent font-semibold'
                            : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-subtle)] pt-1">
                  {[
                    { key: 'maintenanceMode' as const, label: 'Maintenance Mode', desc: 'Shows red maintenance notice app-wide', danger: true },
                    { key: 'pvpEnabled' as const, label: 'PvP Matchmaking', desc: 'Allow real-time multiplayer rooms' },
                    { key: 'apexCheckoutEnabled' as const, label: 'Apex Parts Checkout', desc: 'Allow Razorpay purchases' },
                    { key: 'aiCoachEnabled' as const, label: 'AI Coach Assistant', desc: 'Enable AI assistant panel' },
                  ].map((item) => (
                    <div key={item.key} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{item.desc}</div>
                      </div>
                      <SwitchToggle
                        checked={settings[item.key]}
                        danger={item.danger}
                        label={item.label}
                        onChange={(next) => setSettings((s) => ({ ...s, [item.key]: next }))}
                      />
                    </div>
                  ))}
                </div>

                <Button variant="primary" size="sm" loading={savingSettings} onClick={handleSaveSettings}>
                  Save Live Settings
                </Button>
              </div>

              <div className={`${cardBase} lg:col-span-7 overflow-hidden`}>
                <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold flex items-center gap-2">
                    <History className="h-4 w-4" /> Admin Audit Log
                  </h2>
                  <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">Latest {auditLogs.length}</span>
                </div>
                {auditLogs.length === 0 ? (
                  <div className="p-8">
                    <EmptyState icon={<History className="h-4 w-4" />} title="No audit events yet" description="Admin actions like editing XP, granting Apex, or updating flags are recorded here." />
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)] max-h-[500px] overflow-y-auto scrollbar-sleek">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="px-4 py-3 flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="neutral" className="font-mono-tech text-[10px] px-1.5 py-0">{log.action}</Badge>
                            <span className="font-semibold">{log.targetLabel}</span>
                          </div>
                          {log.details && <div className="text-[11px] text-[var(--text-secondary)]">{log.details}</div>}
                        </div>
                        <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] shrink-0 tabular-nums">
                          {formatDateTime(log.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* 3D BLUEPRINT INSPECTOR MODAL */}
      <BlueprintInspectorModal
        robot={inspectedBot}
        ownerLabel={inspectedBot ? `Owner: @${inspectedBot.ownerUsername}` : ''}
        onClose={() => setInspectedBot(null)}
        footerLeft={
          inspectedBot && (
            <Button variant="danger" size="sm" onClick={() => setDeletingRobot(inspectedBot)}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          )
        }
        footerRight={
          inspectedBot && (
            <>
              <Button variant="secondary" size="sm" onClick={() => handleTogglePublishRobot(inspectedBot)}>
                {inspectedBot.isPublished ? 'Unpublish' : 'Publish'}
              </Button>
              <Button variant="primary" size="sm" onClick={() => setInspectedBot(null)}>
                Done
              </Button>
            </>
          )
        }
      />

      {/* EDIT USER MODAL */}
      <ModalShell open={Boolean(editingUser)} onClose={() => !savingUser && setEditingUser(null)} maxWidth="max-w-sm">
        {editingUser && (
          <div className="rounded-2xl p-5 space-y-4 border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold">Edit @{editingUser.username}</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">{editingUser.email}</p>
              </div>
              <button type="button" onClick={() => setEditingUser(null)} className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Total XP (auto-updates Level & Rank)</label>
                <div className="flex gap-1.5">
                  <Input type="number" min={0} value={editXp} onChange={(e) => setEditXp(e.target.value)} />
                  <Button variant="secondary" size="sm" onClick={() => setEditXp(String((Number(editXp) || 0) + 500))}>
                    +500
                  </Button>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Arena ELO</label>
                <div className="flex gap-1.5">
                  <Input type="number" min={0} value={editElo} onChange={(e) => setEditElo(e.target.value)} />
                  <Button variant="secondary" size="sm" onClick={() => setEditElo('1000')}>
                    <RotateCcw className="h-3 w-3" />
                  </Button>
                </div>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
                <span className="flex items-center gap-2 font-medium">
                  <Crown className="h-3.5 w-3.5 text-amber-400" /> Apex Parts Pack
                </span>
                <SwitchToggle checked={editApex} label="Apex Parts Pack" onChange={setEditApex} />
              </div>
              {!editingUser.isAdmin && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
                  <span className="flex items-center gap-2 font-medium">
                    <Ban className="h-3.5 w-3.5 text-red-400" /> Suspended
                  </span>
                  <SwitchToggle checked={editSuspended} danger label="Suspend user" onChange={setEditSuspended} />
                </div>
              )}
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                loading={savingUser}
                onClick={() => handleSaveUser({ resetStory: true })}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Story Progress to Level 1
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setEditingUser(null)}>Cancel</Button>
              <Button variant="primary" size="sm" loading={savingUser} onClick={() => handleSaveUser()}>Save Changes</Button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* DELETE USER CONFIRM */}
      <ModalShell open={Boolean(deletingUser)} onClose={() => !busyDelete && setDeletingUser(null)} maxWidth="max-w-sm">
        {deletingUser && (
          <div className="rounded-2xl p-5 space-y-4 border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-2xl">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold">Delete @{deletingUser.username}?</h3>
              <p className="text-xs text-[var(--text-secondary)]">Permanently removes this user, their robots, battles, and challenge records.</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="sm" disabled={busyDelete} onClick={() => setDeletingUser(null)}>Cancel</Button>
              <Button variant="danger" size="sm" loading={busyDelete} onClick={handleConfirmDeleteUser}>
                <Trash2 className="h-3.5 w-3.5" /> Delete User
              </Button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* DELETE ROBOT CONFIRM */}
      <ModalShell open={Boolean(deletingRobot)} onClose={() => !busyDelete && setDeletingRobot(null)} maxWidth="max-w-sm">
        {deletingRobot && (
          <div className="rounded-2xl p-5 space-y-4 border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-2xl">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold">Delete "{deletingRobot.name}"?</h3>
              <p className="text-xs text-[var(--text-secondary)]">Owned by @{deletingRobot.ownerUsername}. This cannot be undone.</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="sm" disabled={busyDelete} onClick={() => setDeletingRobot(null)}>Cancel</Button>
              <Button variant="danger" size="sm" loading={busyDelete} onClick={handleConfirmDeleteRobot}>
                <Trash2 className="h-3.5 w-3.5" /> Delete Robot
              </Button>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
