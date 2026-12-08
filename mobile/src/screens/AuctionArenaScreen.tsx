import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  IPL_PLAYERS,
  SERVER_LOCAL,
  clampTimer,
  countOverseas,
  formatCrores,
  getNextBidAmount,
  isOverseasPlayer,
  r2,
  timerProgress,
  toFiniteNumber,
} from '../../../shared/index.js';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { TeamCrestBadge } from '../components/TeamCrestBadge';
import { useAuth } from '../contexts/AuthContext';
import { useAuction } from '../contexts/AuctionContext';
import { useNetwork } from '../contexts/NetworkContext';
import { getSyncedServerTime } from '../services/backendClient';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

export function AuctionArenaScreen({ route, navigation }: { route: any; navigation: any }) {
  const { roomId, server } = route.params || {};
  const { colors } = useAppTheme();
  const { isTablet } = useResponsive();
  const { user } = useAuth();
  const { isConnected } = useNetwork();
  const {
    room,
    live,
    myTeam,
    roomTeams,
    messages,
    loading,
    socketConnected,
    activeServer,
    subscribeToRoom,
    unsubscribeRoom,
    placeBid,
    votePass,
    togglePause,
    endAuctionEarly,
    fastForwardSolo,
    sendChatMessage,
  } = useAuction();

  const [secondsLeft, setSecondsLeft] = useState(10);
  const [bidError, setBidError] = useState<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<'teams' | 'feed'>('teams');
  const [chatText, setChatText] = useState('');

  useEffect(() => {
    if (roomId) {
      subscribeToRoom(roomId, server);
    }
    return () => unsubscribeRoom();
  }, [roomId, server, subscribeToRoom, unsubscribeRoom]);

  useEffect(() => {
    if (room?.status === 'completed') {
      navigation.replace('Summary', { roomId: room.id, server: room.server });
    }
  }, [room?.status, room?.id, room?.server, navigation]);

  const totalTimerSec = toFiniteNumber(room?.settings?.bidTimer, 10);
  const isAuctionPaused = room?.status === 'paused' || live?.status === 'paused';

  useEffect(() => {
    const tick = () => {
      if (!live) return;
      if (isAuctionPaused && live.pausedRemainingMs != null) {
        setSecondsLeft(clampTimer(live.pausedRemainingMs / 1000, totalTimerSec));
        return;
      }
      const now =
        activeServer === SERVER_LOCAL ? Date.now() : getSyncedServerTime();
      const remSec = Math.max(0, ((live.timerEndsAt || now) - now) / 1000);
      setSecondsLeft(clampTimer(remSec, totalTimerSec));
    };

    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [live, isAuctionPaused, activeServer, totalTimerSec]);

  const currentPlayer = useMemo(() => {
    if (!live?.playerId) return IPL_PLAYERS[0];
    return IPL_PLAYERS.find((p) => p.id === live.playerId) || IPL_PLAYERS[0];
  }, [live?.playerId]);

  const nextBidAmount = useMemo(() => {
    if (!live || !currentPlayer) return 0.2;
    if (!live.highBidderId || live.currentBid === 0) {
      return toFiniteNumber(currentPlayer.basePrice, 0.2);
    }
    return getNextBidAmount(currentPlayer, live.currentBid);
  }, [live, currentPlayer]);

  const myOverseasCount = useMemo(() => {
    if (!myTeam) return 0;
    return countOverseas(myTeam.squad || []);
  }, [myTeam]);

  const handleBid = async (amount: number) => {
    setBidError(null);
    const res = await placeBid(amount);
    if (!res.ok && res.reason) {
      setBidError(res.reason);
      setTimeout(() => setBidError(null), 3500);
    }
  };

  const handleSendChat = async () => {
    if (!chatText.trim()) return;
    const val = chatText;
    setChatText('');
    await sendChatMessage(val);
  };

  const isHost = room?.hostId === user?.uid || activeServer === SERVER_LOCAL;
  const isHighBidder = Boolean(live?.highBidderId && live.highBidderId === user?.uid);
  const progressPct = timerProgress(secondsLeft, totalTimerSec);

  if (loading && !room) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingLabel, { color: colors.textMuted }]}>
          Syncing Live Arena #{roomId}...
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Top Arena Bar */}
      <View style={[styles.topBar, { borderColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconPad}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.flex}>
          <Text style={[styles.arenaTitle, { color: colors.text }]}>
            Room #{roomId} • {room?.auctionType?.toUpperCase() || 'MEGA'}
          </Text>
          <Text style={[styles.arenaSub, { color: colors.textMuted }]}>
            Lot {(toFiniteNumber(live?.currentPlayerIndex, 0)) + 1} / {(room?.playerOrder || []).length || IPL_PLAYERS.length}
            {isAuctionPaused ? ' • PAUSED' : ''}
          </Text>
        </View>
        {isHost && (
          <View style={styles.hostRow}>
            <TouchableOpacity
              onPress={togglePause}
              style={[styles.miniAction, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Ionicons name={isAuctionPaused ? 'play' : 'pause'} size={16} color={colors.accent} />
            </TouchableOpacity>
            {activeServer === SERVER_LOCAL && (
              <TouchableOpacity
                onPress={fastForwardSolo}
                style={[styles.miniAction, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Ionicons name="play-forward" size={16} color={colors.primary} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={endAuctionEarly}
              style={[styles.miniAction, { backgroundColor: 'rgba(239,68,68,0.14)', borderColor: 'rgba(239,68,68,0.3)' }]}
            >
              <Ionicons name="stop" size={16} color="#EF4444" />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Network Reconnect Alert */}
      {(!isConnected || (!socketConnected && activeServer !== SERVER_LOCAL)) && (
        <View style={styles.reconnectBanner}>
          <Ionicons name="wifi" size={15} color="#FEF08A" />
          <Text style={styles.reconnectText}>
            Reconnecting to live bidding server... Your purse &amp; squad are preserved.
          </Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.columns, isTablet && styles.columnsTablet]}>
          {/* Primary Bidding Column */}
          <View style={[styles.leftCol, isTablet && { flex: 1.3 }]}>
            {/* Countdown Progress Bar */}
            <View style={[styles.timerBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.timerLabel, { color: colors.textMuted }]}>
                  {live?.status === 'sold'
                    ? 'HAMMER SOLD!'
                    : live?.status === 'unsold'
                    ? 'PLAYER UNSOLD'
                    : isAuctionPaused
                    ? 'AUCTION PAUSED'
                    : 'COUNTDOWN'}
                </Text>
                <Text
                  style={[
                    styles.timerVal,
                    { color: secondsLeft <= 3 ? colors.danger : colors.accent },
                  ]}
                >
                  {secondsLeft.toFixed(1)}s
                </Text>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: colors.surfaceAlt }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.max(0, Math.min(100, progressPct * 100))}%`,
                      backgroundColor: secondsLeft <= 3 ? colors.danger : colors.accent,
                    },
                  ]}
                />
              </View>
            </View>

            {/* Player Spotlight Card */}
            <View style={[styles.playerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.spotlightRow}>
                <PlayerAvatar
                  name={currentPlayer?.name}
                  uri={currentPlayer?.image}
                  size={74}
                  accentColor={colors.accent}
                />
                <View style={styles.flex}>
                  <View style={styles.badgeRow}>
                    <View style={[styles.rolePill, { backgroundColor: colors.surfaceAlt }]}>
                      <Text style={[styles.rolePillText, { color: colors.accent }]}>
                        {String(currentPlayer?.role || 'PLAYER').toUpperCase()}
                      </Text>
                    </View>
                    {isOverseasPlayer(currentPlayer) && (
                      <View style={styles.osPill}>
                        <Text style={styles.osPillText}>OVERSEAS</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.playerName, { color: colors.text }]}>
                    {currentPlayer?.name}
                  </Text>
                  <Text style={[styles.playerMeta, { color: colors.textMuted }]}>
                    {currentPlayer?.country || 'IND'} • Base ₹{formatCrores(currentPlayer?.basePrice || 0)} Cr • Rating{' '}
                    {String(currentPlayer?.overall || currentPlayer?.points || '—')}
                  </Text>
                </View>
              </View>

              {/* Current Bid Banner */}
              <View style={[styles.bidBanner, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <View>
                  <Text style={[styles.bidKicker, { color: colors.textMuted }]}>
                    {live?.highBidderId ? 'CURRENT HIGHEST BID' : 'OPENING BASE PRICE'}
                  </Text>
                  <Text style={[styles.bidAmount, { color: colors.accent }]}>
                    ₹{formatCrores(live?.highBidderId ? live.currentBid : currentPlayer?.basePrice || 0)} Cr
                  </Text>
                </View>

                {live?.highBidderTeamId ? (
                  <View style={styles.holderRow}>
                    <TeamCrestBadge teamId={live.highBidderTeamId} size="sm" />
                    <Text style={[styles.holderName, { color: colors.text }]}>
                      {live.highBidderName || live.highBidderTeamId}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.noBidText, { color: colors.textMuted }]}>
                    Awaiting Opening Bid
                  </Text>
                )}
              </View>

              {/* My Purse Status */}
              {myTeam && (
                <View style={styles.purseStrip}>
                  <View style={styles.purseItem}>
                    <TeamCrestBadge teamId={myTeam.teamId} size="sm" />
                    <Text style={[styles.purseVal, { color: colors.text }]}>
                      ₹{formatCrores(myTeam.budgetRemaining || 0)} Cr
                    </Text>
                  </View>
                  <Text style={[styles.purseMeta, { color: colors.textMuted }]}>
                    Squad {(myTeam.squad || []).length}/{room?.squadLimit || 25} • OS {myOverseasCount}/
                    {room?.overseasLimit || 8}
                  </Text>
                </View>
              )}

              {bidError && <Text style={styles.errorText}>{bidError}</Text>}

              {/* Interactive Bid Controls */}
              {myTeam && (
                <View style={styles.controls}>
                  <TouchableOpacity
                    disabled={isHighBidder || live?.status !== 'bidding' || room?.status !== 'active'}
                    onPress={() => handleBid(nextBidAmount)}
                    style={[
                      styles.bidPrimaryBtn,
                      {
                        backgroundColor: isHighBidder ? colors.success : colors.accent,
                        opacity: live?.status === 'bidding' && room?.status === 'active' ? 1 : 0.5,
                      },
                    ]}
                  >
                    <Ionicons name="hammer" size={18} color={isHighBidder ? '#FFF' : colors.accentText} />
                    <Text style={[styles.bidPrimaryText, { color: isHighBidder ? '#FFF' : colors.accentText }]}>
                      {isHighBidder
                        ? 'You Hold Highest Bid'
                        : `Place Bid ₹${formatCrores(nextBidAmount)} Cr`}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.quickRow}>
                    {[0.5, 1.0, 2.0].map((jump) => {
                      const jumpVal = r2(nextBidAmount + jump);
                      return (
                        <TouchableOpacity
                          key={jump}
                          disabled={isHighBidder || live?.status !== 'bidding' || room?.status !== 'active'}
                          onPress={() => handleBid(jumpVal)}
                          style={[
                            styles.quickBtn,
                            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                          ]}
                        >
                          <Text style={[styles.quickBtnText, { color: colors.text }]}>
                            +{jump.toFixed(1)} Cr
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      disabled={isHighBidder || live?.status !== 'bidding' || room?.status !== 'active'}
                      onPress={votePass}
                      style={[
                        styles.passBtn,
                        { borderColor: colors.border, backgroundColor: colors.surfaceAlt },
                      ]}
                    >
                      <Text style={[styles.passText, { color: colors.textMuted }]}>Pass Lot</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          </View>

          {/* Right/Bottom Teams & Feed Column */}
          <View style={[styles.rightCol, isTablet && { flex: 1 }]}>
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.toggleRow}>
                <TouchableOpacity
                  onPress={() => setMobilePanel('teams')}
                  style={[
                    styles.panelTab,
                    mobilePanel === 'teams' && { backgroundColor: colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.panelTabText,
                      { color: mobilePanel === 'teams' ? '#FFF' : colors.textMuted },
                    ]}
                  >
                    Franchise Budgets ({roomTeams.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setMobilePanel('feed')}
                  style={[
                    styles.panelTab,
                    mobilePanel === 'feed' && { backgroundColor: colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.panelTabText,
                      { color: mobilePanel === 'feed' ? '#FFF' : colors.textMuted },
                    ]}
                  >
                    Activity &amp; Chat
                  </Text>
                </TouchableOpacity>
              </View>

              {mobilePanel === 'teams' ? (
                <View style={styles.teamList}>
                  {roomTeams.map((t) => (
                    <View
                      key={t.userId || t.teamId}
                      style={[styles.teamRow, { borderColor: colors.border }]}
                    >
                      <View style={styles.teamRowLeft}>
                        <TeamCrestBadge teamId={t.teamId} size="sm" />
                        <View>
                          <Text style={[styles.teamRowName, { color: colors.text }]}>
                            {t.teamId} • {t.teamName}
                          </Text>
                          <Text style={[styles.teamRowSub, { color: colors.textMuted }]}>
                            {(t.squad || []).length} players • {countOverseas(t.squad || [])} OS
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.teamPurse, { color: colors.accent }]}>
                        ₹{formatCrores(t.budgetRemaining || 0)} Cr
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.feedBox}>
                  {messages.slice(-12).map((m, idx) => (
                    <Text key={m.id || idx} style={[styles.feedLine, { color: colors.text }]}>
                      <Text style={{ fontWeight: '800', color: colors.accent }}>
                        {m.sender}:{' '}
                      </Text>
                      {m.text}
                    </Text>
                  ))}
                  {activeServer !== SERVER_LOCAL && (
                    <View style={styles.chatRow}>
                      <TextInput
                        value={chatText}
                        onChangeText={setChatText}
                        placeholder="Send room chat..."
                        placeholderTextColor={colors.textMuted}
                        style={[
                          styles.chatInput,
                          {
                            backgroundColor: colors.surfaceAlt,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                      <TouchableOpacity
                        onPress={handleSendChat}
                        style={[styles.sendBtn, { backgroundColor: colors.primary }]}
                      >
                        <Ionicons name="send" size={15} color="#FFF" />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingLabel: { fontSize: 13, fontWeight: '700' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  iconPad: { padding: 4 },
  arenaTitle: { fontSize: 15, fontWeight: '900' },
  arenaSub: { fontSize: 11 },
  hostRow: { flexDirection: 'row', gap: 6 },
  miniAction: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reconnectBanner: {
    backgroundColor: 'rgba(202,138,4,0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  reconnectText: { color: '#FEF08A', fontSize: 11, fontWeight: '700', flex: 1 },
  scroll: { padding: 14, paddingBottom: 32 },
  columns: { gap: 14 },
  columnsTablet: { flexDirection: 'row', alignItems: 'flex-start' },
  leftCol: { gap: 12 },
  rightCol: { gap: 12 },
  timerBox: { borderRadius: 16, borderWidth: 1, padding: 12, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timerLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  timerVal: { fontSize: 16, fontWeight: '900' },
  progressTrack: { height: 7, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  playerCard: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 14 },
  spotlightRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  badgeRow: { flexDirection: 'row', gap: 6, marginBottom: 4 },
  rolePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  rolePillText: { fontSize: 10, fontWeight: '900' },
  osPill: {
    backgroundColor: 'rgba(168,85,247,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  osPillText: { color: '#C084FC', fontSize: 10, fontWeight: '900' },
  playerName: { fontSize: 21, fontWeight: '900' },
  playerMeta: { fontSize: 12, marginTop: 2 },
  bidBanner: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bidKicker: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  bidAmount: { fontSize: 22, fontWeight: '900', marginTop: 2 },
  holderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  holderName: { fontSize: 12, fontWeight: '800', maxWidth: 120 },
  noBidText: { fontSize: 12, fontStyle: 'italic' },
  purseStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  purseItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  purseVal: { fontSize: 14, fontWeight: '900' },
  purseMeta: { fontSize: 11, fontWeight: '700' },
  errorText: { color: '#EF4444', fontSize: 12, fontWeight: '700' },
  controls: { gap: 10 },
  bidPrimaryBtn: {
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  bidPrimaryText: { fontSize: 15, fontWeight: '900' },
  quickRow: { flexDirection: 'row', gap: 6 },
  quickBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  quickBtnText: { fontSize: 11, fontWeight: '800' },
  passBtn: {
    flex: 1.1,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  passText: { fontSize: 11, fontWeight: '800' },
  card: { borderRadius: 20, borderWidth: 1, padding: 14, gap: 12 },
  toggleRow: { flexDirection: 'row', gap: 6 },
  panelTab: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  panelTabText: { fontSize: 12, fontWeight: '800' },
  teamList: { gap: 8 },
  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  teamRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  teamRowName: { fontSize: 13, fontWeight: '800' },
  teamRowSub: { fontSize: 11 },
  teamPurse: { fontSize: 13, fontWeight: '900' },
  feedBox: { gap: 8 },
  feedLine: { fontSize: 12, lineHeight: 18 },
  chatRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  chatInput: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
  },
  sendBtn: { width: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
