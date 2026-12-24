import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  IPL_PLAYERS,
  TEAMS,
  TEAM_THEME,
  TEAM_SLOGANS,
  TOTAL_SALARY_CAP_CR,
  calculateCustomTeamState,
  formatCrores,
} from '../../../shared/index.js';

const PLAYER_BY_ID = new Map<string, any>((IPL_PLAYERS || []).map((pl: any) => [pl.id, pl]));
const PLAYER_BY_NAME = new Map<string, any>(
  (IPL_PLAYERS || []).map((pl: any) => [String(pl.name || '').toLowerCase(), pl])
);
import { PlayerAvatar } from '../components/PlayerAvatar';
import { TeamCrestBadge } from '../components/TeamCrestBadge';
import { fetchTeamDetails } from '../services/directoryApi';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

export function TeamsScreen() {
  const { colors } = useAppTheme();
  const { isTablet } = useResponsive();
  const [inspectTeamId, setInspectTeamId] = useState<string | null>(null);
  const [remoteTeamData, setRemoteTeamData] = useState<any>(null);

  useEffect(() => {
    if (!inspectTeamId) {
      setRemoteTeamData(null);
      return;
    }
    let active = true;
    fetchTeamDetails(inspectTeamId).then((data) => {
      if (active) setRemoteTeamData(data);
    });
    return () => {
      active = false;
    };
  }, [inspectTeamId]);

  const inspectState = inspectTeamId ? calculateCustomTeamState(inspectTeamId) : null;
  const inspectTeam = inspectTeamId ? TEAMS.find((t) => t.id === inspectTeamId) : null;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.kicker, { color: colors.accent }]}>IPL FRANCHISES</Text>
        <Text style={[styles.title, { color: colors.text }]}>Franchises &amp; 2027 Retentions</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Explore all 10 IPL franchises, bot coaches, slogans, and retained core salary caps (₹{TOTAL_SALARY_CAP_CR} Cr total cap).
        </Text>

        <View style={[styles.grid, isTablet && styles.gridTablet]}>
          {TEAMS.map((team) => {
            const theme = TEAM_THEME[team.id] || { fullName: team.name, primary: '#1D4ED8' };
            const mini = calculateCustomTeamState(team.id);
            const sloganEntry = TEAM_SLOGANS[team.id];
            const sloganText =
              typeof sloganEntry === 'string'
                ? sloganEntry
                : sloganEntry?.slogan
                ? `${sloganEntry.slogan}${sloganEntry.hashtag ? ` • ${sloganEntry.hashtag}` : ''}`
                : team.botName;
            return (
              <TouchableOpacity
                key={team.id}
                onPress={() => setInspectTeamId(team.id)}
                style={[
                  styles.card,
                  isTablet && styles.cardTablet,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.cardTop}>
                  <TeamCrestBadge teamId={team.id} size="md" />
                  <View style={styles.flex}>
                    <Text style={[styles.teamName, { color: colors.text }]}>{theme.fullName}</Text>
                    <Text style={[styles.slogan, { color: colors.textMuted }]} numberOfLines={1}>
                      {sloganText}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </View>

                <View style={[styles.statsBar, { borderColor: colors.border }]}>
                  <View>
                    <Text style={[styles.statKicker, { color: colors.textMuted }]}>Retained Core</Text>
                    <Text style={[styles.statVal, { color: colors.text }]}>
                      {mini.retainedSquad.length} players
                    </Text>
                  </View>
                  <View>
                    <Text style={[styles.statKicker, { color: colors.textMuted }]}>Mini Purse Left</Text>
                    <Text style={[styles.statVal, { color: colors.accent }]}>
                      ₹{formatCrores(mini.remainingPurse)} Cr
                    </Text>
                  </View>
                  <View>
                    <Text style={[styles.statKicker, { color: colors.textMuted }]}>AI Coach</Text>
                    <Text style={[styles.statVal, { color: colors.text }]}>{team.botName}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <Modal
        visible={Boolean(inspectTeamId)}
        transparent
        animationType="slide"
        onRequestClose={() => setInspectTeamId(null)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {inspectTeam && inspectState && (
              <>
                <View style={styles.sheetHeader}>
                  <View style={styles.sheetTitleRow}>
                    <TeamCrestBadge teamId={inspectTeam.id} size="md" />
                    <View>
                      <Text style={[styles.sheetTitle, { color: colors.text }]}>
                        {TEAM_THEME[inspectTeam.id]?.fullName || inspectTeam.name}
                      </Text>
                      <Text style={[styles.sheetSub, { color: colors.accent }]}>
                        Purse Available: ₹{formatCrores(inspectState.remainingPurse)} Cr •{' '}
                        {inspectState.retainedSquad.length} Retained
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => setInspectTeamId(null)}>
                    <Ionicons name="close-circle" size={26} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <ScrollView style={styles.sheetList}>
                  {remoteTeamData?.stats && (
                    <View style={[styles.liveStatsRow, { borderColor: colors.border }]}>
                      <View>
                        <Text style={[styles.statKicker, { color: colors.textMuted }]}>Auctions</Text>
                        <Text style={[styles.statVal, { color: colors.text }]}>
                          {remoteTeamData.stats.appearances ?? 0}
                        </Text>
                      </View>
                      <View>
                        <Text style={[styles.statKicker, { color: colors.textMuted }]}>Players Signed</Text>
                        <Text style={[styles.statVal, { color: colors.text }]}>
                          {remoteTeamData.stats.totalPlayersSigned ?? 0}
                        </Text>
                      </View>
                      <View>
                        <Text style={[styles.statKicker, { color: colors.textMuted }]}>Live Spend</Text>
                        <Text style={[styles.statVal, { color: colors.accent }]}>
                          ₹{Number(remoteTeamData.stats.totalSpentCr || 0).toFixed(1)} Cr
                        </Text>
                      </View>
                    </View>
                  )}
                  {inspectState.retainedSquad.map((p: any, idx: number) => {
                    const meta =
                      PLAYER_BY_ID.get(p.id) ||
                      PLAYER_BY_NAME.get(String(p.name || '').toLowerCase());
                    const country =
                      p.country ||
                      meta?.country ||
                      (meta?.type === 'Overseas' || p.type === 'Overseas' ? 'OS' : 'IND');
                    return (
                    <View
                      key={p.id || idx}
                      style={[styles.retRow, { borderColor: colors.border }]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                        <PlayerAvatar
                          name={p.name}
                          uri={p.image || meta?.image}
                          size={40}
                          accentColor={TEAM_THEME[inspectTeam.id]?.primary || colors.accent}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.retName, { color: colors.text }]} numberOfLines={1}>{p.name}</Text>
                          <Text style={[styles.retMeta, { color: colors.textMuted }]}>
                            {p.role || meta?.role || p.type || 'Player'} • {country}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.retPrice, { color: colors.accent }]}>
                        ₹{formatCrores(p.bid || p.price || 0)} Cr
                      </Text>
                    </View>
                    );
                  })}
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 30 },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 24, fontWeight: '900' },
  subtitle: { fontSize: 12, lineHeight: 18, marginBottom: 4 },
  grid: { gap: 12 },
  gridTablet: { flexDirection: 'row', flexWrap: 'wrap' },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  cardTablet: { width: '48.8%' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  teamName: { fontSize: 15, fontWeight: '900' },
  slogan: { fontSize: 11, marginTop: 2 },
  statsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
  },
  statKicker: { fontSize: 10, fontWeight: '700' },
  statVal: { fontSize: 12, fontWeight: '800', marginTop: 2 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '78%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  sheetTitle: { fontSize: 17, fontWeight: '900' },
  sheetSub: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  sheetList: { marginTop: 4 },
  liveStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginBottom: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  retRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  retName: { fontSize: 14, fontWeight: '800' },
  retMeta: { fontSize: 11, marginTop: 2 },
  retPrice: { fontSize: 13, fontWeight: '900' },
});
