import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  KeyRound,
  Loader2,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import PageBackground from '../components/PageBackground';
import { useAuth, formatAuthError } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiFetch } from '../lib/backendClient';
import { TEAMS } from '../data/teams';
import useDocumentTitle from '../hooks/useDocumentTitle';

export default function ProfilePage() {
  useDocumentTitle(
    'Manager Profile & Settings | IPL Auction',
    'Manage your IPL Auction profile, franchise statistics, notifications, theme, and account password.',
    true
  );

  const { user, updateDisplayName, changePassword, deleteAccount } = useAuth();
  const { theme, setTheme } = useTheme();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [favoriteTeam, setFavoriteTeam] = useState('MI');
  const [bio, setBio] = useState('');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState('');
  const [profileError, setProfileError] = useState('');

  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const [inspectedTeamId, setInspectedTeamId] = useState('MI');
  const [teamDetails, setTeamDetails] = useState(null);
  const [teamLoading, setTeamLoading] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadAccountData = useCallback(async () => {
    if (!user?.uid) return;
    setProfileLoading(true);
    setNotifLoading(true);
    try {
      const [profileRes, notifRes] = await Promise.all([
        apiFetch('/api/users/profile').catch(() => null),
        apiFetch('/api/notifications').catch(() => ({ data: [] })),
      ]);
      const data = profileRes?.data;
      if (data) {
        if (data.display_name) setDisplayName(data.display_name);
        if (data.favorite_team_id) {
          setFavoriteTeam(data.favorite_team_id);
          setInspectedTeamId(data.favorite_team_id);
        }
        setBio(data.bio || '');
        if (typeof data.notifications_enabled === 'boolean') {
          setNotificationsEnabled(data.notifications_enabled);
        }
        if (data.theme_preference === 'light' || data.theme_preference === 'dark') {
          setTheme(data.theme_preference);
        }
      }
      setNotifications(Array.isArray(notifRes?.data) ? notifRes.data : []);
    } finally {
      setProfileLoading(false);
      setNotifLoading(false);
    }
  }, [user?.uid, setTheme]);

  useEffect(() => {
    setDisplayName(user?.displayName || '');
    loadAccountData();
  }, [user?.uid, user?.displayName, loadAccountData]);

  useEffect(() => {
    let active = true;
    setTeamLoading(true);
    apiFetch(`/api/teams/${inspectedTeamId}`)
      .then((res) => {
        if (active) setTeamDetails(res?.data || null);
      })
      .catch(() => {
        if (active) setTeamDetails(null);
      })
      .finally(() => {
        if (active) setTeamLoading(false);
      });
    return () => {
      active = false;
    };
  }, [inspectedTeamId]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setProfileError('IPL Fan name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    setProfileError('');
    setProfileStatus('');
    try {
      await apiFetch('/api/users/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: trimmedName,
          favoriteTeam,
          themePreference: theme,
          notificationsEnabled,
          preferredPlatform: 'web',
          bio: bio.trim() || null,
        }),
      });
      await updateDisplayName(trimmedName);
      setProfileStatus('Profile preferences saved to PostgreSQL.');
    } catch (err) {
      setProfileError(formatAuthError(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleMarkNotificationRead = async (notifId) => {
    try {
      await apiFetch(`/api/notifications/${notifId}/read`, { method: 'PATCH' });
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, is_read: true } : n))
      );
    } catch {
      /* ignore non-fatal network error */
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordStatus('');
    if (!currentPassword || newPassword.length < 6) {
      setPasswordError('Enter your current password and a new password (6+ characters).');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus('Password rotated cleanly across active sessions.');
    } catch (err) {
      setPasswordError(formatAuthError(err));
    } finally {
      setSavingPassword(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="min-h-screen bg-transparent text-white relative flex flex-col">
      <PageBackground />
      <Navbar />

      <main id="main-content" className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-24 pb-16 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300">
              Manager Command Center
            </p>
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight mt-1">
              Profile, Preferences & Franchise Insights
            </h1>
          </div>
          <Link
            to="/"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold uppercase tracking-wider text-gray-200 transition-colors"
          >
            ← Back to Auction Hub
          </Link>
        </div>

        {!user ? (
          <div className="rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-8 text-center space-y-4">
            <UserIcon size={36} className="mx-auto text-amber-300" />
            <h2 className="text-lg font-black uppercase">Sign In Required</h2>
            <p className="text-sm text-gray-400 max-w-md mx-auto">
              Sign in with your IPL Auction email account or guest handle on the home page to customize your profile and view notifications.
            </p>
            <Link
              to="/"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-white text-black font-black uppercase tracking-wider text-xs"
            >
              Go to Sign In
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Profile Preferences */}
            <section className="lg:col-span-7 rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <UserIcon size={18} className="text-amber-300" />
                  <h2 className="text-sm font-black uppercase tracking-wider">Manager Identity</h2>
                </div>
                {profileLoading && <Loader2 size={15} className="animate-spin text-gray-400" />}
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Display Name
                    </span>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-sm font-semibold text-white focus:outline-none focus:border-amber-300/60"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Account Email
                    </span>
                    <input
                      type="text"
                      disabled
                      value={user.email || (user.isGuest ? 'Guest Session' : 'No email linked')}
                      className="w-full rounded-xl bg-white/[0.02] border border-white/10 px-3.5 py-2.5 text-sm text-gray-400"
                    />
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Auction Bio
                  </span>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Aggressive death-overs bidder & all-rounder strategist..."
                    className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2 text-sm text-white placeholder:text-gray-400 focus:outline-none focus:border-amber-300/60"
                  />
                </label>

                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                    Favorite IPL Franchise
                  </span>
                  <div className="grid grid-cols-5 gap-2">
                    {TEAMS.map((t) => {
                      const active = favoriteTeam === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setFavoriteTeam(t.id);
                            setInspectedTeamId(t.id);
                          }}
                          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl border text-[11px] font-black transition-all cursor-pointer ${
                            active
                              ? 'bg-amber-400/15 border-amber-300 text-white'
                              : 'bg-white/[0.03] border-white/10 text-gray-400 hover:text-white'
                          }`}
                        >
                          <img src={t.logo} alt={t.name} className="w-4 h-4 object-contain" />
                          <span>{t.shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2.5">
                    <span className="text-xs font-bold text-gray-300">Theme Mode</span>
                    <button
                      type="button"
                      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 text-xs font-bold cursor-pointer"
                    >
                      {theme === 'dark' ? <Moon size={13} /> : <Sun size={13} />}
                      <span className="capitalize">{theme}</span>
                    </button>
                  </div>

                  <label className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2.5 cursor-pointer">
                    <span className="text-xs font-bold text-gray-300">Room Alerts</span>
                    <input
                      type="checkbox"
                      checked={notificationsEnabled}
                      onChange={(e) => setNotificationsEnabled(e.target.checked)}
                      className="w-4 h-4 accent-amber-400"
                    />
                  </label>
                </div>

                {profileError && (
                  <p className="text-xs font-semibold text-red-400">{profileError}</p>
                )}
                {profileStatus && (
                  <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 size={14} /> {profileStatus}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-200 text-black font-black uppercase tracking-wider text-xs inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  {savingProfile && <Loader2 size={14} className="animate-spin" />}
                  <span>Save Preferences</span>
                </button>
              </form>
            </section>

            {/* Security / Change Password */}
            <section className="lg:col-span-5 rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <KeyRound size={18} className="text-amber-300" />
                <h2 className="text-sm font-black uppercase tracking-wider">Account Security</h2>
              </div>

              {user.isGuest ? (
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2">
                  <ShieldCheck size={18} className="text-gray-400" />
                  <p className="text-xs text-gray-300 font-semibold">
                    Guest accounts use ephemeral session tokens without a password. Sign in with Google from the landing page to sync across Web, Android, and iOS.
                  </p>
                </div>
              ) : user.hasPassword === false ? (
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2">
                  <ShieldCheck size={18} className="text-emerald-400" />
                  <p className="text-xs text-gray-300 font-semibold">
                    This account signs in with Google and does not use a local password. Manage sign-in security from your Google Account settings.
                  </p>
                </div>
              ) : (
                <form onSubmit={handlePasswordChange} className="space-y-3">
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    autoComplete="current-password"
                    className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-amber-300/60"
                  />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (6+ characters)"
                    autoComplete="new-password"
                    className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-amber-300/60"
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    autoComplete="new-password"
                    className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-amber-300/60"
                  />
                  {passwordError && (
                    <p className="text-xs font-semibold text-red-400">{passwordError}</p>
                  )}
                  {passwordStatus && (
                    <p className="text-xs font-semibold text-emerald-400">{passwordStatus}</p>
                  )}
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="w-full py-2.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-200 font-black uppercase tracking-wider text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {savingPassword && <Loader2 size={14} className="animate-spin" />}
                    <span>Update Password</span>
                  </button>
                </form>
              )}
            </section>

            {/* Notifications Inbox */}
            <section className="lg:col-span-6 rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Bell size={18} className="text-amber-300" />
                  <h2 className="text-sm font-black uppercase tracking-wider">
                    Notifications ({unreadCount} unread)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={loadAccountData}
                  disabled={notifLoading}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 cursor-pointer"
                  title="Refresh notifications"
                  aria-label="Refresh notifications"
                >
                  <RefreshCw size={14} className={notifLoading ? 'animate-spin' : ''} />
                </button>
              </div>

              {notifications.length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">
                  No notifications yet. Winning bids, room invitations, and auction results appear here.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {notifications.map((item) => (
                    <div
                      key={item.id}
                      className={`p-3 rounded-2xl border transition-colors ${
                        item.is_read
                          ? 'bg-white/[0.02] border-white/5 text-gray-400'
                          : 'bg-amber-400/10 border-amber-300/30 text-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold">{item.title}</p>
                          <p className="text-[11px] text-gray-300 mt-0.5">{item.body}</p>
                        </div>
                        {!item.is_read && (
                          <button
                            type="button"
                            onClick={() => handleMarkNotificationRead(item.id)}
                            className="text-[10px] font-black uppercase tracking-wider text-amber-300 hover:text-white shrink-0 cursor-pointer"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Franchise Stats & 2027 Retentions */}
            <section className="lg:col-span-6 rounded-3xl bg-[#0c0d10]/90 border border-white/10 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Trophy size={18} className="text-amber-300" />
                  <h2 className="text-sm font-black uppercase tracking-wider">
                    Franchise Stats ({inspectedTeamId})
                  </h2>
                </div>
                {teamLoading && <Loader2 size={14} className="animate-spin text-gray-400" />}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {TEAMS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setInspectedTeamId(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer border ${
                      inspectedTeamId === t.id
                        ? 'bg-white text-black border-white'
                        : 'bg-white/5 text-gray-400 border-white/10 hover:text-white'
                    }`}
                  >
                    {t.shortName}
                  </button>
                ))}
              </div>

              {teamDetails && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                      <p className="text-[10px] uppercase text-gray-400 font-bold">Auctions</p>
                      <p className="text-lg font-black">{teamDetails.stats?.appearances ?? 0}</p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                      <p className="text-[10px] uppercase text-gray-400 font-bold">Signed</p>
                      <p className="text-lg font-black">{teamDetails.stats?.totalPlayersSigned ?? 0}</p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                      <p className="text-[10px] uppercase text-gray-400 font-bold">Spent (Cr)</p>
                      <p className="text-lg font-black">
                        ₹{Number(teamDetails.stats?.totalSpentCr ?? 0).toFixed(1)}
                      </p>
                    </div>
                  </div>

                  {teamDetails.retentions2027 && (
                    <div className="rounded-2xl bg-white/[0.02] border border-white/10 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-gray-300">2027 Retained Core</span>
                        <span className="font-mono text-amber-300">
                          Remaining Purse: ₹{teamDetails.retentions2027.remainingPurse} Cr
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(teamDetails.retentions2027.players || []).slice(0, 8).map((p) => (
                          <span
                            key={p.name}
                            className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-gray-200"
                          >
                            {p.name} (₹{p.price} Cr)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Danger Zone: Self-Service Account Deletion */}
            <section
              id="danger-zone"
              className="lg:col-span-12 rounded-3xl bg-red-950/15 border border-red-500/30 p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-red-400">
                    <AlertTriangle size={18} />
                    <h2 className="text-sm font-black uppercase tracking-wider">
                      Danger Zone — Delete Account
                    </h2>
                  </div>
                  <p className="text-xs text-gray-300 max-w-2xl">
                    Permanently remove your IPL Auction account, saved preferences, notification inbox, and active sessions. Anonymized room ledgers remain without your personal identity.
                  </p>
                </div>

                {!deleteOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteOpen(true);
                      setDeleteError('');
                      setDeleteInput('');
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-black text-xs uppercase tracking-wider cursor-pointer shrink-0 transition-colors"
                  >
                    <Trash2 size={14} />
                    <span>Delete My Account</span>
                  </button>
                )}
              </div>

              {deleteOpen && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setDeleteError('');
                    const isGuest = Boolean(user?.isAnonymous || user?.isGuest);
                    const needsPassword = !isGuest && user?.hasPassword !== false;
                    if (!needsPassword) {
                      if (deleteInput.trim().toUpperCase() !== 'DELETE') {
                        setDeleteError(
                          isGuest
                            ? 'Type DELETE to permanently close your guest session.'
                            : 'Type DELETE to permanently delete your account.'
                        );
                        return;
                      }
                    } else if (!deleteInput) {
                      setDeleteError('Enter your current password to confirm account deletion.');
                      return;
                    }

                    setDeleteBusy(true);
                    try {
                      await deleteAccount(
                        needsPassword ? { password: deleteInput } : { confirm: 'DELETE' }
                      );
                    } catch (err) {
                      setDeleteError(formatAuthError(err) || 'Unable to delete account right now.');
                    } finally {
                      setDeleteBusy(false);
                    }
                  }}
                  className="pt-3 border-t border-red-500/20 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                >
                  <div className="sm:col-span-7">
                    <input
                      type={
                        user?.isAnonymous || user?.isGuest || user?.hasPassword === false
                          ? 'text'
                          : 'password'
                      }
                      value={deleteInput}
                      onChange={(e) => setDeleteInput(e.target.value)}
                      placeholder={
                        user?.isAnonymous || user?.isGuest || user?.hasPassword === false
                          ? 'Type DELETE to confirm'
                          : 'Enter your current password to confirm'
                      }
                      className="w-full rounded-xl bg-black/60 border border-red-500/35 px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:outline-none focus:border-red-400"
                    />
                  </div>
                  <div className="sm:col-span-5 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deleteBusy}
                      onClick={() => {
                        setDeleteOpen(false);
                        setDeleteInput('');
                        setDeleteError('');
                      }}
                      className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-gray-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={deleteBusy}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {deleteBusy && <Loader2 size={14} className="animate-spin" />}
                      <span>Confirm Delete</span>
                    </button>
                  </div>
                  {deleteError && (
                    <p className="sm:col-span-12 text-xs font-semibold text-red-400">{deleteError}</p>
                  )}
                </form>
              )}
            </section>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
