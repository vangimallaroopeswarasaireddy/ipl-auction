import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  ATTRIBUTION,
  DEVELOPER,
  DEVELOPER_NOTE,
  TEAMS,
  WHAT_POWERS_PLATFORM,
} from '../../../shared/index.js';
import { TeamCrestBadge } from '../components/TeamCrestBadge';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchNotifications,
  markNotificationRead,
  submitUserFeedback,
} from '../services/directoryApi';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

export function ProfileSettingsScreen({ navigation }: any) {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const { isTablet } = useResponsive();
  const {
    user,
    favoriteTeam,
    notificationsEnabled,
    pushStatus,
    updateDisplayName,
    changePassword,
    setFavoriteTeam,
    setNotificationsEnabled,
    logout,
    deleteAccount,
  } = useAuth();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifRefreshing, setNotifRefreshing] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordErr, setPasswordErr] = useState<string | null>(null);

  const [supportMessage, setSupportMessage] = useState('');
  const [supportStatus, setSupportStatus] = useState<string | null>(null);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    if (!user || user.id.startsWith('local_guest_')) {
      setNotifications([]);
      return;
    }
    setNotifRefreshing(true);
    try {
      const rows = await fetchNotifications();
      setNotifications(rows);
    } finally {
      setNotifRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    setDisplayName(user?.displayName || '');
    loadInbox();
  }, [user?.uid, user?.displayName, loadInbox]);

  const handleSaveName = async () => {
    setSavedMsg(null);
    try {
      await updateDisplayName(displayName);
      setSavedMsg('Profile synchronized across Web, Android & iOS.');
      setTimeout(() => setSavedMsg(null), 3000);
    } catch (e: any) {
      setPasswordErr(e?.message || 'Could not update display name.');
    }
  };

  const handleMarkRead = async (id: string) => {
    const ok = await markNotificationRead(id);
    if (ok) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    }
  };

  const handleChangePassword = async () => {
    setPasswordErr(null);
    setPasswordMsg(null);
    if (!currentPassword || newPassword.length < 6) {
      setPasswordErr('Enter your current password and a new password (6+ chars).');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordErr('New password and confirmation do not match.');
      return;
    }
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg('Password updated across active devices.');
    } catch (e: any) {
      setPasswordErr(e?.message || 'Could not update password.');
    }
  };

  const handleSendSupport = async () => {
    if (supportMessage.trim().length < 3) {
      setSupportStatus('Enter at least 3 characters to send feedback.');
      return;
    }
    try {
      await submitUserFeedback({
        category: 'general',
        rating: 5,
        message: supportMessage.trim(),
      });
      setSupportMessage('');
      setSupportStatus('Feedback recorded. Thank you!');
    } catch {
      setSupportStatus('Could not reach backend right now.');
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteErr(null);
    const needsPassword = !user?.isAnonymous && !user?.isGuest && user?.hasPassword !== false;
    if (!needsPassword) {
      if (deleteInput.trim().toUpperCase() !== 'DELETE') {
        setDeleteErr(
          user?.isAnonymous || user?.isGuest
            ? 'Type DELETE to permanently remove this guest session.'
            : 'Type DELETE to permanently delete your account.'
        );
        return;
      }
    } else if (!deleteInput) {
      setDeleteErr('Enter your account password to confirm permanent deletion.');
      return;
    }

    setDeleteBusy(true);
    try {
      await deleteAccount(
        needsPassword ? { password: deleteInput } : { confirm: 'DELETE' }
      );
    } catch (e: any) {
      setDeleteErr(e?.message || 'Unable to delete account right now.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={[styles.scroll, isTablet && styles.scrollTablet]}>
        <View style={[styles.container, isTablet && { maxWidth: 820 }]}>
          <Text style={[styles.title, { color: colors.text }]}>Profile &amp; Settings</Text>

          {/* Manager Account Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={[styles.cardHeading, { color: colors.text }]}>
                  {user?.displayName || 'Manager'}
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                  {user?.email || (user?.isAnonymous ? 'Guest Session' : 'Authenticated Account')}
                </Text>
              </View>
              <TeamCrestBadge teamId={favoriteTeam} size="md" />
            </View>

            <View style={styles.nameRow}>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Update manager display name"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />
              <TouchableOpacity
                onPress={handleSaveName}
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.saveText}>Save</Text>
              </TouchableOpacity>
            </View>
            {savedMsg && <Text style={[styles.savedNote, { color: colors.success }]}>{savedMsg}</Text>}

            <Text style={[styles.sectionKicker, { color: colors.textMuted }]}>
              FAVORITE FRANCHISE
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
              {TEAMS.map((t) => {
                const active = favoriteTeam === t.id;
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => setFavoriteTeam(t.id)}
                    style={[
                      styles.teamBtn,
                      {
                        borderColor: active ? colors.accent : colors.border,
                        backgroundColor: active ? colors.badgeBg : 'transparent',
                      },
                    ]}
                  >
                    <TeamCrestBadge teamId={t.id} size="sm" />
                    <Text style={[styles.teamLabel, { color: colors.text }]}>{t.id}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Preferences Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <Text style={[styles.switchTitle, { color: colors.text }]}>
                  Dark Stadium Theme
                </Text>
                <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                  {isDark ? 'Midnight Dark active' : 'Daylight Light active'}
                </Text>
              </View>
              <Switch
                value={isDark}
                onValueChange={toggleTheme}
                trackColor={{ true: colors.accent, false: colors.surfaceAlt }}
              />
            </View>

            <View style={[styles.switchRow, styles.dividerTop, { borderColor: colors.border }]}>
              <View style={styles.flex}>
                <Text style={[styles.switchTitle, { color: colors.text }]}>
                  Live Push Notifications
                </Text>
                <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                  Room start &amp; outbid alerts ({pushStatus})
                </Text>
              </View>
              <Switch
                value={notificationsEnabled}
                onValueChange={(v) => {
                  void setNotificationsEnabled(v);
                }}
                trackColor={{ true: colors.primary, false: colors.surfaceAlt }}
              />
            </View>

            <TouchableOpacity
              onPress={logout}
              style={[styles.logoutBtn, { borderColor: 'rgba(239,68,68,0.35)' }]}
            >
              <Ionicons name="log-out-outline" size={18} color="#EF4444" />
              <Text style={styles.logoutText}>Sign Out</Text>
            </TouchableOpacity>
          </View>

          {/* Security / Change Password Card */}
          {!user?.isAnonymous && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.sectionKicker, { color: colors.textMuted }]}>
                ACCOUNT SECURITY
              </Text>
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                secureTextEntry
                placeholder="Current password"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                placeholder="New password (6+ characters)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                placeholder="Confirm new password"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />
              {passwordErr && <Text style={styles.errText}>{passwordErr}</Text>}
              {passwordMsg && (
                <Text style={[styles.savedNote, { color: colors.success }]}>{passwordMsg}</Text>
              )}
              <TouchableOpacity
                onPress={handleChangePassword}
                style={[styles.secondaryBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.accentText }]}>
                  Update Password
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Notifications Inbox */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionKicker, { color: colors.textMuted }]}>
                NOTIFICATIONS INBOX
              </Text>
              <TouchableOpacity onPress={loadInbox} disabled={notifRefreshing}>
                <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '800' }}>
                  {notifRefreshing ? 'Refreshing...' : 'Refresh'}
                </Text>
              </TouchableOpacity>
            </View>
            {notifications.length === 0 ? (
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                No notifications yet. Winning bids and room alerts will appear here.
              </Text>
            ) : (
              notifications.slice(0, 6).map((n) => (
                <View
                  key={n.id}
                  style={[
                    styles.notifRow,
                    {
                      borderColor: colors.border,
                      backgroundColor: n.is_read ? 'transparent' : colors.badgeBg,
                    },
                  ]}
                >
                  <View style={styles.flex}>
                    <Text style={[styles.switchTitle, { color: colors.text }]}>{n.title}</Text>
                    <Text style={[styles.switchSub, { color: colors.textMuted }]}>{n.body}</Text>
                  </View>
                  {!n.is_read && (
                    <TouchableOpacity onPress={() => handleMarkRead(n.id)}>
                      <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '800' }}>
                        Mark read
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}
          </View>

          {/* Help & Feedback */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionKicker, { color: colors.textMuted }]}>
              HELP &amp; FEEDBACK
            </Text>
            <TextInput
              value={supportMessage}
              onChangeText={setSupportMessage}
              multiline
              placeholder="Report an issue, request a feature, or ask for help..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text, minHeight: 70 },
              ]}
            />
            {supportStatus && (
              <Text style={[styles.cardSub, { color: colors.accent }]}>{supportStatus}</Text>
            )}
            <TouchableOpacity
              onPress={handleSendSupport}
              style={[styles.secondaryBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={styles.saveText}>Send Feedback</Text>
            </TouchableOpacity>
          </View>

          {/* Danger Zone: Self-Service Account Deletion */}
          {user && !user.id.startsWith('local_guest_') && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: 'rgba(239,68,68,0.35)' },
              ]}
            >
              <Text style={[styles.sectionKicker, { color: '#EF4444' }]}>
                DANGER ZONE • ACCOUNT DELETION
              </Text>
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                Permanently delete your account, profile preferences, tokens, and personal notification history. Anonymized room ledgers are preserved without your identity.
              </Text>
              {!deleteConfirmOpen ? (
                <TouchableOpacity
                  onPress={() => {
                    setDeleteConfirmOpen(true);
                    setDeleteErr(null);
                    setDeleteInput('');
                  }}
                  style={[styles.logoutBtn, { borderColor: 'rgba(239,68,68,0.45)' }]}
                >
                  <Ionicons name="trash-outline" size={16} color="#EF4444" />
                  <Text style={styles.logoutText}>Delete My Account</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ gap: 8 }}>
                  <TextInput
                    value={deleteInput}
                    onChangeText={setDeleteInput}
                    secureTextEntry={!user.isAnonymous && !user.isGuest && user.hasPassword !== false}
                    autoCapitalize={
                      user.isAnonymous || user.isGuest || user.hasPassword === false
                        ? 'characters'
                        : 'none'
                    }
                    placeholder={
                      user.isAnonymous || user.isGuest || user.hasPassword === false
                        ? 'Type DELETE to confirm'
                        : 'Enter your current password to confirm'
                    }
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: 'rgba(239,68,68,0.45)',
                        color: colors.text,
                      },
                    ]}
                  />
                  {deleteErr && <Text style={styles.errText}>{deleteErr}</Text>}
                  <View style={styles.nameRow}>
                    <TouchableOpacity
                      disabled={deleteBusy}
                      onPress={() => {
                        setDeleteConfirmOpen(false);
                        setDeleteInput('');
                        setDeleteErr(null);
                      }}
                      style={[
                        styles.saveBtn,
                        { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, paddingVertical: 11 },
                      ]}
                    >
                      <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={deleteBusy}
                      onPress={handleDeleteAccount}
                      style={[styles.saveBtn, { flex: 1, backgroundColor: '#DC2626', alignItems: 'center', paddingVertical: 11 }]}
                    >
                      <Text style={styles.saveText}>
                        {deleteBusy ? 'Deleting...' : 'Confirm Permanent Delete'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Role-gated Admin Console Link */}
          {Array.isArray(user?.roles) &&
            user.roles.some((r: string) => ['super_admin', 'admin', 'moderator', 'analyst', 'support'].includes(r)) && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Open Admin Console"
                onPress={() => navigation?.navigate?.('Admin')}
                style={[styles.card, { backgroundColor: colors.card, borderColor: colors.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
              >
                <View>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>Admin Console</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>Manage players, teams, rooms & AI bots</Text>
                </View>
                <Ionicons name="shield-checkmark" size={22} color={colors.accent} />
              </TouchableOpacity>
            )}

          {/* Developer Identity & Note */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.devBadge, { color: colors.accent }]}>
              {DEVELOPER_NOTE.heading}
            </Text>
            <Text style={[styles.devName, { color: colors.text }]}>{DEVELOPER.name}</Text>
            <Text style={[styles.devMeta, { color: colors.primary }]}>
              {DEVELOPER.role} • {DEVELOPER.projectName}
            </Text>
            <Text style={[styles.devMeta, { color: colors.textMuted }]}>
              {DEVELOPER.degree} (Batch {DEVELOPER.batch}) • {DEVELOPER.college}
            </Text>

            <View style={styles.noteParas}>
              {DEVELOPER_NOTE.paragraphs.map((p, i) => (
                <Text key={i} style={[styles.notePara, { color: colors.textMuted }]}>
                  {p}
                </Text>
              ))}
            </View>

            <Text style={[styles.sectionKicker, { color: colors.textMuted, marginTop: 6 }]}>
              WHAT POWERS THIS PLATFORM
            </Text>
            <View style={styles.chipsWrap}>
              {WHAT_POWERS_PLATFORM.map((item) => (
                <View
                  key={item}
                  style={[styles.powerChip, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <Text style={[styles.powerText, { color: colors.text }]}>• {item}</Text>
                </View>
              ))}
            </View>

            <Text style={[styles.attribText, { color: colors.textMuted }]}>
              {ATTRIBUTION.notice}
            </Text>
          </View>

          {/* Legal, Privacy & Credits Links */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionKicker, { color: colors.textMuted }]}>
              LEGAL, PRIVACY &amp; CREDITS
            </Text>
            <View style={styles.chipsWrap}>
              {[
                { label: 'Privacy Policy', url: 'https://ipl-auction-web-fncs.onrender.com/privacy' },
                { label: 'Terms of Service', url: 'https://ipl-auction-web-fncs.onrender.com/terms' },
                { label: 'Cookie Policy', url: 'https://ipl-auction-web-fncs.onrender.com/cookie-policy' },
                { label: 'Photo & Font Credits', url: 'https://ipl-auction-web-fncs.onrender.com/credits' },
                { label: 'Support', url: 'https://ipl-auction-web-fncs.onrender.com/support' },
              ].map((link) => (
                <TouchableOpacity
                  key={link.url}
                  accessibilityRole="link"
                  accessibilityLabel={`Open ${link.label}`}
                  onPress={() => {
                    Linking.openURL(link.url).catch(() => {});
                  }}
                  style={[styles.powerChip, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <Text style={[styles.powerText, { color: colors.primary }]}>{link.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.cardSub, { color: colors.textMuted }]}>
              Unofficial fan-made cricket auction simulator. Contact: {DEVELOPER.contactEmail}
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 32 },
  scrollTablet: { alignItems: 'center' },
  container: { width: '100%', gap: 14 },
  title: { fontSize: 24, fontWeight: '900' },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardHeading: { fontSize: 18, fontWeight: '900' },
  cardSub: { fontSize: 12, marginTop: 2 },
  nameRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  saveBtn: { borderRadius: 12, paddingHorizontal: 18, justifyContent: 'center' },
  saveText: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  savedNote: { fontSize: 12, fontWeight: '700' },
  sectionKicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  hList: { gap: 8 },
  teamBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 6,
    paddingRight: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  teamLabel: { fontSize: 12, fontWeight: '800' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  dividerTop: { borderTopWidth: 1, paddingTop: 12 },
  switchTitle: { fontSize: 14, fontWeight: '700' },
  switchSub: { fontSize: 11, marginTop: 2 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: 'rgba(239,68,68,0.1)',
    marginTop: 4,
  },
  logoutText: { color: '#EF4444', fontSize: 13, fontWeight: '800' },
  errText: { color: '#F87171', fontSize: 12, fontWeight: '700' },
  secondaryBtn: { borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  secondaryBtnText: { fontSize: 13, fontWeight: '800' },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  devBadge: { fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  devName: { fontSize: 18, fontWeight: '900' },
  devMeta: { fontSize: 12, fontWeight: '600' },
  noteParas: { gap: 6, marginTop: 4 },
  notePara: { fontSize: 12.5, lineHeight: 19 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  powerChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  powerText: { fontSize: 11, fontWeight: '700' },
  attribText: { fontSize: 11, lineHeight: 16, marginTop: 6, fontStyle: 'italic' },
});
