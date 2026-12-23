import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import { AI_BOT_ROSTER, SERVER_LOCAL, TEAMS, calculateCustomTeamState, formatCrores } from '../../../shared/index.js';
import { TeamCrestBadge } from '../components/TeamCrestBadge';
import { useAuth } from '../contexts/AuthContext';
import { useAuction } from '../contexts/AuctionContext';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

export function LobbyScreen({ route, navigation }: { route: any; navigation: any }) {
  const { roomId, server } = route.params || {};
  const { colors } = useAppTheme();
  const { isTablet } = useResponsive();
  const { user } = useAuth();
  const {
    room,
    loading,
    socketStatus,
    syncError,
    messages,
    subscribeToRoom,
    unsubscribeRoom,
    selectFranchise,
    fillEmptyTeamsWithBots,
    removeBotTeam,
    startAuction,
    sendChatMessage,
  } = useAuction();

  const [chatInput, setChatInput] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBotGuide, setShowBotGuide] = useState(false);
  const isLocalSolo = server === SERVER_LOCAL || room?.server === SERVER_LOCAL;
  const filledCount = (room?.players || []).filter((p) => p.team).length;

  useEffect(() => {
    if (roomId) {
      subscribeToRoom(roomId, server);
    }
    return () => unsubscribeRoom();
  }, [roomId, server, subscribeToRoom, unsubscribeRoom]);

  useEffect(() => {
    if (room?.status === 'active' || room?.status === 'paused') {
      navigation.replace('AuctionArena', { roomId: room.id, server: room.server });
    } else if (room?.status === 'completed') {
      navigation.replace('Summary', { roomId: room.id, server: room.server });
    }
  }, [room?.status, room?.id, room?.server, navigation]);

  const isHost = room?.hostId === user?.uid;

  const handleShare = async () => {
    await Share.share({
      message: `Join my IPL Auction Room #${roomId} (Server: ${server})! Enter code ${roomId} in Web, Android, or iOS.`,
    });
  };

  const handleTeamTap = async (teamId: string) => {
    setError(null);
    setActionBusy(true);
    try {
      await selectFranchise(teamId);
    } catch (e: any) {
      setError(e?.message || 'Unable to claim team.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleStart = async () => {
    setError(null);
    setActionBusy(true);
    try {
      await startAuction();
    } catch (e: any) {
      setError(e?.message || 'Unable to start auction.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendChat = async () => {
    if (!chatInput.trim()) return;
    const text = chatInput;
    setChatInput('');
    await sendChatMessage(text);
  };

  if (loading && !room) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Connecting to Room #{roomId}...
        </Text>
      </SafeAreaView>
    );
  }

  if (room && ['expired', 'offline', 'cancelled'].includes(room.status)) {
    const cancelled = room.status === 'cancelled';
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.bg, padding: 24 }]}>
        <Ionicons name="time-outline" size={44} color="#F59E0B" />
        <Text style={[styles.roomTitle, { color: colors.text, textAlign: 'center' }]}>
          {cancelled ? 'Room Closed by Host' : 'Room Expired'}
        </Text>
        <Text style={[styles.roomSub, { color: colors.textMuted, textAlign: 'center', fontSize: 13 }]}>
          {syncError || 'This auction room expired after 5 minutes of inactivity or creator offline timeout.'}
        </Text>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.startBtn, { backgroundColor: colors.primary, paddingHorizontal: 24 }]}
        >
          <Text style={[styles.startText, { color: '#FFF' }]}>Back to Dashboard</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <View style={[styles.topBar, { borderColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.flex}>
          <Text style={[styles.roomTitle, { color: colors.text }]}>Lobby #{roomId}</Text>
          <Text style={[styles.roomSub, { color: colors.textMuted }]}>
            {room?.auctionType?.toUpperCase() || 'MEGA'} • {room?.server || server}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setShowBotGuide(true)}
          accessibilityLabel="View AI bot strategies"
          style={[styles.shareBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Ionicons name="hardware-chip-outline" size={18} color={colors.accent} />
        </TouchableOpacity>
        {!isLocalSolo && (
          <TouchableOpacity
            onPress={handleShare}
            accessibilityLabel="Share room invite code"
            style={[styles.shareBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Ionicons name="share-social" size={18} color={colors.accent} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {socketStatus === 'reconnecting' && (
          <View style={styles.reconnectBanner}>
            <Text style={styles.reconnectText}>Reconnecting live presence...</Text>
          </View>
        )}
        {(syncError || error) && (
          <View style={styles.errBanner}>
            <Text style={styles.errText}>{syncError || error}</Text>
          </View>
        )}

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, paddingVertical: 12 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <View>
              <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>MODE</Text>
              <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                {(room?.auctionType || 'mega').toUpperCase()}
              </Text>
            </View>
            <View>
              <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>PURSE</Text>
              <Text style={{ fontSize: 13, fontWeight: '900', color: colors.accent }}>
                ₹{formatCrores(room?.settings?.budget || (room?.auctionType === 'mini' ? 130 : room?.auctionType === 'sprint11' ? 90 : room?.auctionType === 'mini5' ? 60 : room?.auctionType === 'legends' ? 100 : 120))} Cr
              </Text>
            </View>
            <View>
              <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>SQUAD CAP</Text>
              <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                {room?.squadLimit || 25} Players
              </Text>
            </View>
            <View>
              <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>OVERSEAS</Text>
              <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                Max {room?.overseasLimit || 8}
              </Text>
            </View>
            <View>
              <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>BID TIMER</Text>
              <Text style={{ fontSize: 13, fontWeight: '900', color: colors.primary }}>
                {room?.settings?.bidTimer || 10}s
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.layout, isTablet && styles.layoutTablet]}>
          {/* Franchises Column */}
          <View style={[styles.card, isTablet && styles.flex, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Franchises ({filledCount}/10) •{' '}
                {(room?.players || []).filter((p) => !p.isBot && p.presenceStatus === 'online').length} Online
              </Text>
              {isHost && !isLocalSolo && (
                <TouchableOpacity
                  disabled={actionBusy || filledCount >= TEAMS.length}
                  onPress={fillEmptyTeamsWithBots}
                  style={[
                    styles.botFillBtn,
                    { backgroundColor: colors.primary, opacity: filledCount >= TEAMS.length ? 0.45 : 1 },
                  ]}
                >
                  <Text style={styles.botFillText}>+ Fill AI Bots</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.teamGrid}>
              {TEAMS.map((t) => {
                const claimant = (room?.players || []).find((p) => p.team === t.id);
                const isMine = claimant?.id === user?.uid;
                const isBot = String(claimant?.id || '').startsWith('bot_');
                const miniInfo =
                  room?.auctionType === 'mini' ? calculateCustomTeamState(t.id) : null;

                return (
                  <TouchableOpacity
                    key={t.id}
                    disabled={actionBusy || (Boolean(claimant) && !isMine)}
                    onPress={() => handleTeamTap(t.id)}
                    style={[
                      styles.teamSlot,
                      {
                        borderColor: isMine ? colors.accent : colors.border,
                        backgroundColor: isMine ? colors.badgeBg : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <TeamCrestBadge teamId={t.id} size="sm" />
                    <View style={styles.flex}>
                      <Text style={[styles.slotName, { color: colors.text }]}>{t.name}</Text>
                      <View style={styles.presenceRow}>
                        {claimant && (
                          <View
                            style={[
                              styles.presenceDot,
                              {
                                backgroundColor:
                                  claimant.isBot || claimant.isOnline || claimant.presenceStatus === 'online'
                                    ? '#10B981'
                                    : claimant.presenceStatus === 'reconnecting'
                                    ? '#F59E0B'
                                    : '#6B7280',
                              },
                            ]}
                          />
                        )}
                        <Text style={[styles.slotOwner, { color: colors.textMuted }]} numberOfLines={1}>
                          {claimant
                            ? isMine
                              ? 'You (Online)'
                              : `${claimant.name} (${isBot ? 'BOT' : (claimant.presenceStatus || (claimant.isOnline ? 'online' : 'offline')).toUpperCase()})`
                            : 'Available'}
                        </Text>
                      </View>
                      {isBot && claimant?.personalityLabel && (
                        <Text style={[styles.miniText, { color: colors.accent }]} numberOfLines={1}>
                          {claimant.personalityLabel}
                        </Text>
                      )}
                      {miniInfo && (
                        <Text style={[styles.miniText, { color: colors.accent }]}>
                          ₹{formatCrores(miniInfo.remainingPurse)}Cr left
                        </Text>
                      )}
                    </View>
                    {isHost && !isLocalSolo && isBot && claimant && (
                      <TouchableOpacity onPress={() => removeBotTeam(claimant.id)}>
                        <Ionicons name="close-circle" size={18} color="#EF4444" />
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {isHost && (
              <TouchableOpacity
                disabled={actionBusy || filledCount < 2}
                onPress={handleStart}
                style={[styles.startBtn, { backgroundColor: colors.accent, opacity: filledCount < 2 ? 0.5 : 1 }]}
              >
                <Text style={[styles.startText, { color: colors.accentText }]}>
                  {filledCount < 2 ? 'Need at Least 2 Teams' : 'Start Live Auction'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Chat Column (multiplayer) or AI Roster Summary (offline solo) */}
          {isLocalSolo ? (
            <View style={[styles.card, isTablet && { width: 340 }, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>9 Named AI Strategists</Text>
              {AI_BOT_ROSTER.map((bot) => (
                <View key={bot.key} style={{ paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                    {bot.name} • <Text style={{ color: colors.accent }}>{bot.personalityLabel}</Text>
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 1 }}>{bot.description}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={[styles.card, isTablet && { width: 340 }, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Lobby Chat</Text>
            <View style={styles.chatList}>
              {messages.slice(-10).map((m) => (
                <View key={m.id} style={styles.chatLine}>
                  <Text style={[styles.chatSender, { color: colors.accent }]}>
                    {m.sender}:
                  </Text>
                  <Text style={[styles.chatMsg, { color: colors.text }]}>{m.text}</Text>
                </View>
              ))}
              {messages.length === 0 && (
                <Text style={[styles.emptyChat, { color: colors.textMuted }]}>
                  Invite friends on Web, Android, or iOS to join with code #{roomId}.
                </Text>
              )}
            </View>

            <View style={styles.chatInputRow}>
              <TextInput
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Say hello to managers..."
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.chatInput,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />
              <TouchableOpacity
                onPress={handleSendChat}
                style={[styles.sendBtn, { backgroundColor: colors.primary }]}
              >
                <Ionicons name="send" size={16} color="#FFF" />
              </TouchableOpacity>
            </View>
          </View>
          )}
        </View>
      </ScrollView>

      <Modal visible={showBotGuide} animationType="slide" transparent onRequestClose={() => setShowBotGuide(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 20, maxHeight: '85%', padding: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '900' }}>AI Bidding Strategists</Text>
              <TouchableOpacity onPress={() => setShowBotGuide(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {AI_BOT_ROSTER.map((bot) => (
                <View key={bot.key} style={{ padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt }}>
                  <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                    {bot.name} • <Text style={{ color: colors.accent }}>{bot.personalityLabel}</Text>
                  </Text>
                  <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>{bot.description}</Text>
                </View>
              ))}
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
  loadingText: { fontSize: 13, fontWeight: '700' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { padding: 4 },
  roomTitle: { fontSize: 18, fontWeight: '900' },
  roomSub: { fontSize: 11 },
  shareBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: 16, gap: 14 },
  errBanner: {
    backgroundColor: 'rgba(239,68,68,0.15)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.4)',
  },
  errText: { color: '#F87171', fontSize: 12, fontWeight: '700' },
  reconnectBanner: {
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.4)',
  },
  reconnectText: { color: '#FCD34D', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  presenceRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  presenceDot: { width: 7, height: 7, borderRadius: 4 },
  layout: { gap: 14 },
  layoutTablet: { flexDirection: 'row', alignItems: 'flex-start' },
  card: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 16, fontWeight: '900' },
  botFillBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  botFillText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  teamGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  teamSlot: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 10,
  },
  slotName: { fontSize: 13, fontWeight: '800' },
  slotOwner: { fontSize: 11 },
  miniText: { fontSize: 10, fontWeight: '800', marginTop: 1 },
  startBtn: { borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  startText: { fontSize: 14, fontWeight: '900' },
  chatList: { minHeight: 120, gap: 6 },
  chatLine: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  chatSender: { fontSize: 12, fontWeight: '800' },
  chatMsg: { fontSize: 12, flexShrink: 1 },
  emptyChat: { fontSize: 12, fontStyle: 'italic' },
  chatInputRow: { flexDirection: 'row', gap: 8 },
  chatInput: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  sendBtn: { width: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
