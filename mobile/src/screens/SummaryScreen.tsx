import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  IPL_PLAYERS,
  SERVER_LOCAL,
  computeSquadDepartmentBalance,
  countOverseas,
  formatCrores,
} from '../../../shared/index.js';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { TeamCrestBadge } from '../components/TeamCrestBadge';
import { useAuction } from '../contexts/AuctionContext';
import { fetchTeamsForAuction, generateAuctionAiRating } from '../services/directoryApi';
import { loadLocalSoloRoomAsync } from '../services/localStorageEngine';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

export function SummaryScreen({ route, navigation }: { route: any; navigation: any }) {
  const { roomId, server } = route.params || {};
  const { colors } = useAppTheme();
  const { isTablet } = useResponsive();
  const { room, roomTeams, subscribeToRoom, unsubscribeRoom } = useAuction();

  const [fallbackTeams, setFallbackTeams] = useState<any[]>([]);
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const [cardTeam, setCardTeam] = useState<any | null>(null);
  const [loadingFallback, setLoadingFallback] = useState(false);
  const [activeTab, setActiveTab] = useState<'squads' | 'top' | 'unsold'>('squads');
  const [aiReport, setAiReport] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    if (roomId) {
      subscribeToRoom(roomId, server);
    }
    return () => unsubscribeRoom();
  }, [roomId, server, subscribeToRoom, unsubscribeRoom]);

  useEffect(() => {
    if (roomTeams.length > 0 || !roomId) return;
    setLoadingFallback(true);
    if (server === SERVER_LOCAL) {
      loadLocalSoloRoomAsync(roomId)
        .then((saved) => setFallbackTeams(saved?.roomTeams || saved?.teams || []))
        .finally(() => setLoadingFallback(false));
    } else {
      fetchTeamsForAuction(roomId)
        .then((rows) => setFallbackTeams(rows || []))
        .finally(() => setLoadingFallback(false));
    }
  }, [roomId, server, roomTeams.length]);

  const effectiveTeams = useMemo(
    () => (roomTeams.length > 0 ? roomTeams : fallbackTeams),
    [roomTeams, fallbackTeams]
  );

  const playerMap = useMemo(() => {
    const map = new Map<string, any>();
    IPL_PLAYERS.forEach((p) => map.set(p.id, p));
    return map;
  }, []);

  const topBuys = useMemo(() => {
    const rows: any[] = [];
    for (const t of effectiveTeams) {
      for (const entry of t.squad || []) {
        const id = typeof entry === 'string' ? entry : entry?.id || entry?.playerId;
        const info = playerMap.get(id) || {};
        const bid = typeof entry === 'object' ? Number(entry?.bid ?? 0) : 0;
        if (!id) continue;
        rows.push({
          id: `${t.teamId}_${id}`,
          playerName: entry?.name || info.name || id,
          role: entry?.role || info.role || 'Player',
          image: entry?.image || info.image || '',
          teamId: t.teamId || t.team_id,
          managerName: t.teamName || '',
          bid,
        });
      }
    }
    return rows.sort((a, b) => b.bid - a.bid).slice(0, 10);
  }, [effectiveTeams, playerMap]);

  const unsoldPlayers = useMemo(() => {
    return (room?.results || [])
      .filter((r: any) => String(r.status || '').toLowerCase() === 'unsold')
      .map((r: any) => {
        const info = playerMap.get(r.player_id) || {};
        return {
          id: r.id || r.player_id,
          name: info.name || r.player_id,
          role: info.role || 'Player',
          image: info.image || '',
          basePrice: info.basePrice ?? null,
        };
      });
  }, [room?.results, playerMap]);

  const totalSoldCount = useMemo(
    () => effectiveTeams.reduce((sum, t) => sum + ((t.squad || []).length), 0),
    [effectiveTeams]
  );
  const totalSpentAll = useMemo(
    () => effectiveTeams.reduce((sum, t) => sum + Number(t.spent || 0), 0),
    [effectiveTeams]
  );

  const rankedTeams = useMemo(() => {
    return effectiveTeams
      .map((t) => {
        const enriched = (t.squad || []).map((entry: any) => {
          const id = typeof entry === 'string' ? entry : entry?.id || entry?.playerId;
          const info = playerMap.get(id) || {};
          return {
            ...info,
            ...(typeof entry === 'object' ? entry : {}),
            id,
            name: entry?.name || info.name || 'Player',
          };
        });
        const rating = computeSquadDepartmentBalance(enriched, enriched.length === 0) as {
          overallScore?: number;
          verdict?: string;
        };
        return {
          ...t,
          enrichedSquad: enriched,
          score: Number(rating?.overallScore || 0),
          verdict: rating?.verdict || 'Balanced Roster',
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [effectiveTeams, playerMap]);

  const handleShareSquadCard = async (team: any) => {
    const squadLines = (team.enrichedSquad || []).slice(0, 15).map(
      (p: any, i: number) =>
        `${i + 1}. ${p.name} (${p.role || 'Player'}) — ${p.bid != null ? `₹${formatCrores(p.bid)} Cr` : 'Retained'}`
    );
    const text = [
      `🏆 ${team.teamId} SQUAD CARD • IPL Auction #${roomId}`,
      `Score: ${Number(team.score || 0).toFixed(0)}/100 • ${team.verdict || 'Balanced Roster'}`,
      `Players: ${(team.enrichedSquad || []).length} | OS: ${countOverseas(team.enrichedSquad || [])} | Spent: ₹${formatCrores(team.spent || 0)} Cr | Left: ₹${formatCrores(team.budgetRemaining ?? 0)} Cr`,
      '',
      ...squadLines,
    ].join('\n');
    await Share.share({ message: text }).catch(() => {});
  };

  const handleShareSummary = async () => {
    const winner = rankedTeams[0];
    const lines = [
      `IPL Auction Summary #${roomId}`,
      `Sold: ${totalSoldCount} | Total Spent: ₹${formatCrores(totalSpentAll)} Cr`,
      winner ? `Top Ranked: ${winner.teamId} (Score ${winner.score.toFixed(0)})` : '',
      topBuys[0] ? `Top Buy: ${topBuys[0].playerName} (${topBuys[0].teamId}) ₹${formatCrores(topBuys[0].bid)} Cr` : '',
    ].filter(Boolean);
    await Share.share({ message: lines.join('\n') }).catch(() => {});
  };

  const handleRunAiScout = async () => {
    if (!roomId || server === SERVER_LOCAL) {
      setAiReport('AI Scout cloud analysis is available for online backend rooms.');
      return;
    }
    setAiBusy(true);
    try {
      const res: any = await generateAuctionAiRating(roomId, true);
      if (typeof res?.analysis === 'string') {
        setAiReport(res.analysis);
      } else if (res?.analysis?.summary) {
        setAiReport(String(res.analysis.summary));
      } else {
        setAiReport(res?.error || 'AI Scout analysis is not available for this room yet.');
      }
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <View style={[styles.topBar, { borderColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.navigate('MainTabs')} style={styles.backBtn}>
          <Ionicons name="home" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: colors.text }]}>Auction Summary #{roomId}</Text>
          <Text style={[styles.sub, { color: colors.textMuted }]}>
            {room?.auctionType?.toUpperCase() || 'FINAL'} • {rankedTeams.length} Franchises
          </Text>
        </View>
        <TouchableOpacity onPress={handleShareSummary} style={styles.backBtn}>
          <Ionicons name="share-outline" size={20} color={colors.accent} />
        </TouchableOpacity>
      </View>

      {loadingFallback && rankedTeams.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {/* Summary Stats Bar */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <View>
                <Text style={[styles.scoreKicker, { color: colors.textMuted }]}>SOLD PLAYERS</Text>
                <Text style={[styles.scoreNum, { color: colors.text }]}>{totalSoldCount}</Text>
              </View>
              <View>
                <Text style={[styles.scoreKicker, { color: colors.textMuted }]}>TOTAL SPENT</Text>
                <Text style={[styles.scoreNum, { color: colors.accent }]}>₹{formatCrores(totalSpentAll)} Cr</Text>
              </View>
              <View>
                <Text style={[styles.scoreKicker, { color: colors.textMuted }]}>TOP BUY</Text>
                <Text style={[styles.scoreNum, { color: colors.text }]}>
                  {topBuys[0] ? `₹${formatCrores(topBuys[0].bid)} Cr` : '—'}
                </Text>
              </View>
              <View>
                <Text style={[styles.scoreKicker, { color: colors.textMuted }]}>UNSOLD</Text>
                <Text style={[styles.scoreNum, { color: colors.danger }]}>{unsoldPlayers.length}</Text>
              </View>
            </View>
            <TouchableOpacity
              disabled={aiBusy}
              onPress={handleRunAiScout}
              style={{
                marginTop: 4,
                borderRadius: 12,
                paddingVertical: 10,
                paddingHorizontal: 14,
                backgroundColor: colors.primary,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                opacity: aiBusy ? 0.65 : 1,
              }}
            >
              <Ionicons name="sparkles" size={14} color="#FFF" />
              <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '800' }}>
                {aiBusy ? 'Analyzing Squads...' : 'Run AI Scout Analysis'}
              </Text>
            </TouchableOpacity>
            {aiReport && (
              <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 18 }}>
                {aiReport}
              </Text>
            )}
          </View>

          {/* Tab Switcher */}
          <View style={{ flexDirection: 'row', gap: 6, backgroundColor: colors.card, padding: 4, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
            {(
              [
                { id: 'squads', label: `Squads (${rankedTeams.length})` },
                { id: 'top', label: 'Top Buys' },
                { id: 'unsold', label: `Unsold (${unsoldPlayers.length})` },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => setActiveTab(tab.id)}
                  style={{
                    flex: 1,
                    paddingVertical: 9,
                    borderRadius: 10,
                    alignItems: 'center',
                    backgroundColor: active ? colors.primary : 'transparent',
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '800', color: active ? '#FFF' : colors.textMuted }}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {activeTab === 'top' ? (
            <View style={{ gap: 8 }}>
              {topBuys.length === 0 ? (
                <Text style={[styles.emptyRoster, { color: colors.textMuted }]}>No sold players recorded yet.</Text>
              ) : (
                topBuys.map((p, i) => (
                  <View
                    key={p.id}
                    style={[styles.card, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    <View style={styles.teamLeft}>
                      <Text style={{ fontSize: 14, fontWeight: '900', color: colors.textMuted }}>#{i + 1}</Text>
                      <PlayerAvatar name={p.playerName} uri={p.image} size={42} accentColor={colors.accent} />
                      <TeamCrestBadge teamId={p.teamId || 'MI'} size="sm" />
                      <View style={styles.flex}>
                        <Text style={[styles.teamTitle, { color: colors.text }]} numberOfLines={1}>{p.playerName}</Text>
                        <Text style={[styles.teamMeta, { color: colors.textMuted }]}>
                          {p.role} • {p.teamId}{p.managerName ? ` (${p.managerName})` : ''}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.playerPrice, { color: colors.accent }]}>
                      ₹{formatCrores(p.bid)} Cr
                    </Text>
                  </View>
                ))
              )}
            </View>
          ) : activeTab === 'unsold' ? (
            <View style={{ gap: 8 }}>
              {unsoldPlayers.length === 0 ? (
                <Text style={[styles.emptyRoster, { color: colors.textMuted }]}>No unsold players recorded.</Text>
              ) : (
                unsoldPlayers.map((p: any) => (
                  <View
                    key={p.id}
                    style={[styles.card, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    <View style={styles.teamLeft}>
                      <PlayerAvatar name={p.name} uri={p.image} size={38} accentColor={colors.danger} />
                      <View style={styles.flex}>
                        <Text style={[styles.teamTitle, { color: colors.text }]} numberOfLines={1}>{p.name}</Text>
                        <Text style={[styles.teamMeta, { color: colors.textMuted }]}>{p.role}</Text>
                      </View>
                    </View>
                    <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '900' }}>
                      UNSOLD
                    </Text>
                  </View>
                ))
              )}
            </View>
          ) : (
          <View style={[styles.grid, isTablet && styles.gridTablet]}>
            {rankedTeams.map((team, rankIdx) => {
              const idKey = team.userId || team.teamId || String(rankIdx);
              const open = expandedTeamId === idKey || rankIdx === 0;
              const botMeta = (room?.players || []).find((p) => p.team === team.teamId && p.isBot);
              return (
                <View
                  key={idKey}
                  style={[
                    styles.card,
                    isTablet && styles.cardTablet,
                    { backgroundColor: colors.card, borderColor: rankIdx === 0 ? colors.accent : colors.border },
                  ]}
                >
                  <TouchableOpacity
                    onPress={() => setExpandedTeamId(open ? null : idKey)}
                    style={styles.cardHeader}
                  >
                    <View style={styles.teamLeft}>
                      <TeamCrestBadge teamId={team.teamId || 'MI'} size="md" />
                      <View style={styles.flex}>
                        <Text style={[styles.teamTitle, { color: colors.text }]}>
                          #{rankIdx + 1} • {team.teamId} ({team.teamName || botMeta?.name || 'IPL Fan'})
                        </Text>
                        <Text style={[styles.teamMeta, { color: colors.textMuted }]}>
                          {team.enrichedSquad.length} players • {countOverseas(team.enrichedSquad)} OS • Spent ₹
                          {formatCrores(team.spent || 0)} Cr • Left ₹{formatCrores(team.budgetRemaining ?? 0)} Cr
                        </Text>
                        {botMeta?.personalityLabel && (
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: colors.accent, marginTop: 1 }}>
                            {botMeta.personalityLabel}
                          </Text>
                        )}
                      </View>
                    </View>
                    <View style={styles.scoreCol}>
                      <Text style={[styles.scoreNum, { color: colors.accent }]}>
                        {team.score.toFixed(0)}
                      </Text>
                      <Text style={[styles.scoreKicker, { color: colors.textMuted }]}>SCORE</Text>
                    </View>
                  </TouchableOpacity>

                  {open && (
                    <View style={[styles.rosterBox, { borderColor: colors.border }]}>
                      {team.enrichedSquad.length === 0 ? (
                        <Text style={[styles.emptyRoster, { color: colors.textMuted }]}>
                          No players drafted yet.
                        </Text>
                      ) : (
                        team.enrichedSquad.map((p: any, idx: number) => (
                          <View key={p.id || idx} style={[styles.rosterRow, { alignItems: 'center' }]}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                              <PlayerAvatar name={p.name} uri={p.image} size={30} accentColor={colors.accent} />
                              <Text style={[styles.playerName, { color: colors.text, flex: 1 }]} numberOfLines={1}>
                                {idx + 1}. {p.name}
                              </Text>
                            </View>
                            <Text style={[styles.playerPrice, { color: colors.accent }]}>
                              {p.bid != null ? `₹${formatCrores(p.bid)} Cr` : 'Retained'}
                            </Text>
                          </View>
                        ))
                      )}
                      <TouchableOpacity
                        onPress={() => setCardTeam(team)}
                        style={{
                          marginTop: 8,
                          borderRadius: 10,
                          paddingVertical: 9,
                          backgroundColor: colors.surfaceAlt,
                          borderWidth: 1,
                          borderColor: colors.accent,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                        }}
                      >
                        <Ionicons name="card-outline" size={15} color={colors.accent} />
                        <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '800' }}>
                          Open &amp; Share Squad Card
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
          )}
        </ScrollView>
      )}
      <Modal visible={Boolean(cardTeam)} animationType="fade" transparent onRequestClose={() => setCardTeam(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 16 }}>
          {cardTeam && (
            <View
              style={{
                backgroundColor: colors.card,
                borderColor: colors.accent,
                borderWidth: 2,
                borderRadius: 24,
                maxHeight: '88%',
                padding: 18,
                gap: 12,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <TeamCrestBadge teamId={cardTeam.teamId || 'MI'} size="md" />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 10, fontWeight: '900', letterSpacing: 1.2, color: colors.accent }}>
                      IPL AUCTION #{roomId} • SQUAD CARD
                    </Text>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: colors.text }} numberOfLines={1}>
                      {cardTeam.teamId} • {cardTeam.teamName || 'IPL Fan'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => setCardTeam(null)}>
                  <Ionicons name="close-circle" size={26} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: colors.surfaceAlt,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <View>
                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>RATING</Text>
                  <Text style={{ fontSize: 18, fontWeight: '900', color: colors.accent }}>
                    {Number(cardTeam.score || 0).toFixed(0)}/100
                  </Text>
                </View>
                <View>
                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>PLAYERS</Text>
                  <Text style={{ fontSize: 18, fontWeight: '900', color: colors.text }}>
                    {(cardTeam.enrichedSquad || []).length}
                  </Text>
                </View>
                <View>
                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>SPENT</Text>
                  <Text style={{ fontSize: 18, fontWeight: '900', color: colors.text }}>
                    ₹{formatCrores(cardTeam.spent || 0)}
                  </Text>
                </View>
                <View>
                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: colors.textMuted }}>LEFT</Text>
                  <Text style={{ fontSize: 18, fontWeight: '900', color: colors.success }}>
                    ₹{formatCrores(cardTeam.budgetRemaining ?? 0)}
                  </Text>
                </View>
              </View>

              <ScrollView contentContainerStyle={{ gap: 6 }}>
                {(cardTeam.enrichedSquad || []).map((p: any, idx: number) => (
                  <View
                    key={`${p.id}-${idx}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingVertical: 5,
                      borderBottomWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <PlayerAvatar name={p.name} uri={p.image} size={32} accentColor={colors.accent} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '800' }} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                          {p.role || 'Player'} • {p.country || 'IND'}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '900' }}>
                      {p.bid != null ? `₹${formatCrores(p.bid)} Cr` : 'Retained'}
                    </Text>
                  </View>
                ))}
              </ScrollView>

              <TouchableOpacity
                onPress={() => handleShareSquadCard(cardTeam)}
                style={{
                  borderRadius: 14,
                  paddingVertical: 13,
                  backgroundColor: colors.accent,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <Ionicons name="share-social" size={18} color={colors.accentText} />
                <Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '900' }}>
                  Share Squad Card
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { padding: 4 },
  title: { fontSize: 18, fontWeight: '900' },
  sub: { fontSize: 11 },
  scroll: { padding: 16, paddingBottom: 32 },
  grid: { gap: 12 },
  gridTablet: { flexDirection: 'row', flexWrap: 'wrap' },
  card: { borderRadius: 20, borderWidth: 1.5, padding: 14, gap: 10 },
  cardTablet: { width: '48.8%' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  teamLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  teamTitle: { fontSize: 14, fontWeight: '900' },
  teamMeta: { fontSize: 11, marginTop: 2 },
  scoreCol: { alignItems: 'center' },
  scoreNum: { fontSize: 20, fontWeight: '900' },
  scoreKicker: { fontSize: 9, fontWeight: '800' },
  rosterBox: { borderTopWidth: 1, paddingTop: 10, gap: 6 },
  rosterRow: { flexDirection: 'row', justifyContent: 'space-between' },
  playerName: { fontSize: 12.5, fontWeight: '700' },
  playerPrice: { fontSize: 12.5, fontWeight: '800' },
  emptyRoster: { fontSize: 12, fontStyle: 'italic' },
});
