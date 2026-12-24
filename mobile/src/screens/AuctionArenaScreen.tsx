import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Modal,
  Platform,
  ScrollView,
  Share,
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
  computeSquadDepartmentBalance,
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
    socketStatus,
    syncError,
    activeServer,
    subscribeToRoom,
    unsubscribeRoom,
    placeBid,
    votePass,
    togglePause,
    claimHost,
    endAuctionEarly,
    fastForwardSolo,
    sendChatMessage,
  } = useAuction();

  const [secondsLeft, setSecondsLeft] = useState(10);
  const [bidError, setBidError] = useState<string | null>(null);
  const [bidSuccess, setBidSuccess] = useState<string | null>(null);
  const [isBiddingInFlight, setIsBiddingInFlight] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [showUpcomingQueue, setShowUpcomingQueue] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [queueQuery, setQueueQuery] = useState('');
  const [inspectedTeam, setInspectedTeam] = useState<any | null>(null);
  const [mobilePanel, setMobilePanel] = useState<'teams' | 'squad' | 'feed'>('teams');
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

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (room && (room.status === 'active' || room.status === 'paused')) {
        Alert.alert(
          'Leave Live Auction?',
          'Your franchise, bids, and purse remain saved on the server/device.',
          [
            { text: 'Stay', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: () => navigation.goBack() },
          ]
        );
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [room, navigation]);

  const totalTimerSec = toFiniteNumber(room?.settings?.bidTimer, 10);
  const isAuctionPaused = room?.status === 'paused' || live?.status === 'paused';

  useEffect(() => {
    if (!live) return undefined;
    if (isAuctionPaused || live.status !== 'bidding') {
      if (live.pausedRemainingMs != null) {
        const pausedVal = Number(clampTimer(live.pausedRemainingMs / 1000, totalTimerSec).toFixed(1));
        setSecondsLeft((prev) => (prev === pausedVal ? prev : pausedVal));
      } else {
        setSecondsLeft((prev) => (prev === 0 ? prev : 0));
      }
      return undefined;
    }

    const tick = () => {
      const now =
        activeServer === SERVER_LOCAL ? Date.now() : getSyncedServerTime();
      const remSec = Number(clampTimer(Math.max(0, ((live.timerEndsAt || now) - now) / 1000), totalTimerSec).toFixed(1));
      setSecondsLeft((prev) => (prev === remSec ? prev : remSec));
    };

    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [live, isAuctionPaused, activeServer, totalTimerSec]);

  const currentPlayer = useMemo(() => {
    if (!live?.playerId) return IPL_PLAYERS[0];
    return IPL_PLAYERS.find((p) => p.id === live.playerId) || IPL_PLAYERS[0];
  }, [live?.playerId]);

  const hasValidBid = Boolean(
    live?.highBidderId && live?.highBidderTeamId && toFiniteNumber(live?.currentBid, 0) > 0
  );

  const nextBidAmount = useMemo(() => {
    if (!live || !currentPlayer) return 0.2;
    if (!hasValidBid) {
      return toFiniteNumber(currentPlayer.basePrice, 0.2);
    }
    return getNextBidAmount(currentPlayer, live.currentBid);
  }, [live, currentPlayer, hasValidBid]);

  const myOverseasCount = useMemo(() => {
    if (!myTeam) return 0;
    return countOverseas(myTeam.squad || []);
  }, [myTeam]);

  const currentLotBids = useMemo(() => {
    const list = Array.isArray(room?.recentBids) ? room.recentBids : [];
    const pid = live?.playerId;
    if (!pid) return [];
    const curIdx = live?.currentPlayerIndex;
    return list
      .filter((b: any) => {
        const bPid = b.playerId || b.player_id;
        if (bPid !== pid) return false;
        if (curIdx != null && (b.lotIndex != null || b.lot_index != null)) {
          return Number(b.lotIndex ?? b.lot_index) === Number(curIdx);
        }
        return true;
      })
      .sort((a: any, b: any) => Number(b.bidSeq ?? b.bid_seq ?? 0) - Number(a.bidSeq ?? a.bid_seq ?? 0))
      .slice(0, 5);
  }, [room?.recentBids, live?.playerId, live?.currentPlayerIndex]);

  const confirmFastForward = () => {
    Alert.alert(
      'Fast Forward Auction?',
      'Remaining lots will be simulated exclusively among the AI bots while preserving your current squad.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Fast Forward', onPress: () => { void fastForwardSolo(); } },
      ]
    );
  };

  const confirmEndAuction = () => {
    Alert.alert(
      'End Auction Early?',
      'This will finalize all teams and open the results summary immediately.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'End Auction', style: 'destructive', onPress: () => { void endAuctionEarly(); } },
      ]
    );
  };

  const handleBid = async (amount: number) => {
    if (isBiddingInFlight) return;
    if (!user?.uid || !myTeam) {
      setBidError('You are not authorized to bid.');
      return;
    }
    if (isAuctionPaused) {
      setBidError('Auction is paused.');
      return;
    }
    if (!isConnected && activeServer !== SERVER_LOCAL) {
      setBidError('Connection lost. Reconnecting...');
      return;
    }
    if ((myTeam.budgetRemaining || 0) < amount) {
      setBidError('Insufficient remaining purse.');
      return;
    }
    if ((myTeam.squad || []).length >= (room?.squadLimit || 25)) {
      setBidError('Squad limit reached.');
      return;
    }
    if (isOverseasPlayer(currentPlayer) && myOverseasCount >= (room?.overseasLimit || 8)) {
      setBidError('Overseas player limit reached.');
      return;
    }

    setBidError(null);
    setBidSuccess(null);
    setIsBiddingInFlight(true);
    try {
      const res = await placeBid(amount);
      if (!res.ok) {
        setBidError(res.reason || 'Unable to place bid.');
        setTimeout(() => setBidError(null), 3500);
      } else {
        setBidSuccess('Bid placed successfully!');
        setTimeout(() => setBidSuccess(null), 2500);
      }
    } finally {
      setIsBiddingInFlight(false);
    }
  };

  const handleSendChat = async () => {
    if (!chatText.trim()) return;
    const val = chatText;
    setChatText('');
    await sendChatMessage(val);
  };

  const isHost = room?.hostId === user?.uid || activeServer === SERVER_LOCAL;
  const isHighBidder = Boolean(hasValidBid && live?.highBidderId === user?.uid);
  const progressPct = timerProgress(secondsLeft, totalTimerSec);

  const playerMap = useMemo(() => {
    const map = new Map<string, any>();
    IPL_PLAYERS.forEach((p) => map.set(p.id, p));
    return map;
  }, []);

  const activeHumans = useMemo(() => {
    return (room?.players || []).filter(
      (p) => p.team && !p.isBot && !String(p.id || '').startsWith('bot_')
    );
  }, [room?.players]);

  const currentPasses = ((live as any)?.passes || {}) as Record<string, boolean>;
  const passedCount = activeHumans.filter((p) => currentPasses[p.id]).length;
  const hasUserPassed = Boolean(user?.uid && currentPasses[user.uid]);

  const upcomingLots = useMemo(() => {
    const order = Array.isArray(room?.playerOrder) ? room.playerOrder : [];
    const curIdx = toFiniteNumber(live?.currentPlayerIndex, 0);
    const q = queueQuery.trim().toLowerCase();
    return order
      .slice(curIdx + 1, curIdx + 41)
      .map((entry: string | number, offset: number) => ({
        lotNumber: curIdx + offset + 2,
        player:
          typeof entry === 'string'
            ? playerMap.get(entry)
            : IPL_PLAYERS[entry],
      }))
      .filter((item) => {
        if (!item.player) return false;
        if (!q) return true;
        const hay = `${item.player.name} ${item.player.role || ''} ${item.player.set || ''}`.toLowerCase();
        return hay.includes(q);
      });
  }, [room?.playerOrder, live?.currentPlayerIndex, queueQuery, playerMap]);

  const myEnrichedSquad = useMemo(() => {
    return (myTeam?.squad || []).map((entry: any) => {
      const id = typeof entry === 'string' ? entry : entry?.id || entry?.playerId;
      const info = playerMap.get(id) || {};
      return {
        ...info,
        ...(typeof entry === 'object' ? entry : {}),
        id,
        name: entry?.name || info.name || 'Player',
      };
    });
  }, [myTeam?.squad, playerMap]);

  const myDeptBalance = useMemo(
    () =>
      computeSquadDepartmentBalance(myEnrichedSquad, myEnrichedSquad.length === 0) as {
        overallScore?: number;
        verdict?: string;
      },
    [myEnrichedSquad]
  );

  const liveTopBuys = useMemo(() => {
    const rows: any[] = [];
    for (const t of roomTeams) {
      for (const entry of t.squad || []) {
        const id = typeof entry === 'string' ? entry : entry?.id || entry?.playerId;
        const bid = typeof entry === 'object' ? toFiniteNumber(entry?.bid, 0) : 0;
        if (!id || bid <= 0) continue;
        const info = playerMap.get(id) || {};
        rows.push({
          key: `${t.teamId}_${id}_${bid}`,
          name: entry?.name || info.name || 'Player',
          role: entry?.role || info.role || 'Player',
          image: entry?.image || info.image || '',
          teamId: t.teamId,
          teamName: t.teamName || t.teamId,
          bid,
        });
      }
    }
    return rows.sort((a, b) => b.bid - a.bid).slice(0, 10);
  }, [roomTeams, playerMap]);

  const liveSpendLeaders = useMemo(() => {
    return [...roomTeams]
      .map((t) => ({
        teamId: t.teamId,
        teamName: t.teamName || t.teamId,
        spent: toFiniteNumber(t.spent, 0),
        remaining: toFiniteNumber(t.budgetRemaining, 0),
        count: (t.squad || []).length,
      }))
      .sort((a, b) => b.spent - a.spent);
  }, [roomTeams]);

  const handleShareRoom = async () => {
    await Share.share({
      message: `Join my live IPL Auction Room #${roomId}! Open the app and enter code ${roomId}.`,
    }).catch(() => {});
  };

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

  if (room && ['expired', 'offline', 'cancelled'].includes(room.status)) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.bg, padding: 24 }]}>
        <Ionicons name="time-outline" size={44} color="#F59E0B" />
        <Text style={[styles.arenaTitle, { color: colors.text, textAlign: 'center' }]}>
          {room.status === 'cancelled' ? 'Auction Closed' : 'Room Expired'}
        </Text>
        <Text style={[styles.arenaSub, { color: colors.textMuted, textAlign: 'center', fontSize: 13 }]}>
          {syncError || 'This room is closed. Recorded auction history and results remain saved.'}
        </Text>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.bidPrimaryBtn, { backgroundColor: colors.primary, paddingHorizontal: 24 }]}
        >
          <Text style={[styles.bidPrimaryText, { color: colors.primaryText }]}>Back to Dashboard</Text>
        </TouchableOpacity>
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
        <View style={styles.hostRow}>
          <TouchableOpacity
            onPress={() => setShowLeaderboard(true)}
            accessibilityLabel="View live bid leaderboard"
            style={[styles.miniAction, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Ionicons name="trophy-outline" size={16} color={colors.accent} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowUpcomingQueue(true)}
            accessibilityLabel="View upcoming players queue"
            style={[styles.miniAction, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Ionicons name="list-outline" size={17} color={colors.accent} />
          </TouchableOpacity>
          {activeServer !== SERVER_LOCAL && (
            <TouchableOpacity
              onPress={handleShareRoom}
              accessibilityLabel="Share room code"
              style={[styles.miniAction, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Ionicons name="share-social-outline" size={16} color={colors.primary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => setShowHowItWorks(true)}
            style={[styles.miniAction, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Ionicons name="help-circle-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
          {isHost && (
            <>
              <TouchableOpacity
                onPress={togglePause}
                style={[styles.miniAction, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Ionicons name={isAuctionPaused ? 'play' : 'pause'} size={16} color={colors.accent} />
              </TouchableOpacity>
              {activeServer === SERVER_LOCAL && (
                <TouchableOpacity
                  onPress={confirmFastForward}
                  accessibilityLabel="Fast forward remaining lots"
                  style={[styles.miniAction, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <Ionicons name="play-forward" size={16} color={colors.primary} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={confirmEndAuction}
                accessibilityLabel="End auction early"
                style={[styles.miniAction, { backgroundColor: 'rgba(239,68,68,0.14)', borderColor: 'rgba(239,68,68,0.3)' }]}
              >
                <Ionicons name="stop" size={16} color="#EF4444" />
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      {/* Network Reconnect Alert */}
      {(!isConnected || socketStatus === 'reconnecting' || (!socketConnected && activeServer !== SERVER_LOCAL)) && (
        <View style={styles.reconnectBanner}>
          <Ionicons name="wifi" size={15} color="#FEF08A" />
          <Text style={styles.reconnectText}>
            Reconnecting to live bidding server... Your purse &amp; squad are preserved.
          </Text>
        </View>
      )}

      {isAuctionPaused && (
        <View style={[styles.reconnectBanner, { backgroundColor: 'rgba(59,130,246,0.16)' }]}>
          <Ionicons name="pause-circle" size={15} color="#93C5FD" />
          <Text style={[styles.reconnectText, { color: '#DBEAFE', flex: 1 }]}>
            {room?.pauseReason === 'creator_offline'
              ? 'Paused automatically: creator went offline.'
              : room?.pauseReason === 'all_participants_offline'
              ? 'Paused automatically: all managers disconnected.'
              : 'Auction is currently paused by the host.'}
          </Text>
          {isHost && (
            <TouchableOpacity
              onPress={() => togglePause().catch(() => {})}
              style={{ backgroundColor: colors.primary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primaryText }}>Resume</Text>
            </TouchableOpacity>
          )}
          {!isHost && room?.hostExpiresAt && Date.now() >= new Date(room.hostExpiresAt).getTime() && (
            <TouchableOpacity
              onPress={() => claimHost().catch(() => {})}
              style={{ backgroundColor: colors.accent, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: colors.accentText }}>Claim Host</Text>
            </TouchableOpacity>
          )}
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

              {currentPlayer?.stats && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {Object.entries(currentPlayer.stats)
                    .slice(0, 5)
                    .map(([k, v]) => (
                      <View
                        key={k}
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                          borderRadius: 9,
                          backgroundColor: colors.surfaceAlt,
                          borderWidth: 1,
                          borderColor: colors.border,
                        }}
                      >
                        <Text style={{ fontSize: 9, fontWeight: '800', color: colors.textMuted }}>
                          {k.toUpperCase()}
                        </Text>
                        <Text style={{ fontSize: 12, fontWeight: '900', color: colors.text }}>
                          {String(v ?? '—')}
                        </Text>
                      </View>
                    ))}
                </View>
              )}

              {/* Thinking Indicator & Sold/Unsold Announcement */}
              {live?.status === 'bidding' && live?.thinkingBot?.name && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(245,158,11,0.14)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.35)' }}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#F59E0B' }} />
                  <Text style={{ color: '#FCD34D', fontSize: 11.5, fontWeight: '800' }}>
                    {live.thinkingBot.name}{live.thinkingBot.teamId ? ` (${live.thinkingBot.teamId})` : ''} is thinking...
                  </Text>
                </View>
              )}
              {(live?.status === 'sold' || live?.status === 'unsold') && (
                <View
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    borderWidth: 1,
                    backgroundColor: live.status === 'sold' ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.14)',
                    borderColor: live.status === 'sold' ? 'rgba(16,185,129,0.4)' : 'rgba(239,68,68,0.35)',
                  }}
                >
                  <Text style={{ color: live.status === 'sold' ? '#34D399' : '#F87171', fontSize: 13, fontWeight: '900' }}>
                    {live.status === 'sold'
                      ? `SOLD to ${live.highBidderName || live.highBidderTeamId}${live.highBidderTeamId && live.highBidderName !== live.highBidderTeamId ? ` (${live.highBidderTeamId})` : ''} for ₹${formatCrores(live.currentBid || 0)} Cr`
                      : `${currentPlayer?.name || 'Player'} — UNSOLD`}
                  </Text>
                </View>
              )}

              {/* Current Bid & Leading Bidder Banner */}
              <View style={[styles.bidBanner, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <View>
                  <Text style={[styles.bidKicker, { color: colors.textMuted }]}>
                    {hasValidBid ? 'CURRENT BID' : `BASE ₹${formatCrores(currentPlayer?.basePrice || 0)} CR`}
                  </Text>
                  <Text style={[styles.bidAmount, { color: colors.accent }]}>
                    {hasValidBid ? `₹${formatCrores(live?.currentBid)} Cr` : '₹0.00 Cr'}
                  </Text>
                </View>

                {hasValidBid && live?.highBidderTeamId ? (
                  <View style={styles.holderRow}>
                    <TeamCrestBadge teamId={live.highBidderTeamId} size="sm" />
                    <View>
                      <Text style={{ fontSize: 9, fontWeight: '800', color: colors.accent }}>
                        LEADING BIDDER
                      </Text>
                      <Text style={[styles.holderName, { color: colors.text }]}>
                        {live.highBidderTeamId} | {live.highBidderName || live.highBidderTeamId}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 9, fontWeight: '800', color: colors.textMuted }}>
                      LEADING BIDDER
                    </Text>
                    <Text style={[styles.noBidText, { color: colors.textMuted }]}>
                      NO BIDS
                    </Text>
                  </View>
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

              {bidSuccess && <Text style={{ color: '#10B981', fontWeight: '800', fontSize: 12 }}>{bidSuccess}</Text>}
              {bidError && <Text style={styles.errorText}>{bidError}</Text>}

              {/* Interactive Bid Controls */}
              {myTeam && (
                <View style={styles.controls}>
                  <TouchableOpacity
                    disabled={isHighBidder || isBiddingInFlight || live?.status !== 'bidding' || room?.status !== 'active'}
                    onPress={() => handleBid(nextBidAmount)}
                    style={[
                      styles.bidPrimaryBtn,
                      {
                        backgroundColor: isHighBidder ? colors.success : colors.accent,
                        opacity: !isBiddingInFlight && live?.status === 'bidding' && room?.status === 'active' ? 1 : 0.5,
                      },
                    ]}
                  >
                    <Ionicons name="hammer" size={18} color={isHighBidder ? '#FFF' : colors.accentText} />
                    <Text style={[styles.bidPrimaryText, { color: isHighBidder ? '#FFF' : colors.accentText }]}>
                      {isBiddingInFlight
                        ? 'Placing Bid...'
                        : isHighBidder
                        ? 'You Hold Highest Bid'
                        : `Place Bid ₹${formatCrores(nextBidAmount)} Cr`}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.quickRow}>
                    {[0.5, 0.75, 1.0].map((jump) => {
                      const base = hasValidBid ? toFiniteNumber(live?.currentBid, 0) : toFiniteNumber(currentPlayer?.basePrice, 0.2);
                      const jumpVal = r2(base + jump);
                      return (
                        <TouchableOpacity
                          key={jump}
                          disabled={isHighBidder || isBiddingInFlight || live?.status !== 'bidding' || room?.status !== 'active'}
                          onPress={() => handleBid(jumpVal)}
                          style={[
                            styles.quickBtn,
                            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                          ]}
                        >
                          <Text style={[styles.quickBtnText, { color: colors.text }]}>
                            +{jump} Cr
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      disabled={isHighBidder || live?.status !== 'bidding' || room?.status !== 'active'}
                      onPress={votePass}
                      style={[
                        styles.passBtn,
                        {
                          borderColor: hasUserPassed ? colors.accent : colors.border,
                          backgroundColor: hasUserPassed ? colors.badgeBg : colors.surfaceAlt,
                        },
                      ]}
                    >
                      <Text style={[styles.passText, { color: hasUserPassed ? colors.accent : colors.textMuted }]}>
                        {activeServer !== SERVER_LOCAL && activeHumans.length > 1
                          ? hasUserPassed
                            ? `Passed (${passedCount}/${activeHumans.length})`
                            : `Pass (${passedCount}/${activeHumans.length})`
                          : 'Pass Lot'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {currentLotBids.length > 0 && (
                <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 6 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: colors.textMuted }}>
                    LOT BIDDING HISTORY ({currentLotBids.length})
                  </Text>
                  {currentLotBids.map((b: any, idx: number) => {
                    const bTeamId = b.teamId || b.team_id || '';
                    const bName = b.bidderName || b.bidder_name || bTeamId;
                    const bAmt = toFiniteNumber(b.bidAmount ?? b.bid_amount_cr, 0);
                    return (
                      <View
                        key={b.id || `${b.bidSeq || idx}`}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 10,
                          backgroundColor: idx === 0 ? colors.badgeBg : 'transparent',
                          borderWidth: idx === 0 ? 1 : 0,
                          borderColor: colors.border,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                          <TeamCrestBadge teamId={bTeamId || 'MI'} size="sm" />
                          <Text style={{ color: colors.text, fontSize: 12, fontWeight: idx === 0 ? '900' : '700' }} numberOfLines={1}>
                            {bTeamId} • {bName}
                          </Text>
                        </View>
                        <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '900' }}>
                          ₹{formatCrores(bAmt)} Cr
                        </Text>
                      </View>
                    );
                  })}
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
                    Teams ({roomTeams.length})
                  </Text>
                </TouchableOpacity>
                {myTeam && (
                  <TouchableOpacity
                    onPress={() => setMobilePanel('squad')}
                    style={[
                      styles.panelTab,
                      mobilePanel === 'squad' && { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.panelTabText,
                        { color: mobilePanel === 'squad' ? '#FFF' : colors.textMuted },
                      ]}
                    >
                      My Squad ({myEnrichedSquad.length})
                    </Text>
                  </TouchableOpacity>
                )}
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
                    Chat &amp; Feed
                  </Text>
                </TouchableOpacity>
              </View>

              {mobilePanel === 'squad' ? (
                <View style={{ gap: 8 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: colors.surfaceAlt,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <View>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: colors.textMuted }}>
                        SQUAD BALANCE
                      </Text>
                      <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                        {myDeptBalance?.verdict || 'Building Squad'}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: colors.accent }}>
                      {Number(myDeptBalance?.overallScore || 0).toFixed(0)}
                    </Text>
                  </View>
                  {myEnrichedSquad.length === 0 ? (
                    <Text style={[styles.feedLine, { color: colors.textMuted }]}>
                      You haven&apos;t signed any players yet. Raise your paddle!
                    </Text>
                  ) : (
                    myEnrichedSquad.map((p: any, idx: number) => (
                      <View
                        key={p.id || idx}
                        style={[styles.teamRow, { borderColor: colors.border }]}
                      >
                        <View style={[styles.teamRowLeft, { flex: 1 }]}>
                          <PlayerAvatar name={p.name} uri={p.image} size={34} accentColor={colors.accent} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.teamRowName, { color: colors.text }]} numberOfLines={1}>
                              {p.name}
                            </Text>
                            <Text style={[styles.teamRowSub, { color: colors.textMuted }]}>
                              {p.role || 'Player'} • {p.country || 'IND'}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.teamPurse, { color: colors.accent }]}>
                          {p.bid != null ? `₹${formatCrores(p.bid)} Cr` : 'Retained'}
                        </Text>
                      </View>
                    ))
                  )}
                </View>
              ) : mobilePanel === 'teams' ? (
                <View style={styles.teamList}>
                  {roomTeams.map((t) => {
                    const mgr = (room?.players || []).find((p) => p.team === t.teamId);
                    const dotColor = !mgr
                      ? '#6B7280'
                      : mgr.isBot || mgr.isOnline || mgr.presenceStatus === 'online'
                      ? '#10B981'
                      : mgr.presenceStatus === 'reconnecting'
                      ? '#F59E0B'
                      : '#6B7280';
                    return (
                    <TouchableOpacity
                      key={t.userId || t.teamId}
                      onPress={() => setInspectedTeam(t)}
                      style={[styles.teamRow, { borderColor: colors.border }]}
                    >
                      <View style={styles.teamRowLeft}>
                        <TeamCrestBadge teamId={t.teamId} size="sm" />
                        <View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dotColor }} />
                            <Text style={[styles.teamRowName, { color: colors.text }]}>
                              {t.teamId} • {t.teamName}
                            </Text>
                          </View>
                          <Text style={[styles.teamRowSub, { color: colors.textMuted }]}>
                            {(t.squad || []).length} players • {countOverseas(t.squad || [])} OS
                            {mgr?.isBot && mgr?.personalityLabel ? ` • ${mgr.personalityLabel}` : ''}
                          </Text>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.teamPurse, { color: colors.accent }]}>
                          ₹{formatCrores(t.budgetRemaining || 0)} Cr
                        </Text>
                        <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                      </View>
                    </TouchableOpacity>
                    );
                  })}
                </View>
              ) : (
                <View style={styles.feedBox}>
                  {(() => {
                    const filteredFeed = messages
                      .filter(
                        (m) =>
                          m.type !== 'unsold' &&
                          !/\bUNSOLD\b/i.test(m.text || '') &&
                          !/went unsold/i.test(m.text || '')
                      )
                      .slice(-12);
                    if (filteredFeed.length === 0) {
                      return (
                        <Text style={[styles.feedLine, { color: colors.textMuted }]}>
                          No players sold yet.
                        </Text>
                      );
                    }
                    return filteredFeed.map((m, idx) => (
                      <Text key={m.id || idx} style={[styles.feedLine, { color: colors.text }]}>
                        <Text style={{ fontWeight: '800', color: colors.accent }}>
                          {m.sender}:{' '}
                        </Text>
                        {m.text}
                      </Text>
                    ));
                  })()}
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
                        <Ionicons name="send" size={15} color={colors.primaryText} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>
        </View>
      </ScrollView>

      <Modal visible={showLeaderboard} animationType="slide" transparent onRequestClose={() => setShowLeaderboard(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 20, maxHeight: '86%', padding: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="trophy" size={18} color={colors.accent} />
                <Text style={{ color: colors.text, fontSize: 16, fontWeight: '900' }}>
                  Live Bid Leaderboard
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowLeaderboard(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              <Text style={{ fontSize: 10, fontWeight: '900', letterSpacing: 1, color: colors.textMuted }}>
                TOP EXPENSIVE BUYS ({liveTopBuys.length})
              </Text>
              {liveTopBuys.length === 0 ? (
                <Text style={{ color: colors.textMuted, fontSize: 12, fontStyle: 'italic' }}>
                  Sold players will appear here live as the hammer falls.
                </Text>
              ) : (
                liveTopBuys.map((p, idx) => (
                  <View
                    key={p.key}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: idx === 0 ? colors.badgeBg : colors.surfaceAlt,
                      borderWidth: 1,
                      borderColor: idx === 0 ? colors.accent : colors.border,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Text style={{ fontSize: 12, fontWeight: '900', color: idx === 0 ? colors.accent : colors.textMuted, width: 22 }}>
                        #{idx + 1}
                      </Text>
                      <PlayerAvatar name={p.name} uri={p.image} size={36} accentColor={colors.accent} />
                      <TeamCrestBadge teamId={p.teamId} size="sm" />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 10.5 }} numberOfLines={1}>
                          {p.role} • {p.teamId}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '900' }}>
                      ₹{formatCrores(p.bid)} Cr
                    </Text>
                  </View>
                ))
              )}

              <Text style={{ fontSize: 10, fontWeight: '900', letterSpacing: 1, color: colors.textMuted, marginTop: 6 }}>
                HIGHEST SPENDING FRANCHISES
              </Text>
              {liveSpendLeaders.map((t, idx) => (
                <View
                  key={t.teamId}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 8,
                    borderBottomWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: colors.textMuted, width: 20 }}>
                      #{idx + 1}
                    </Text>
                    <TeamCrestBadge teamId={t.teamId} size="sm" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '800' }} numberOfLines={1}>
                        {t.teamId} • {t.teamName}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 10.5 }}>
                        {t.count} players • ₹{formatCrores(t.remaining)} Cr left
                      </Text>
                    </View>
                  </View>
                  <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: '900' }}>
                    ₹{formatCrores(t.spent)} Cr
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={showUpcomingQueue} animationType="slide" transparent onRequestClose={() => setShowUpcomingQueue(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 20, maxHeight: '85%', padding: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '900' }}>
                Upcoming Players ({upcomingLots.length})
              </Text>
              <TouchableOpacity onPress={() => setShowUpcomingQueue(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={queueQuery}
              onChangeText={setQueueQuery}
              placeholder="Search upcoming lots..."
              placeholderTextColor={colors.textMuted}
              style={{
                borderRadius: 10,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceAlt,
                color: colors.text,
                paddingHorizontal: 10,
                paddingVertical: 8,
                fontSize: 12,
              }}
            />
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {upcomingLots.length === 0 ? (
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  No upcoming lots found.
                </Text>
              ) : (
                upcomingLots.map((item) => (
                  <View
                    key={`${item.lotNumber}-${item.player.id}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: 8,
                      borderRadius: 12,
                      backgroundColor: colors.surfaceAlt,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                      <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '900', width: 32 }}>
                        #{item.lotNumber}
                      </Text>
                      <PlayerAvatar name={item.player.name} uri={item.player.image} size={34} accentColor={colors.accent} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }} numberOfLines={1}>
                          {item.player.name}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 10.5 }}>
                          {item.player.role || 'Player'} • {item.player.set || 'Pool'}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ color: colors.accent, fontSize: 11.5, fontWeight: '900' }}>
                      ₹{formatCrores(item.player.basePrice || 0)} Cr
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={Boolean(inspectedTeam)} animationType="slide" transparent onRequestClose={() => setInspectedTeam(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 20, maxHeight: '85%', padding: 16, gap: 10 }}>
            {inspectedTeam && (
              <>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <TeamCrestBadge teamId={inspectedTeam.teamId} size="sm" />
                    <View>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '900' }}>
                        {inspectedTeam.teamId} • {inspectedTeam.teamName}
                      </Text>
                      <Text style={{ color: colors.accent, fontSize: 11.5, fontWeight: '800' }}>
                        Purse Left: ₹{formatCrores(inspectedTeam.budgetRemaining || 0)} Cr • {(inspectedTeam.squad || []).length} Players
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => setInspectedTeam(null)}>
                    <Ionicons name="close" size={22} color={colors.text} />
                  </TouchableOpacity>
                </View>
                <ScrollView contentContainerStyle={{ gap: 8 }}>
                  {(inspectedTeam.squad || []).length === 0 ? (
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      No players signed yet.
                    </Text>
                  ) : (
                    (inspectedTeam.squad || []).map((entry: any, idx: number) => {
                      const id = typeof entry === 'string' ? entry : entry?.id || entry?.playerId;
                      const info = playerMap.get(id) || {};
                      const name = entry?.name || info.name || 'Player';
                      const role = entry?.role || info.role || 'Player';
                      const country = entry?.country || info.country || 'IND';
                      const img = entry?.image || info.image || '';
                      const bid = typeof entry === 'object' ? entry?.bid : null;
                      return (
                        <View
                          key={`${id}-${idx}`}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingVertical: 6,
                            borderBottomWidth: 1,
                            borderColor: colors.border,
                          }}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                            <PlayerAvatar name={name} uri={img} size={34} accentColor={colors.accent} />
                            <View style={{ flex: 1 }}>
                              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }} numberOfLines={1}>
                                {name}
                              </Text>
                              <Text style={{ color: colors.textMuted, fontSize: 10.5 }}>
                                {role} • {country}
                              </Text>
                            </View>
                          </View>
                          <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '900' }}>
                            {bid != null ? `₹${formatCrores(bid)} Cr` : 'Retained'}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </ScrollView>
              </>
            )}
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={showHowItWorks} animationType="slide" transparent onRequestClose={() => setShowHowItWorks(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 20, maxHeight: '85%', padding: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '900' }}>How IPL Auction Works</Text>
              <TouchableOpacity onPress={() => setShowHowItWorks(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                • Bidding opens at each player base price, rising by +₹0.20 Cr (&lt; ₹5 Cr) or +₹0.25 Cr (≥ ₹5 Cr).
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                • Every valid bid commits atomically in PostgreSQL, updates the Leading Bidder across all devices, and resets the countdown timer.
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                • Purse balances deduct only when a player is confirmed SOLD; UNSOLD lots deduct ₹0.00 Cr.
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                • Wait rooms expire after 5m inactivity/creator disconnect; active rooms pause safely and preserve all bids and squads.
              </Text>
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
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
