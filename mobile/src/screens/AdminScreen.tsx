import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { apiFetch } from '../services/backendClient';
import { useAppTheme } from '../theme/ThemeProvider';

type AdminTab = 'overview' | 'players' | 'teams' | 'auctions' | 'ai' | 'audit';

export function AdminScreen({ navigation }: any) {
  const { colors } = useAppTheme();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [kpis, setKpis] = useState<any>(null);
  const [players, setPlayers] = useState<any[]>([]);
  const [playerQuery, setPlayerQuery] = useState('');
  const [playerModalOpen, setPlayerModalOpen] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [pName, setPName] = useState('');
  const [pCountry, setPCountry] = useState('IND');
  const [pRole, setPRole] = useState<'Batsman' | 'Bowler' | 'All-Rounder' | 'Wicket-Keeper'>('Batsman');
  const [pPrice, setPPrice] = useState('0.5');
  const [pBusy, setPBusy] = useState(false);
  const [teams, setTeams] = useState<any[]>([]);
  const [auctions, setAuctions] = useState<any[]>([]);
  const [bots, setBots] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);

  const loadTab = useCallback(async (active: AdminTab) => {
    setLoading(true);
    setError(null);
    try {
      if (active === 'overview') {
        const res = await apiFetch('/api/admin/dashboard');
        setKpis(res.kpis || null);
      } else if (active === 'players') {
        const res = await apiFetch(`/api/admin/players?limit=25&q=${encodeURIComponent(playerQuery)}`);
        setPlayers(res.data || []);
      } else if (active === 'teams') {
        const res = await apiFetch('/api/admin/teams');
        setTeams(res.data || []);
      } else if (active === 'auctions') {
        const res = await apiFetch('/api/admin/auctions');
        setAuctions(res.auctions || []);
      } else if (active === 'ai') {
        const res = await apiFetch('/api/admin/ai-bots');
        setBots(res.data || []);
      } else if (active === 'audit') {
        const res = await apiFetch('/api/admin/audit-logs/search?limit=30');
        setAudits(res.data || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [playerQuery]);

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const handleToggleArchive = async (p: any) => {
    try {
      const action = p.is_archived ? 'restore' : 'archive';
      await apiFetch(`/api/admin/players/${encodeURIComponent(p.id)}/${action}`, { method: 'POST' });
      Alert.alert('Updated', `${p.name} ${action}d successfully.`);
      await loadTab('players');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Action failed.');
    }
  };

  const openAddPlayer = () => {
    setEditingPlayerId(null);
    setPName('');
    setPCountry('IND');
    setPRole('Batsman');
    setPPrice('0.5');
    setPlayerModalOpen(true);
  };

  const openEditPlayer = (p: any) => {
    setEditingPlayerId(p.id);
    setPName(String(p.name || ''));
    setPCountry(String(p.country || 'IND'));
    setPRole(p.role || 'Batsman');
    setPPrice(String(p.base_price_cr ?? 0.5));
    setPlayerModalOpen(true);
  };

  const handleSavePlayer = async () => {
    const cleanName = pName.trim();
    const numPrice = Number(pPrice);
    if (cleanName.length < 2 || !Number.isFinite(numPrice) || numPrice < 0.1 || numPrice > 25) {
      Alert.alert('Invalid input', 'Enter a player name (2+ chars) and base price between 0.1 and 25 Cr.');
      return;
    }
    setPBusy(true);
    try {
      const body = { name: cleanName, country: pCountry.trim().toUpperCase() || 'IND', role: pRole, basePriceCr: numPrice };
      if (editingPlayerId) {
        await apiFetch(`/api/admin/players/${encodeURIComponent(editingPlayerId)}`, { method: 'PATCH', body: JSON.stringify(body) });
      } else {
        await apiFetch('/api/admin/players', { method: 'POST', body: JSON.stringify(body) });
      }
      setPlayerModalOpen(false);
      await loadTab('players');
    } catch (err: any) {
      Alert.alert('Save failed', err?.message || 'Could not save player.');
    } finally {
      setPBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back from admin console"
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <Text style={[styles.kicker, { color: colors.accent }]}>IPL AUCTION</Text>
          <Text style={[styles.title, { color: colors.text }]}>Admin Console</Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Refresh admin data"
          onPress={() => loadTab(tab)}
          style={styles.backBtn}
        >
          <Ionicons name="refresh" size={20} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
        {(['overview', 'players', 'teams', 'auctions', 'ai', 'audit'] as AdminTab[]).map((t) => (
          <TouchableOpacity
            key={t}
            accessibilityRole="button"
            accessibilityLabel={`Admin tab ${t}`}
            onPress={() => setTab(t)}
            style={[
              styles.tabChip,
              {
                backgroundColor: tab === t ? colors.accent : colors.surfaceAlt,
                borderColor: tab === t ? colors.accent : colors.border,
              },
            ]}
          >
            <Text style={{ color: tab === t ? colors.accentText : colors.text, fontWeight: '800', fontSize: 12 }}>
              {t.toUpperCase()}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.content}>
        {error && (
          <View style={[styles.card, { borderColor: colors.warning, backgroundColor: colors.card, gap: 6 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="shield-outline" size={18} color={colors.warning} />
              <Text style={{ color: colors.warning, fontWeight: '800', fontSize: 15 }}>Restricted Access</Text>
            </View>
            <Text style={{ color: colors.textMuted, fontWeight: '600', fontSize: 13, lineHeight: 19 }}>{error}</Text>
          </View>
        )}

        {tab === 'players' && (
          <View style={styles.rowBetween}>
            <TextInput
              value={playerQuery}
              onChangeText={setPlayerQuery}
              placeholder="Search player name or ID..."
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Search players in admin"
              style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
            />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Add player"
              onPress={openAddPlayer}
              style={[styles.actionBtn, { backgroundColor: colors.accent, borderColor: colors.accent }]}
            >
              <Text style={{ color: colors.accentText, fontSize: 12, fontWeight: '800' }}>+ Add</Text>
            </TouchableOpacity>
          </View>
        )}

        {loading ? (
          <ActivityIndicator size="large" color={colors.accent} style={{ marginTop: 32 }} />
        ) : (
          <>
            {tab === 'overview' && kpis && (
              <View style={styles.grid}>
                {([
                  ['Users', kpis.totalRegisteredUsers, colors.text],
                  ['Active (24h)', kpis.activeUsers24h, colors.success],
                  ['Players', kpis.totalPlayers, colors.accent],
                  ['Teams', kpis.totalTeams, colors.violet],
                  ['Live Rooms', kpis.liveAuctionRooms, colors.success],
                  ['Completed', kpis.completedAuctions, colors.violet],
                  ['Sold Events', kpis.soldPlayers, colors.warning],
                  ['WS Clients', kpis.connectedWsClients, colors.accent],
                ] as const).map(([label, val, valColor]) => (
                  <View key={String(label)} style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>{String(label).toUpperCase()}</Text>
                    <Text style={[styles.kpiVal, { color: valColor }]}>{String(val ?? 0)}</Text>
                  </View>
                ))}
              </View>
            )}

            {tab === 'players' && (
              <View style={{ gap: 10 }}>
                {players.length === 0 ? (
                  <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>No matching players found.</Text>
                  </View>
                ) : players.map((p) => (
                  <View key={p.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.itemTitle, { color: colors.text }]}>{p.name}</Text>
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                          {p.role} • {p.country} • ₹{Number(p.base_price_cr).toFixed(2)} Cr
                        </Text>
                      </View>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${p.name}`}
                        onPress={() => openEditPlayer(p)}
                        style={[styles.actionBtn, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}
                      >
                        <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={p.is_archived ? `Restore ${p.name}` : `Archive ${p.name}`}
                        onPress={() => handleToggleArchive(p)}
                        style={[styles.actionBtn, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}
                      >
                        <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>
                          {p.is_archived ? 'Restore' : 'Archive'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {tab === 'teams' && teams.map((t) => (
              <View key={t.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.itemTitle, { color: colors.text }]}>{t.full_name} ({t.id})</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Auctions: {t.stats?.appearances || 0} • Signed: {t.stats?.totalPlayersSigned || 0} • Virtual Spent: ₹{Number(t.stats?.totalSpentCr || 0).toFixed(1)} Cr
                </Text>
              </View>
            ))}

            {tab === 'auctions' && auctions.slice(0, 30).map((a) => (
              <View key={a.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.itemTitle, { color: colors.text }]}>{a.id} — {a.host_name}</Text>
                  <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 11 }}>{String(a.status).toUpperCase()}</Text>
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {String(a.auction_type).toUpperCase()} • {a.is_public ? 'Public' : 'Private'}
                </Text>
              </View>
            ))}

            {tab === 'ai' && bots.map((b) => (
              <View key={b.name} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.itemTitle, { color: colors.text }]}>{b.name}</Text>
                  <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>{String(b.difficulty || 'medium').toUpperCase()}</Text>
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {b.personalityLabel} • Bids: {b.stats?.bidsPlaced || 0} • Won: {b.stats?.playersWon || 0}
                </Text>
              </View>
            ))}

            {tab === 'audit' && audits.map((l) => (
              <View key={l.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.itemTitle, { color: colors.text }]}>{l.action}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {l.target_type}: {l.target_id || '—'} • {new Date(l.created_at).toLocaleString()}
                </Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <Modal visible={playerModalOpen} transparent animationType="slide" onRequestClose={() => setPlayerModalOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 18 }}>
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, gap: 12 }]}>
            <Text style={[styles.title, { color: colors.text }]}>{editingPlayerId ? 'Edit Player' : 'Add Player'}</Text>
            <TextInput value={pName} onChangeText={setPName} placeholder="Player Name" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]} />
            <TextInput value={pCountry} onChangeText={setPCountry} placeholder="Country (e.g. IND, AUS)" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]} />
            <TextInput value={pPrice} onChangeText={setPPrice} keyboardType="decimal-pad" placeholder="Base Price (Cr)" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(['Batsman', 'Bowler', 'All-Rounder', 'Wicket-Keeper'] as const).map((r) => (
                <TouchableOpacity
                  key={r}
                  onPress={() => setPRole(r)}
                  style={[styles.tabChip, { backgroundColor: pRole === r ? colors.accent : colors.surfaceAlt, borderColor: pRole === r ? colors.accent : colors.border }]}
                >
                  <Text style={{ color: pRole === r ? colors.accentText : colors.text, fontSize: 11, fontWeight: '700' }}>{r}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <TouchableOpacity onPress={() => setPlayerModalOpen(false)} style={[styles.actionBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={pBusy} onPress={handleSavePlayer} style={[styles.actionBtn, { backgroundColor: colors.accent, borderColor: colors.accent }]}>
                <Text style={{ color: colors.accentText, fontWeight: '800' }}>{pBusy ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 17, fontWeight: '900', letterSpacing: 0.4 },
  tabRow: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  tabChip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, minHeight: 36, justifyContent: 'center' },
  content: { padding: 14, gap: 10, paddingBottom: 32 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { flexGrow: 1, flexBasis: '46%', padding: 14, borderRadius: 14, borderWidth: 1 },
  kpiVal: { fontSize: 24, fontWeight: '900', marginTop: 4, fontVariant: ['tabular-nums'] },
  kpiLbl: { fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  card: { padding: 14, borderRadius: 14, borderWidth: 1, gap: 4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  itemTitle: { fontSize: 14, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  actionBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minHeight: 36, justifyContent: 'center' },
});
