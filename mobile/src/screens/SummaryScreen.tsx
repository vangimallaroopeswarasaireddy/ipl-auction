import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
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
import { TeamCrestBadge } from '../components/TeamCrestBadge';
import { useAuction } from '../contexts/AuctionContext';
import { fetchTeamsForAuction } from '../services/directoryApi';
import { loadLocalSoloRoomAsync } from '../services/localStorageEngine';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

export function SummaryScreen({ route, navigation }: { route: any; navigation: any }) {
  const { roomId, server } = route.params || {};
  const { colors } = useAppTheme();
  const { isTablet } = useResponsive();
  const { room, roomTeams, subscribeToRoom, unsubscribeRoom } = useAuction();

  const [fallbackTeams, setFallbackTeams] = useState<any[]>([]);
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const [loadingFallback, setLoadingFallback] = useState(false);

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
      </View>

      {loadingFallback && rankedTeams.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={[styles.grid, isTablet && styles.gridTablet]}>
            {rankedTeams.map((team, rankIdx) => {
              const idKey = team.userId || team.teamId || String(rankIdx);
              const open = expandedTeamId === idKey || rankIdx === 0;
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
                          #{rankIdx + 1} • {team.teamId} ({team.teamName || 'Manager'})
                        </Text>
                        <Text style={[styles.teamMeta, { color: colors.textMuted }]}>
                          {team.enrichedSquad.length} players • {countOverseas(team.enrichedSquad)} OS • Spent ₹
                          {formatCrores(team.spent || 0)} Cr
                        </Text>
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
                          <View key={p.id || idx} style={styles.rosterRow}>
                            <Text style={[styles.playerName, { color: colors.text }]}>
                              {idx + 1}. {p.name}
                            </Text>
                            <Text style={[styles.playerPrice, { color: colors.accent }]}>
                              {p.bid != null ? `₹${formatCrores(p.bid)} Cr` : 'Retained'}
                            </Text>
                          </View>
                        ))
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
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
