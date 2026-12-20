import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Lock, LogIn, ShieldAlert, LogOut, Sun, Moon } from 'lucide-react';
import { Glass, Button, Input } from 'glisse';
import { useAuth, formatAuthError } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import useDocumentTitle from '../hooks/useDocumentTitle';
import { adminApi, hasAdminPanelAccess } from '../lib/adminApi';
import '../components/admin/AdminGlisseTheme.css';

import AdminSidebarLayout, { ADMIN_NAV_ITEMS } from '../components/admin/AdminSidebarLayout';
import AdminDashboardView from '../components/admin/AdminDashboardView';
import AnalyticsView from '../components/admin/AnalyticsView';
import PlayerManagementView from '../components/admin/PlayerManagementView';
import TeamManagementView from '../components/admin/TeamManagementView';
import UserManagementView from '../components/admin/UserManagementView';
import AuctionsRoomsView from '../components/admin/AuctionsRoomsView';
import AiBotsView from '../components/admin/AiBotsView';
import {
  NotificationsAdminView,
  ReportsExportView,
  AuditLogsView,
  SystemHealthView,
  PermissionsMatrixView,
  SettingsAdminView,
} from '../components/admin/OperationsViews';
import FeedbacksTab from '../components/admin/FeedbacksTab';
import DeleteConfirmModal from '../components/admin/DeleteConfirmModal';

const CATEGORIES = [
  { id: 'all', label: 'All Categories' },
  { id: 'general', label: 'General' },
  { id: 'bug', label: 'Bug Report' },
  { id: 'feature', label: 'Feature' },
  { id: 'ui', label: 'UI / UX' },
];

const WORKFLOW_STATUSES = [
  { id: 'all', label: 'All Statuses' },
  { id: 'new', label: 'New' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'starred', label: 'Starred' },
];

const VALID_TABS = new Set(ADMIN_NAV_ITEMS.map((i) => i.id));
const FEEDBACKS_PER_PAGE = 8;

const getFeedbackCategoryStyle = (category = 'general') => {
  switch (String(category).toLowerCase()) {
    case 'bug': return { badge: 'bg-rose-500/10 text-rose-400 border-rose-500/20', dot: 'bg-rose-400', label: 'Bug Report' };
    case 'feature': return { badge: 'bg-sky-500/10 text-sky-400 border-sky-500/20', dot: 'bg-sky-400', label: 'Feature' };
    case 'ui': return { badge: 'bg-purple-500/10 text-purple-400 border-purple-500/20', dot: 'bg-purple-400', label: 'UI / UX' };
    default: return { badge: 'bg-amber-500/10 text-amber-400 border-amber-500/20', dot: 'bg-amber-400', label: 'General' };
  }
};

const getFeedbackStatusStyle = (status = 'new') => {
  switch (String(status).toLowerCase()) {
    case 'resolved': return 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400';
    case 'in_progress': return 'bg-amber-500/10 border-amber-500/25 text-amber-400';
    default: return 'bg-blue-500/10 border-blue-500/25 text-blue-400';
  }
};

export default function AdminPanel() {
  useDocumentTitle('Admin Console | IPL Auction', 'IPL Auction Administration Platform.', true);
  const navigate = useNavigate();
  const { tab: routeTab } = useParams();
  const { user, loginWithEmail, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const adminEmailEnv = import.meta.env.VITE_ADMIN_EMAIL;
  const isAdmin = useMemo(() => hasAdminPanelAccess(user, adminEmailEnv), [user, adminEmailEnv]);

  const activeTab = useMemo(() => {
    if (!routeTab || routeTab === 'overview' || routeTab === 'login') return 'dashboard';
    return VALID_TABS.has(routeTab) ? routeTab : 'dashboard';
  }, [routeTab]);

  const [refreshNonce, setRefreshNonce] = useState(0);
  const [toast, setToast] = useState('');
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminLoginError, setAdminLoginError] = useState('');
  const [isAdminSigningIn, setIsAdminSigningIn] = useState(false);

  // Feedbacks tab state (real PostgreSQL persistence including adminNote & isStarred)
  const [feedbacks, setFeedbacks] = useState([]);
  const [fbLoading, setFbLoading] = useState(false);
  const [fbError, setFbError] = useState('');
  const [feedbackSearch, setFeedbackSearch] = useState('');
  const [feedbackCategory, setFeedbackCategory] = useState('all');
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState('all');
  const [feedbackStarFilter, setFeedbackStarFilter] = useState(0);
  const [feedbackPage, setFeedbackPage] = useState(1);
  const [expandedFeedbackIds, setExpandedFeedbackIds] = useState(() => new Set());
  const [savingNoteId, setSavingNoteId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const loadFeedbacks = useCallback(async () => {
    if (!isAdmin) return;
    setFbLoading(true);
    setFbError('');
    try {
      const res = await adminApi.listFeedbacks();
      setFeedbacks(
        (res.data || []).map((f) => ({
          ...f,
          userName: f.user_name || f.userName || 'Anonymous',
          feedback: f.feedback || f.message || '',
          createdAt: f.createdAt || f.created_at || null,
          adminNote: f.admin_note ?? f.adminNote ?? '',
          isStarred: Boolean(f.is_starred ?? f.isStarred),
        }))
      );
    } catch (err) {
      setFbError(err?.message || 'Failed to load feedbacks.');
    } finally {
      setFbLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin && activeTab === 'feedbacks') {
      void loadFeedbacks();
    }
  }, [isAdmin, activeTab, refreshNonce, loadFeedbacks]);

  const handleSelectTab = (nextTab) => {
    navigate(nextTab === 'dashboard' ? '/admin/dashboard' : `/admin/${nextTab}`);
  };

  const handleUpdateFeedback = async (id, patch) => {
    setSavingNoteId(id);
    setFbError('');
    try {
      const res = await adminApi.updateFeedback(id, patch);
      const updated = res.data;
      setFeedbacks((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                ...updated,
                userName: updated.user_name || updated.userName || item.userName || 'Anonymous',
                feedback: updated.feedback || updated.message || item.feedback || '',
                createdAt: updated.createdAt || updated.created_at || item.createdAt || null,
                adminNote: updated.admin_note ?? updated.adminNote ?? '',
                isStarred: Boolean(updated.is_starred ?? updated.isStarred),
              }
            : item
        )
      );
      showToast('Feedback updated in PostgreSQL.');
    } catch (err) {
      setFbError(err?.message || 'Failed to update feedback.');
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleDeleteFeedback = async (id) => {
    setIsDeleting(true);
    setFbError('');
    try {
      await adminApi.deleteFeedback(id);
      setFeedbacks((prev) => prev.filter((f) => f.id !== id));
      showToast('Feedback entry removed.');
    } catch (err) {
      setFbError(err?.message || 'Failed to delete feedback entry.');
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  const filteredFeedbacks = useMemo(() => {
    let list = [...feedbacks];
    if (feedbackSearch.trim()) {
      const q = feedbackSearch.toLowerCase();
      list = list.filter(
        (f) =>
          String(f.feedback || f.message || '').toLowerCase().includes(q) ||
          String(f.userName || '').toLowerCase().includes(q) ||
          String(f.email || '').toLowerCase().includes(q) ||
          String(f.adminNote || '').toLowerCase().includes(q)
      );
    }
    if (feedbackCategory !== 'all') {
      list = list.filter((f) => String(f.category || '').toLowerCase() === feedbackCategory);
    }
    if (feedbackStatusFilter === 'starred') {
      list = list.filter((f) => f.isStarred);
    } else if (feedbackStatusFilter !== 'all') {
      list = list.filter((f) => f.status === feedbackStatusFilter);
    }
    if (feedbackStarFilter > 0) {
      list = list.filter((f) => Number(f.rating || 0) === feedbackStarFilter);
    }
    list.sort((a, b) => new Date(b.createdAt || b.created_at || 0).getTime() - new Date(a.createdAt || a.created_at || 0).getTime());
    return list;
  }, [feedbacks, feedbackSearch, feedbackCategory, feedbackStatusFilter, feedbackStarFilter]);

  const totalFeedbackPages = Math.max(1, Math.ceil(filteredFeedbacks.length / FEEDBACKS_PER_PAGE));
  const safeFeedbackPage = Math.min(feedbackPage, totalFeedbackPages);
  const paginatedFeedbacks = filteredFeedbacks.slice(
    (safeFeedbackPage - 1) * FEEDBACKS_PER_PAGE,
    safeFeedbackPage * FEEDBACKS_PER_PAGE
  );

  // Unauthenticated lock screen (Glisse Liquid Glass)
  if (!user) {
    return (
      <div className="admin-glisse-root min-h-screen flex items-center justify-center p-4" data-theme={isDark ? 'dark' : 'light'}>
        <div className="admin-glisse-backdrop" data-glisse-backdrop="" aria-hidden="true" />
        <div className="fixed top-4 right-4 z-20">
          <Button
            icon={isDark ? <Sun stroke="currentColor" /> : <Moon stroke="currentColor" />}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={toggleTheme}
          />
        </div>
        <Glass
          variant="regular"
          style={{ borderRadius: 28, padding: 32, width: '100%', maxWidth: 430, position: 'relative', zIndex: 10 }}
        >
          <div className="text-center">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/35 flex items-center justify-center mx-auto mb-4 text-amber-400">
              <Lock size={22} />
            </div>
            <h1 className="font-pixel text-lg uppercase tracking-tight admin-glisse-heading mb-2">
              Admin Portal Access
            </h1>
            <p className="text-xs admin-glisse-muted mb-6">
              Sign in with an authorized administrator account to manage IPL Auction.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAdminLoginError('');
                setIsAdminSigningIn(true);
                try {
                  await loginWithEmail(adminEmailInput, adminPasswordInput);
                } catch (err) {
                  setAdminLoginError(formatAuthError(err));
                } finally {
                  setIsAdminSigningIn(false);
                }
              }}
              className="space-y-3 text-left"
            >
              <Input
                type="email"
                required
                size="lg"
                aria-label="Administrator email"
                value={adminEmailInput}
                onValueChange={setAdminEmailInput}
                placeholder="Admin Email"
              />
              <Input
                type="password"
                required
                size="lg"
                aria-label="Administrator password"
                value={adminPasswordInput}
                onValueChange={setAdminPasswordInput}
                placeholder="Password"
              />
              {adminLoginError && (
                <p role="alert" className="text-[11px] text-red-400 font-semibold text-center">
                  {adminLoginError}
                </p>
              )}
              <div className="pt-1">
                <Button
                  type="submit"
                  variant="filled"
                  size="lg"
                  loading={isAdminSigningIn}
                  icon={<LogIn stroke="currentColor" />}
                  style={{ width: '100%' }}
                >
                  {isAdminSigningIn ? 'Signing In...' : 'Sign In to Admin Portal'}
                </Button>
              </div>
            </form>
            <div className="mt-6 pt-5 border-t border-white/10">
              <Link to="/" className="text-xs font-semibold admin-glisse-muted hover:underline uppercase tracking-wider">
                ← Back to Landing Page
              </Link>
            </div>
          </div>
        </Glass>
      </div>
    );
  }

  // Signed in without admin role (Glisse Liquid Glass)
  if (!isAdmin) {
    return (
      <div className="admin-glisse-root min-h-screen flex items-center justify-center p-4" data-theme={isDark ? 'dark' : 'light'}>
        <div className="admin-glisse-backdrop" data-glisse-backdrop="" aria-hidden="true" />
        <Glass
          variant="regular"
          style={{ borderRadius: 28, padding: 32, width: '100%', maxWidth: 430, position: 'relative', zIndex: 10 }}
        >
          <div className="text-center space-y-4">
            <ShieldAlert size={32} className="mx-auto text-red-400" />
            <h1 className="font-pixel text-lg uppercase admin-glisse-heading">Access Denied</h1>
            <p className="text-xs admin-glisse-muted">
              Your account ({user.displayName || user.email}) does not hold an administrator role. Backend authorization strictly enforces all admin endpoints.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <Link to="/">
                <Button>Home</Button>
              </Link>
              <Button destructive icon={<LogOut stroke="currentColor" />} onClick={logout}>
                Sign Out
              </Button>
            </div>
          </div>
        </Glass>
      </div>
    );
  }

  const pageMeta = ADMIN_NAV_ITEMS.find((i) => i.id === activeTab) || ADMIN_NAV_ITEMS[0];

  return (
    <AdminSidebarLayout
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      user={user}
      onLogout={logout}
      onRefresh={() => setRefreshNonce((n) => n + 1)}
      refreshing={fbLoading}
      pageTitle={pageMeta.label}
    >
      {toast && (
        <Glass
          variant="regular"
          tint="#10b981"
          role="status"
          style={{ borderRadius: 16, padding: '10px 16px', marginBottom: 16 }}
        >
          <span className="text-xs font-bold text-emerald-400">{toast}</span>
        </Glass>
      )}

      {activeTab === 'dashboard' && <AdminDashboardView onNavigate={handleSelectTab} refreshNonce={refreshNonce} />}
      {activeTab === 'analytics' && <AnalyticsView refreshNonce={refreshNonce} />}
      {activeTab === 'players' && <PlayerManagementView user={user} refreshNonce={refreshNonce} onToast={showToast} />}
      {activeTab === 'teams' && <TeamManagementView user={user} refreshNonce={refreshNonce} onToast={showToast} />}
      {activeTab === 'users' && <UserManagementView user={user} refreshNonce={refreshNonce} onToast={showToast} />}
      {activeTab === 'auctions' && <AuctionsRoomsView mode="auctions" user={user} refreshNonce={refreshNonce} onToast={showToast} />}
      {activeTab === 'rooms' && <AuctionsRoomsView mode="rooms" user={user} refreshNonce={refreshNonce} onToast={showToast} />}
      {activeTab === 'ai-bots' && <AiBotsView user={user} refreshNonce={refreshNonce} onToast={showToast} />}
      {activeTab === 'notifications' && <NotificationsAdminView refreshNonce={refreshNonce} onToast={showToast} />}
      {activeTab === 'reports' && <ReportsExportView user={user} />}
      {activeTab === 'audit-logs' && <AuditLogsView refreshNonce={refreshNonce} />}
      {activeTab === 'system-health' && <SystemHealthView refreshNonce={refreshNonce} />}
      {activeTab === 'permissions' && <PermissionsMatrixView onToast={showToast} />}
      {activeTab === 'settings' && <SettingsAdminView refreshNonce={refreshNonce} onToast={showToast} />}

      {activeTab === 'feedbacks' && (
        <div className="space-y-4">
          {fbError && <div role="alert" className="rounded-xl bg-[#0c0d10] border border-red-500/30 p-3 text-xs font-bold text-red-400">{fbError}</div>}
          <FeedbacksTab
            feedbacks={feedbacks}
            filteredFeedbacks={filteredFeedbacks}
            paginatedFeedbacks={paginatedFeedbacks}
            feedbackSearch={feedbackSearch}
            setFeedbackSearch={(val) => {
              setFeedbackSearch(val);
              setFeedbackPage(1);
            }}
            feedbackStatusFilter={feedbackStatusFilter}
            setFeedbackStatusFilter={(val) => {
              setFeedbackStatusFilter(val);
              setFeedbackPage(1);
            }}
            feedbackCategory={feedbackCategory}
            setFeedbackCategory={(val) => {
              setFeedbackCategory(val);
              setFeedbackPage(1);
            }}
            feedbackStarFilter={feedbackStarFilter}
            setFeedbackStarFilter={(val) => {
              setFeedbackStarFilter(val);
              setFeedbackPage(1);
            }}
            feedbackPage={safeFeedbackPage}
            setFeedbackPage={setFeedbackPage}
            totalFeedbackPages={totalFeedbackPages}
            feedbacksPerPage={FEEDBACKS_PER_PAGE}
            savingNoteId={savingNoteId}
            expandedFeedbackIds={expandedFeedbackIds}
            setExpandedFeedbackIds={setExpandedFeedbackIds}
            handleUpdateFeedback={handleUpdateFeedback}
            setDeleteTarget={setDeleteTarget}
            formatDate={(ts) => (ts ? new Date(ts).toLocaleString() : '—')}
            categories={CATEGORIES}
            workflowStatuses={WORKFLOW_STATUSES}
            getFeedbackCategoryStyle={getFeedbackCategoryStyle}
            getFeedbackStatusStyle={getFeedbackStatusStyle}
          />
          <DeleteConfirmModal
            deleteTarget={deleteTarget}
            isDeleting={isDeleting}
            onConfirm={() => {
              if (deleteTarget?.id) {
                void handleDeleteFeedback(deleteTarget.id);
              }
            }}
            onCancel={() => {
              if (!isDeleting) setDeleteTarget(null);
            }}
          />
        </div>
      )}
    </AdminSidebarLayout>
  );
}
