import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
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
  TEAM_THEME,
  buildRetentionLookup,
  formatCrores,
  isOverseasPlayer,
  type PlayerRecord,
} from '../../../shared/index.js';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { fetchPlayerDetails } from '../services/directoryApi';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

const ROLES = ['All', 'Batsman', 'Bowler', 'All-Rounder', 'Wicket-Keeper'];

export function PlayersScreen() {
  const { colors } = useAppTheme();
  const { numColumns } = useResponsive();
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [originFilter, setOriginFilter] = useState<'all' | 'ind' | 'os'>('all');
  const [poolFilter, setPoolFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'price_desc' | 'rating_desc' | 'name_asc'>('price_desc');
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerRecord | null>(null);
  const [remotePlayerStats, setRemotePlayerStats] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    if (!selectedPlayer?.id) {
      setRemotePlayerStats(null);
      return;
    }
    let active = true;
    fetchPlayerDetails(selectedPlayer.id).then((data) => {
      if (!active || !data) return;
      const merged: Record<string, any> = {
        ...(selectedPlayer.stats || {}),
        ...(data.raw_stats && typeof data.raw_stats === 'object' ? data.raw_stats : {}),
      };
      if (data.matches !== null && data.matches !== undefined) merged.matches = data.matches;
      if (data.runs !== null && data.runs !== undefined) merged.runs = data.runs;
      if (data.wickets !== null && data.wickets !== undefined) merged.wickets = data.wickets;
      if (data.strike_rate !== null && data.strike_rate !== undefined) merged.sr = data.strike_rate;
      if (data.economy !== null && data.economy !== undefined) merged.econ = data.economy;
      if (data.highest_score !== null && data.highest_score !== undefined) merged.hs = data.highest_score;
      setRemotePlayerStats(merged);
    });
    return () => {
      active = false;
    };
  }, [selectedPlayer]);

  const retentionLookup = useMemo(() => buildRetentionLookup(), []);

  const pools = useMemo(() => {
    const set = new Set<string>();
    IPL_PLAYERS.forEach((p) => {
      const label = p?.pool || p?.set;
      if (label) set.add(String(label));
    });
    return ['all', ...Array.from(set).sort()];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return IPL_PLAYERS.filter((p) => {
      if (q) {
        const hay = `${p.name} ${p.country || ''} ${p.role || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (roleFilter !== 'All') {
        const role = String(p.role || '').toLowerCase();
        if (roleFilter === 'Batsman') {
          if (!role.includes('batsman') && !role.includes('batter')) return false;
        } else if (!role.includes(roleFilter.toLowerCase())) {
          return false;
        }
      }
      if (originFilter === 'ind' && isOverseasPlayer(p)) return false;
      if (originFilter === 'os' && !isOverseasPlayer(p)) return false;
      if (poolFilter !== 'all' && String(p.pool || p.set || '') !== poolFilter) return false;
      return true;
    }).sort((a, b) => {
      if (sortBy === 'rating_desc') {
        return (
          Number((b as any).rating || b.overall || b.points || 0) -
          Number((a as any).rating || a.overall || a.points || 0)
        );
      }
      if (sortBy === 'name_asc') {
        return String(a.name || '').localeCompare(String(b.name || ''));
      }
      return (b.basePrice || 0) - (a.basePrice || 0);
    });
  }, [query, roleFilter, originFilter, poolFilter, sortBy]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <View style={styles.header}>
        <Text style={[styles.kicker, { color: colors.accent }]}>SHARED CATALOG</Text>
        <Text style={[styles.title, { color: colors.text }]}>Players Pool</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          {filtered.length} players • Synchronized catalog across Web, Android &amp; iOS
        </Text>

        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search player, role, or country..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.filterRow}>
          {ROLES.map((r) => {
            const active = roleFilter === r;
            return (
              <TouchableOpacity
                key={r}
                onPress={() => setRoleFilter(r)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.accent : colors.card,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? colors.accentText : colors.textMuted },
                  ]}
                >
                  {r}
                </Text>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            onPress={() =>
              setOriginFilter((prev) =>
                prev === 'all' ? 'ind' : prev === 'ind' ? 'os' : 'all'
              )
            }
            style={[
              styles.chip,
              {
                backgroundColor: originFilter !== 'all' ? colors.primary : colors.card,
                borderColor: originFilter !== 'all' ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                { color: originFilter !== 'all' ? '#FFF' : colors.textMuted },
              ]}
            >
              {originFilter === 'all' ? 'Origin: All' : originFilter === 'ind' ? 'Indian' : 'Overseas'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() =>
              setSortBy((prev) =>
                prev === 'price_desc'
                  ? 'rating_desc'
                  : prev === 'rating_desc'
                  ? 'name_asc'
                  : 'price_desc'
              )
            }
            style={[
              styles.chip,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: colors.accent }]}>
              Sort: {sortBy === 'price_desc' ? 'Price' : sortBy === 'rating_desc' ? 'Rating' : 'A-Z'}
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6, paddingTop: 2 }}
        >
          {pools.map((pool) => {
            const active = poolFilter === pool;
            return (
              <TouchableOpacity
                key={pool}
                onPress={() => setPoolFilter(pool)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? '#FFF' : colors.textMuted },
                  ]}
                >
                  {pool === 'all' ? 'All Sets' : pool}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        key={`cols-${numColumns}`}
        data={filtered}
        numColumns={numColumns}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={numColumns > 1 ? { gap: 10 } : undefined}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews
        renderItem={({ item }) => {
          const retained = retentionLookup.get(item.id);
          const theme = retained ? TEAM_THEME[retained.teamId] : null;
          return (
            <TouchableOpacity
              onPress={() => setSelectedPlayer(item)}
              style={[
                styles.playerCard,
                {
                  flex: numColumns > 1 ? 1 : undefined,
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                },
              ]}
            >
              <PlayerAvatar name={item.name} uri={item.image} size={50} accentColor={colors.accent} />
              <View style={styles.infoCol}>
                <View style={styles.nameRow}>
                  <Text style={[styles.playerName, { color: colors.text }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {isOverseasPlayer(item) && (
                    <View style={styles.osTag}>
                      <Text style={styles.osTagText}>OS</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.playerSub, { color: colors.textMuted }]} numberOfLines={1}>
                  {item.role || 'Cricketer'} • {item.country || 'IND'}
                </Text>
                <View style={styles.metaRow}>
                  <Text style={[styles.priceText, { color: colors.accent }]}>
                    Base ₹{formatCrores(item.basePrice || 0)} Cr
                  </Text>
                  {retained && theme && (
                    <View style={[styles.retBadge, { backgroundColor: theme.primary }]}>
                      <Text style={[styles.retText, { color: theme.text }]}>
                        {retained.teamId} ₹{formatCrores(retained.price)}Cr
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <Modal
        visible={Boolean(selectedPlayer)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPlayer(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {selectedPlayer && (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.modalIdentity}>
                    <PlayerAvatar
                      name={selectedPlayer.name}
                      uri={selectedPlayer.image}
                      size={66}
                      accentColor={colors.accent}
                    />
                    <View style={styles.flex}>
                      <Text style={[styles.modalRole, { color: colors.accent }]}>
                        {(selectedPlayer.role || 'Player').toUpperCase()} • {selectedPlayer.country || 'IND'}
                      </Text>
                      <Text style={[styles.modalName, { color: colors.text }]}>
                        {selectedPlayer.name}
                      </Text>
                      <Text style={[styles.modalSet, { color: colors.textMuted }]}>
                        {selectedPlayer.pool || selectedPlayer.set || 'Auction Pool'}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedPlayer(null)}>
                    <Ionicons name="close-circle" size={28} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <View style={styles.statGrid}>
                  <View style={[styles.statTile, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={[styles.statLabel, { color: colors.textMuted }]}>Base Price</Text>
                    <Text style={[styles.statValue, { color: colors.accent }]}>
                      ₹{formatCrores(selectedPlayer.basePrice || 0)} Cr
                    </Text>
                  </View>
                  <View style={[styles.statTile, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={[styles.statLabel, { color: colors.textMuted }]}>Rating</Text>
                    <Text style={[styles.statValue, { color: colors.text }]}>
                      {String(selectedPlayer.overall || selectedPlayer.points || '—')}
                    </Text>
                  </View>
                  <View style={[styles.statTile, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={[styles.statLabel, { color: colors.textMuted }]}>Category</Text>
                    <Text style={[styles.statValue, { color: colors.text }]}>
                      {isOverseasPlayer(selectedPlayer) ? 'Overseas' : 'Domestic'}
                    </Text>
                  </View>
                </View>

                {(remotePlayerStats || selectedPlayer.stats) && (
                  <View style={[styles.careerBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    {Object.entries(remotePlayerStats || selectedPlayer.stats || {})
                      .slice(0, 6)
                      .map(([k, v]) => (
                        <View key={k} style={styles.careerItem}>
                          <Text style={[styles.careerKey, { color: colors.textMuted }]}>
                            {k.toUpperCase()}
                          </Text>
                          <Text style={[styles.careerVal, { color: colors.text }]}>
                            {String(v ?? '—')}
                          </Text>
                        </View>
                      ))}
                  </View>
                )}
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
  header: { padding: 16, paddingBottom: 8, gap: 10 },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 24, fontWeight: '900' },
  subtitle: { fontSize: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 14, fontWeight: '600' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  chipText: { fontSize: 11, fontWeight: '800' },
  listContent: { padding: 16, paddingTop: 6, gap: 10 },
  playerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  infoCol: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  playerName: { fontSize: 14, fontWeight: '800', flexShrink: 1 },
  osTag: {
    backgroundColor: 'rgba(168,85,247,0.2)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
  },
  osTagText: { color: '#C084FC', fontSize: 9, fontWeight: '900' },
  playerSub: { fontSize: 11 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  priceText: { fontSize: 12, fontWeight: '900' },
  retBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  retText: { fontSize: 9, fontWeight: '900' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  modalIdentity: { flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 },
  modalRole: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  modalName: { fontSize: 22, fontWeight: '900', marginTop: 2 },
  modalSet: { fontSize: 12, marginTop: 2 },
  statGrid: { flexDirection: 'row', gap: 10 },
  statTile: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  statLabel: { fontSize: 10, fontWeight: '700' },
  statValue: { fontSize: 14, fontWeight: '900' },
  careerBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 12,
  },
  careerItem: { width: '28%', gap: 2 },
  careerKey: { fontSize: 10, fontWeight: '800' },
  careerVal: { fontSize: 14, fontWeight: '900' },
});
