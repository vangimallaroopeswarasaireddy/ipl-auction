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
  applyDownloadedAppUpdate,
  checkAndDownloadAppUpdate,
  getAppVersionLabel,
} from '../services/appUpdates';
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
    setFavoriteTeam,
    setNotificationsEnabled,
    logout,
  } = useAuth();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [nameErr, setNameErr] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifRefreshing, setNotifRefreshing] = useState(false);

  const [supportMessage, setSupportMessage] = useState('');
  const [supportStatus, setSupportStatus] = useState<string | null>(null);

  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [updateNote, setUpdateNote] = useState<string | null>(null);

  const handleCheckUpdates = async () => {
    setUpdateChecking(true);
    setUpdateNote('Checking for updates...');
    try {
      const res = await checkAndDownloadAppUpdate();
      setUpdateNote(res.message);
      setUpdateReady(res.status === 'ready');
    } finally {
      setUpdateChecking(false);
    }
  };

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
    setNameErr(null);
    if (!displayName.trim()) {
      setNameErr('Please enter a manager display name.');
      return;
    }
    try {
      await updateDisplayName(displayName);
      setSavedMsg('IPL Fan name saved.');
      setTimeout(() => setSavedMsg(null), 3000);
    } catch (e: any) {
      setNameErr(e?.message || 'Could not update display name.');
    }
  };

  const handleMarkRead = async (id: string) => {
    const ok = await markNotificationRead(id);
    if (ok) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={[styles.scroll, isTablet && styles.scrollTablet]}>
        <View style={[styles.container, isTablet && { maxWidth: 820 }]}>
          <Text style={[styles.title, { color: colors.text }]}>Profile &amp; Settings</Text>

          {/* Manager Profile Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={[styles.cardHeading, { color: colors.text }]}>
                  {user?.displayName || 'IPL Fan'}
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                  {user?.email || (user?.isAnonymous ? 'Guest Session' : 'Google Account')}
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
            {nameErr && <Text style={styles.errText}>{nameErr}</Text>}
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

          {/* Quick Web Feature Links */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionKicker, { color: colors.textMuted }]}>
              EXPLORE FEATURES
            </Text>
            <TouchableOpacity
              onPress={() => navigation?.navigate?.('Guide')}
              style={[styles.menuRow, { borderColor: colors.border }]}
            >
              <View style={styles.menuLeft}>
                <Ionicons name="book-outline" size={18} color={colors.accent} />
                <View>
                  <Text style={[styles.switchTitle, { color: colors.text }]}>Rulebook &amp; Game Guide</Text>
                  <Text style={[styles.switchSub, { color: colors.textMuted }]}>Modes, increments, AI bots &amp; FAQs</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => navigation?.navigate?.('AboutSupport')}
              style={[styles.menuRow, { borderColor: colors.border, borderBottomWidth: 0, paddingBottom: 2 }]}
            >
              <View style={styles.menuLeft}>
                <Ionicons name="help-buoy-outline" size={18} color={colors.primary} />
                <View>
                  <Text style={[styles.switchTitle, { color: colors.text }]}>About &amp; Support Center</Text>
                  <Text style={[styles.switchSub, { color: colors.textMuted }]}>Bug reports, feedback, credits &amp; policies</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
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

            <View style={[styles.switchRow, styles.dividerTop, { borderColor: colors.border }]}>
              <View style={styles.flex}>
                <Text style={[styles.switchTitle, { color: colors.text }]}>
                  Automatic App Updates ({getAppVersionLabel()})
                </Text>
                <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                  {updateNote || 'Checks automatically on launch via Expo OTA.'}
                </Text>
              </View>
              <TouchableOpacity
                disabled={updateChecking}
                onPress={updateReady ? () => void applyDownloadedAppUpdate() : handleCheckUpdates}
                style={[
                  styles.saveBtn,
                  {
                    backgroundColor: updateReady ? colors.accent : colors.primary,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    opacity: updateChecking ? 0.6 : 1,
                  },
                ]}
              >
                <Text style={{ color: updateReady ? colors.accentText : '#FFF', fontSize: 11.5, fontWeight: '800' }}>
                  {updateReady ? 'Restart' : updateChecking ? 'Checking...' : 'Check'}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={logout}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                paddingVertical: 12,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: 'rgba(239,68,68,0.35)',
                backgroundColor: 'rgba(239,68,68,0.1)',
                marginTop: 4,
              }}
            >
              <Ionicons name="log-out-outline" size={18} color="#EF4444" />
              <Text style={{ color: '#EF4444', fontSize: 13, fontWeight: '800' }}>Sign Out</Text>
            </TouchableOpacity>
          </View>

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
              QUICK FEEDBACK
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
              <Text style={[styles.saveText, { color: colors.primaryText }]}>Send Feedback</Text>
            </TouchableOpacity>
          </View>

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
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>Manage players, teams, rooms &amp; AI bots</Text>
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
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  menuLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  dividerTop: { borderTopWidth: 1, paddingTop: 12 },
  switchTitle: { fontSize: 14, fontWeight: '700' },
  switchSub: { fontSize: 11, marginTop: 2 },
  errText: { color: '#F87171', fontSize: 12, fontWeight: '700' },
  secondaryBtn: { borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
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
