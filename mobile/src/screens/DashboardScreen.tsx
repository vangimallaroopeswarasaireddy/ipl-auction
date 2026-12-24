import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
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
  APP_NAME,
  AUCTION_MODES,
  DEFAULT_AUCTION_SERVER,
  SERVER_LOCAL,
  TEAMS,
  generateRoomCode,
  generateSoloRoomCode,
  normalizeRoomCode,
} from '../../../shared/index.js';
import { useAuth } from '../contexts/AuthContext';
import { useAuction } from '../contexts/AuctionContext';
import { useNetwork } from '../contexts/NetworkContext';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';
import { MOBILE_CONFIG } from '../config/env';

const MOBILE_AUCTION_SERVERS = [
  { id: 'server-1', label: 'Primary Backend', shortLabel: 'Primary' },
];
import { fetchUserHistory, getPublicRooms, PublicRoomSummary } from '../services/directoryApi';
import { listLocalSoloRoomsAsync, SavedSoloRoomSummary } from '../services/localStorageEngine';
import { TeamCrestBadge } from '../components/TeamCrestBadge';
import { OnboardingQuickGuide } from '../components/OnboardingQuickGuide';

export function DashboardScreen({ navigation }: { navigation: any }) {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const { isTablet } = useResponsive();
  const { user, favoriteTeam, ensureCloudSession } = useAuth();
  const { isConnected } = useNetwork();
  const { createCloudRoom, createAiCloudRoom, createLocalSoloRoom, joinCloudRoom } = useAuction();

  const [auctionType, setAuctionType] = useState('mega');
  const [selectedTeam, setSelectedTeam] = useState(favoriteTeam || 'MI');
  const [selectedServer, setSelectedServer] = useState(DEFAULT_AUCTION_SERVER);
  const [isPublic, setIsPublic] = useState(true);
  const [roomKind, setRoomKind] = useState<'multiplayer' | 'ai_cloud' | 'offline_solo'>(
    MOBILE_CONFIG.isBackendConfigured ? 'multiplayer' : 'offline_solo'
  );
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [localSaves, setLocalSaves] = useState<SavedSoloRoomSummary[]>([]);
  const [cloudHistory, setCloudHistory] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (favoriteTeam) setSelectedTeam(favoriteTeam);
  }, [favoriteTeam]);

  const loadFeed = useCallback(async (force = false) => {
    setRefreshing(true);
    try {
      const [roomsRes, soloRes, histRes] = await Promise.all([
        getPublicRooms(force),
        listLocalSoloRoomsAsync(),
        user?.uid ? fetchUserHistory(user.uid) : Promise.resolve([]),
      ]);
      setPublicRooms(roomsRes || []);
      setLocalSaves(soloRes || []);
      setCloudHistory(histRes || []);
    } finally {
      setRefreshing(false);
    }
  }, [user?.uid]);

  useEffect(() => {
    loadFeed(false);
  }, [loadFeed]);

  const handleLaunchRoom = async () => {
    if (!user?.uid) return;
    setError(null);
    setBusy(true);
    try {
      if (roomKind === 'offline_solo') {
        const roomId = generateSoloRoomCode();
        await createLocalSoloRoom({
          roomId,
          userId: user.uid,
          displayName: user.displayName || 'IPL Fan',
          teamId: selectedTeam,
          auctionType,
          initialStatus: 'waiting',
        });
        navigation.navigate('Lobby', { roomId, server: SERVER_LOCAL });
      } else if (roomKind === 'ai_cloud') {
        const cloudUser = await ensureCloudSession(user.displayName);
        const res = await createAiCloudRoom({
          userId: cloudUser.uid,
          displayName: cloudUser.displayName || 'IPL Fan',
          teamId: selectedTeam,
          auctionType,
        });
        navigation.navigate('Lobby', { roomId: res.id, server: res.server });
      } else {
        const cloudUser = await ensureCloudSession(user.displayName);
        const targetRoomId = generateRoomCode();
        const res = await createCloudRoom({
          roomId: targetRoomId,
          userId: cloudUser.uid,
          displayName: cloudUser.displayName || 'IPL Fan',
          teamId: selectedTeam,
          auctionType,
          isPublic,
          server: selectedServer,
        });
        navigation.navigate('Lobby', { roomId: res.id || targetRoomId, server: res.server });
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to launch auction room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinCode = async (targetCode?: string, serverHint?: string) => {
    if (!user?.uid) return;
    const cleanCode = normalizeRoomCode(targetCode || joinCode);
    if (!cleanCode) {
      setError('Enter a valid room code (e.g. IPL-4K9A).');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const cloudUser = await ensureCloudSession(user.displayName);
      const srv = await joinCloudRoom({
        roomId: cleanCode,
        userId: cloudUser.uid,
        displayName: cloudUser.displayName || 'IPL Fan',
        serverHint,
      });
      navigation.navigate('Lobby', { roomId: cleanCode, server: srv });
    } catch (err: any) {
      setError(err?.message || 'Could not join room.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadFeed(true)} tintColor={colors.accent} />
        }
      >
        {/* Top Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.kicker, { color: colors.accent }]}>{APP_NAME.toUpperCase()}</Text>
            <Text style={[styles.title, { color: colors.text }]}>
              Welcome, {user?.displayName || 'IPL Fan'}
            </Text>
          </View>
          <View style={styles.headerActions}>
            {!isConnected && (
              <View style={styles.offlineBadge}>
                <Ionicons name="cloud-offline" size={14} color="#F87171" />
                <Text style={styles.offlineText}>Offline</Text>
              </View>
            )}
            <TouchableOpacity
              onPress={toggleTheme}
              accessibilityLabel="Toggle dark or light theme"
              style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Ionicons name={isDark ? 'sunny' : 'moon'} size={18} color={colors.accent} />
            </TouchableOpacity>
          </View>
        </View>

        <OnboardingQuickGuide />

        {/* Quick Stats Grid (reference design) */}
        <View style={styles.statsRow}>
          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>LIVE ROOMS</Text>
            <Text style={[styles.statValue, { color: colors.success }]}>{publicRooms.length}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>SAVED SOLO</Text>
            <Text style={[styles.statValue, { color: colors.accent }]}>{localSaves.length}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>TEAMS</Text>
            <Text style={[styles.statValue, { color: colors.text }]}>{TEAMS.length}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>HISTORY</Text>
            <Text style={[styles.statValue, { color: colors.violet }]}>{cloudHistory.length}</Text>
          </View>
        </View>

        <View style={[styles.grid, isTablet && styles.gridTablet]}>
          {/* Create / Solo Card */}
          <View style={[styles.card, isTablet && styles.cardHalf, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="hammer" size={18} color={colors.accent} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>Create Auction Room</Text>
            </View>

            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>SELECT MODE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
              {AUCTION_MODES.map((m) => {
                const active = auctionType === m.id;
                return (
                  <TouchableOpacity
                    key={m.id}
                    onPress={() => setAuctionType(m.id)}
                    style={[
                      styles.modeChip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.modeName, { color: active ? colors.primaryText : colors.text }]}>
                      {m.shortName}
                    </Text>
                    <Text style={[styles.modeBudget, { color: active ? colors.primaryText : colors.accent }]}>
                      ₹{m.budgetCr} Cr
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>CHOOSE FRANCHISE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
              {TEAMS.map((team) => {
                const active = selectedTeam === team.id;
                return (
                  <TouchableOpacity
                    key={team.id}
                    onPress={() => setSelectedTeam(team.id)}
                    style={[
                      styles.teamChip,
                      {
                        borderColor: active ? colors.accent : colors.border,
                        backgroundColor: active ? colors.badgeBg : 'transparent',
                      },
                    ]}
                  >
                    <TeamCrestBadge teamId={team.id} size="sm" />
                    <Text style={[styles.teamChipText, { color: colors.text }]}>{team.id}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>ROOM TYPE</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  { id: 'multiplayer', label: 'Multiplayer', sub: 'Live PvP' },
                  { id: 'ai_cloud', label: 'AI Auction', sub: '9 Bots • Server' },
                  { id: 'offline_solo', label: 'Offline Solo', sub: 'On-Device' },
                ] as const
              ).map((opt) => {
                const active = roomKind === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setRoomKind(opt.id)}
                    style={{
                      flex: 1,
                      paddingVertical: 9,
                      paddingHorizontal: 6,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      alignItems: 'center',
                      backgroundColor: active ? colors.primary : colors.surfaceAlt,
                      borderColor: active ? colors.primary : colors.border,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '900', color: active ? '#FFF' : colors.text }}>
                      {opt.label}
                    </Text>
                    <Text style={{ fontSize: 9, fontWeight: '700', color: active ? '#E2E8F0' : colors.textMuted, marginTop: 1 }}>
                      {opt.sub}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {roomKind === 'ai_cloud' && (
              <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                Private backend room auto-filled with Sai (Zigzag), Santhosh, Vishnu, Manish, Shankar, Karthik, Jashwanth, Rohan &amp; Phani.
              </Text>
            )}

            {roomKind === 'offline_solo' && (
              <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                Runs locally on this device with all 9 named AI bots. Opens the lobby first so you can inspect strategies before starting.
              </Text>
            )}

            {roomKind === 'multiplayer' && (
              <>
                <View style={[styles.switchRow, { borderColor: colors.border }]}>
                  <View style={styles.flex}>
                    <Text style={[styles.switchTitle, { color: colors.text }]}>Public Room</Text>
                    <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                      Visible in live Web, Android &amp; iOS lobby feed
                    </Text>
                  </View>
                  <Switch
                    value={isPublic}
                    onValueChange={setIsPublic}
                    trackColor={{ true: colors.primary, false: colors.surfaceAlt }}
                  />
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
                  {MOBILE_AUCTION_SERVERS.map((srv) => {
                    const active = selectedServer === srv.id;
                    return (
                      <TouchableOpacity
                        key={srv.id}
                        onPress={() => setSelectedServer(srv.id)}
                        style={[
                          styles.serverPill,
                          {
                            backgroundColor: active ? colors.primary : colors.surfaceAlt,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.serverText, { color: active ? '#FFF' : colors.text }]}>
                          {srv.shortLabel}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {error && <Text style={styles.errorText}>{error}</Text>}

            <TouchableOpacity
              disabled={busy}
              onPress={handleLaunchRoom}
              style={[styles.launchBtn, { backgroundColor: colors.accent }]}
            >
              {busy ? (
                <ActivityIndicator color={colors.accentText} />
              ) : (
                <Text style={[styles.launchBtnText, { color: colors.accentText }]}>
                  {roomKind === 'offline_solo'
                    ? 'Open Offline AI Lobby'
                    : roomKind === 'ai_cloud'
                    ? 'Create Backend AI Room'
                    : 'Create Live Cloud Room'}
                </Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Join & Public Rooms Card */}
          <View style={[styles.card, isTablet && styles.cardHalf, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="enter-outline" size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>Join Cross-Platform Room</Text>
            </View>

            <View style={styles.joinRow}>
              <TextInput
                value={joinCode}
                onChangeText={setJoinCode}
                autoCapitalize="characters"
                placeholder="Enter Room Code (e.g. IPL-8X9Z)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.joinInput,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />
              <TouchableOpacity
                disabled={busy}
                onPress={() => handleJoinCode()}
                style={[styles.joinBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.joinBtnText, { color: colors.primaryText }]}>Join</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: 8 }]}>
              PUBLIC LIVE LOBBIES ({publicRooms.length})
            </Text>
            {publicRooms.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                No public lobbies active right now. Pull down to refresh or create a room!
              </Text>
            ) : (
              publicRooms.slice(0, 5).map((r) => (
                <TouchableOpacity
                  key={r.id}
                  onPress={() => handleJoinCode(r.id, r.server)}
                  style={[styles.roomRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <View>
                    <Text style={[styles.roomCode, { color: colors.text }]}>#{r.id}</Text>
                    <Text style={[styles.roomMeta, { color: colors.textMuted }]}>
                      {r.auctionType?.toUpperCase() || 'MEGA'} • {r.connectedCount ?? 0} online • {r.server || 'server-1'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.accent} />
                </TouchableOpacity>
              ))
            )}

            <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: 12 }]}>
              RECENT &amp; SOLO SESSIONS ({localSaves.length + cloudHistory.length})
            </Text>
            {localSaves.slice(0, 3).map((s) => (
              <TouchableOpacity
                key={s.roomId}
                onPress={() =>
                  navigation.navigate(
                    s.state?.status === 'completed'
                      ? 'Summary'
                      : s.state?.status === 'waiting'
                      ? 'Lobby'
                      : 'AuctionArena',
                    { roomId: s.roomId, server: SERVER_LOCAL }
                  )
                }
                style={[styles.roomRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
              >
                <View>
                  <Text style={[styles.roomCode, { color: colors.text }]}>
                    {s.roomId} (Offline Solo)
                  </Text>
                  <Text style={[styles.roomMeta, { color: colors.textMuted }]}>
                    Status: {s.state?.status || 'active'} • {s.state?.auctionType || 'mega'}
                  </Text>
                </View>
                <Ionicons name="play-circle" size={20} color={colors.accent} />
              </TouchableOpacity>
            ))}

            {cloudHistory.slice(0, 3).map((h) => {
              const targetRoomId = h.roomId || h.auction_id;
              return (
              <TouchableOpacity
                key={h.id}
                onPress={() =>
                  targetRoomId &&
                  navigation.navigate('Summary', { roomId: targetRoomId, server: h.server || 'server-1' })
                }
                style={[styles.roomRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
              >
                <View>
                  <Text style={[styles.roomCode, { color: colors.text }]}>
                    {h.teamId} • Room #{targetRoomId || '—'}
                  </Text>
                  <Text style={[styles.roomMeta, { color: colors.textMuted }]}>
                    Spent ₹{Number(h.spent || 0).toFixed(2)} Cr • {(h.squad || []).length} players
                  </Text>
                </View>
                <Ionicons name="trophy-outline" size={18} color={colors.primary} />
              </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 16, gap: 16, paddingBottom: 32 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    flexGrow: 1,
    flexBasis: '46%',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  statLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  statValue: { fontSize: 22, fontWeight: '800', marginTop: 4, fontVariant: ['tabular-nums'] },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  kicker: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  title: { fontSize: 24, fontWeight: '900', marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(239,68,68,0.16)',
  },
  offlineText: { color: '#F87171', fontSize: 11, fontWeight: '800' },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { gap: 16 },
  gridTablet: { flexDirection: 'row', alignItems: 'flex-start' },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  cardHalf: { flex: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  hList: { gap: 8, paddingVertical: 2 },
  modeChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 106,
  },
  modeName: { fontSize: 12, fontWeight: '800' },
  modeBudget: { fontSize: 11, fontWeight: '800', marginTop: 2 },
  teamChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 6,
    paddingRight: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  teamChipText: { fontSize: 12, fontWeight: '800' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  switchTitle: { fontSize: 13, fontWeight: '700' },
  switchSub: { fontSize: 11, marginTop: 1 },
  serverPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  serverText: { fontSize: 11, fontWeight: '800' },
  errorText: { color: '#EF4444', fontSize: 12, fontWeight: '700' },
  launchBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  launchBtnText: { fontSize: 14, fontWeight: '900' },
  joinRow: { flexDirection: 'row', gap: 8 },
  joinInput: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 13,
    fontWeight: '700',
  },
  joinBtn: {
    borderRadius: 12,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  joinBtnText: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  emptyText: { fontSize: 12, fontStyle: 'italic' },
  roomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  roomCode: { fontSize: 13, fontWeight: '800' },
  roomMeta: { fontSize: 11, marginTop: 2 },
});
