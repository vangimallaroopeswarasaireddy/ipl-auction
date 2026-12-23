import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  AI_BOT_ROSTER,
  AUCTION_MODES,
  TOTAL_SALARY_CAP_CR,
} from '../../../shared/index.js';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

const HOW_TO_STEPS = [
  {
    step: '1',
    title: 'Choose Mode & Franchise',
    desc: 'Pick Mega, Mini (IPL 2027), Legends, Classic XI, or Mini Sprint and select your franchise on the Auction tab.',
  },
  {
    step: '2',
    title: 'Launch Solo or Multiplayer',
    desc: 'Start instantly against 9 named AI bots offline, create a cloud AI room, or share a room code for live multiplayer.',
  },
  {
    step: '3',
    title: 'Raise Your Paddle & Build',
    desc: 'Bid before the timer hits zero, manage your purse and overseas limit (max 8 in squad), and pass on players you do not want.',
  },
  {
    step: '4',
    title: 'Inspect Summary & AI Rating',
    desc: 'Review top buys, department balance, unsold players, and AI Scout squad ratings after the final hammer falls.',
  },
];

const STRATEGY_PLAYBOOKS = [
  {
    tag: 'Aggressive Spine',
    title: 'The Top-Heavy Marquee Strategy',
    teams: 'MI & RCB Archetype',
    desc: 'Commit 40–50% of the ₹120 Cr purse on 3–4 elite match winners. Fill remaining slots with smart uncapped scouting picks at base prices.',
    stat: '₹45–60 Cr on Top 4',
  },
  {
    tag: 'Balanced Spread',
    title: 'The Moneyball Depth Playbook',
    teams: 'KKR & RR Archetype',
    desc: 'Avoid price wars on ₹20+ Cr stars. Acquire 6–8 high-utility players in the ₹6–10 Cr bracket for deep batting and bowling partnerships.',
    stat: '₹8–10 Cr Avg Cost',
  },
  {
    tag: 'Spine & Spin Control',
    title: 'The Tactical Anchor Approach',
    teams: 'CSK & GT Archetype',
    desc: 'Prioritize experienced leaders, mystery spinners, and death-overs bowlers. Save purse to grab marquee bargains in accelerated rounds.',
    stat: 'Sub-₹5 Cr Clutch Value',
  },
];

const FAQS = [
  {
    q: 'What is the purse budget across different IPL Auction modes?',
    a: `₹${TOTAL_SALARY_CAP_CR}.00 Cr total cap for Mini Auction (IPL 2027) with retained cores, ₹120.00 Cr for Mega Auction, ₹100.00 Cr for All-Time Legends, ₹90.00 Cr for Classic XI, and ₹60.00 Cr for Mini Sprint.`,
  },
  {
    q: 'What are the squad size and overseas player limits?',
    a: 'Each squad can hold up to 25 players (minimum 18 recommended) with a maximum of 8 overseas players in the full squad and up to 4 overseas players in a playing XI.',
  },
  {
    q: 'What are the official paddle bid increments?',
    a: 'Under ₹5.00 Cr, every bid raises the price by ₹20 Lakhs (+₹0.20 Cr). At ₹5.00 Cr and above, each paddle raise increases the bid by ₹25 Lakhs (+₹0.25 Cr).',
  },
  {
    q: 'How does the AI Bot Bidding Engine decide bids?',
    a: 'Bots evaluate T20 impact rating, auction set tier, existing squad needs, and remaining purse while reserving funds for unfilled slots. Named bots each have distinct personalities.',
  },
  {
    q: 'Do I need to create an account or sign in?',
    a: 'No! You can jump straight into Offline Solo, AI Auctions, and Multiplayer rooms immediately with your Manager profile. Edit your display name anytime in Profile.',
  },
  {
    q: 'What happens if I lose connection during a live room?',
    a: 'Your room state is synced in real time on the server. When you reconnect, the app catches up with the exact live lot, current bid, purse, and squad state.',
  },
];

export function GameGuideScreen({ navigation }: { navigation?: any }) {
  const { colors } = useAppTheme();
  const { isTablet } = useResponsive();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={[styles.scroll, isTablet && styles.scrollTablet]}>
        <View style={[styles.container, isTablet && { maxWidth: 860 }]}>
          <View style={styles.header}>
            <Text style={[styles.kicker, { color: colors.accent }]}>RULEBOOK &amp; PLAYBOOK</Text>
            <Text style={[styles.title, { color: colors.text }]}>Game Guide</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Auction modes, purse mathematics, official bid increments, AI bot personalities, and franchise strategies.
            </Text>
          </View>

          {/* 1. Game Modes */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="trophy" size={18} color={colors.accent} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>1. Auction Modes</Text>
            </View>
            <View style={styles.list}>
              {AUCTION_MODES.map((mode: any) => (
                <View
                  key={mode.id}
                  style={[styles.modeRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <View style={styles.flex}>
                    <Text style={[styles.modeName, { color: colors.text }]}>
                      {mode.name || mode.shortName}
                    </Text>
                    <Text style={[styles.modeDesc, { color: colors.textMuted }]}>
                      {mode.description || `Squad ${mode.squadLimit || 25} • Max OS ${mode.overseasLimit || 8}`}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: colors.badgeBg, borderColor: colors.border }]}>
                    <Text style={[styles.badgeText, { color: colors.accent }]}>
                      ₹{mode.budgetCr} Cr
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          {/* 2. How to Play */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="play-circle" size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>2. How to Play</Text>
            </View>
            <View style={styles.list}>
              {HOW_TO_STEPS.map((item) => (
                <View key={item.step} style={styles.stepRow}>
                  <View style={[styles.stepCircle, { backgroundColor: colors.primary }]}>
                    <Text style={styles.stepNum}>{item.step}</Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={[styles.stepTitle, { color: colors.text }]}>{item.title}</Text>
                    <Text style={[styles.stepDesc, { color: colors.textMuted }]}>{item.desc}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          {/* 3. Purse Rules & Bid Increments */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="trending-up" size={18} color={colors.accent} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>3. Purse Rules &amp; Bid Tiers</Text>
            </View>
            <View style={styles.rulesGrid}>
              <View style={[styles.ruleTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <Text style={[styles.ruleKicker, { color: colors.textMuted }]}>UNDER ₹5.00 CR</Text>
                <Text style={[styles.ruleVal, { color: colors.accent }]}>+₹0.20 Cr</Text>
                <Text style={[styles.ruleSub, { color: colors.textMuted }]}>₹20 Lakhs per raise</Text>
              </View>
              <View style={[styles.ruleTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <Text style={[styles.ruleKicker, { color: colors.textMuted }]}>₹5.00 CR &amp; ABOVE</Text>
                <Text style={[styles.ruleVal, { color: colors.accent }]}>+₹0.25 Cr</Text>
                <Text style={[styles.ruleSub, { color: colors.textMuted }]}>₹25 Lakhs per raise</Text>
              </View>
              <View style={[styles.ruleTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <Text style={[styles.ruleKicker, { color: colors.textMuted }]}>SQUAD LIMIT</Text>
                <Text style={[styles.ruleVal, { color: colors.text }]}>18 – 25</Text>
                <Text style={[styles.ruleSub, { color: colors.textMuted }]}>Franchise roster size</Text>
              </View>
              <View style={[styles.ruleTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <Text style={[styles.ruleKicker, { color: colors.textMuted }]}>OVERSEAS CAP</Text>
                <Text style={[styles.ruleVal, { color: colors.text }]}>Max 8</Text>
                <Text style={[styles.ruleSub, { color: colors.textMuted }]}>4 max in Playing XI</Text>
              </View>
            </View>
          </View>

          {/* 4. Strategy Playbooks */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="compass" size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>4. Franchise Playbooks</Text>
            </View>
            <View style={styles.list}>
              {STRATEGY_PLAYBOOKS.map((pb) => (
                <View
                  key={pb.title}
                  style={[styles.playbookBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={[styles.pbTag, { color: colors.accent }]}>{pb.tag.toUpperCase()}</Text>
                    <Text style={[styles.pbStat, { color: colors.primary }]}>{pb.stat}</Text>
                  </View>
                  <Text style={[styles.pbTitle, { color: colors.text }]}>{pb.title}</Text>
                  <Text style={[styles.pbTeams, { color: colors.textMuted }]}>{pb.teams}</Text>
                  <Text style={[styles.pbDesc, { color: colors.textMuted }]}>{pb.desc}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* 5. AI Bot Roster */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="hardware-chip" size={18} color={colors.accent} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                5. Named AI Bot Managers ({AI_BOT_ROSTER.length})
              </Text>
            </View>
            <View style={styles.botGrid}>
              {AI_BOT_ROSTER.map((bot: any) => (
                <View
                  key={bot.id || bot.name}
                  style={[styles.botChip, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <Text style={[styles.botName, { color: colors.text }]}>{bot.name}</Text>
                  <Text style={[styles.botRole, { color: colors.accent }]} numberOfLines={1}>
                    {bot.personalityLabel || bot.label || bot.personalityKey || 'Balanced'}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* 6. Interactive FAQs */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="help-circle" size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>6. Frequently Asked Questions</Text>
            </View>
            <View style={styles.list}>
              {FAQS.map((faq, idx) => {
                const open = openFaq === idx;
                return (
                  <TouchableOpacity
                    key={faq.q}
                    onPress={() => setOpenFaq(open ? null : idx)}
                    style={[styles.faqItem, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.faqQ, { color: colors.text }]}>{faq.q}</Text>
                      <Ionicons
                        name={open ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color={colors.textMuted}
                      />
                    </View>
                    {open && (
                      <Text style={[styles.faqA, { color: colors.textMuted }]}>{faq.a}</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {navigation && (
            <TouchableOpacity
              onPress={() => navigation.navigate('AboutSupport')}
              style={[styles.supportBanner, { backgroundColor: colors.card, borderColor: colors.accent }]}
            >
              <View style={styles.flex}>
                <Text style={[styles.supportTitle, { color: colors.text }]}>
                  About &amp; Support Center
                </Text>
                <Text style={[styles.supportSub, { color: colors.textMuted }]}>
                  Report bugs, send feedback, or view credits &amp; policies
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.accent} />
            </TouchableOpacity>
          )}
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
  header: { gap: 4, marginBottom: 2 },
  kicker: { fontSize: 11, fontWeight: '900', letterSpacing: 1.4 },
  title: { fontSize: 26, fontWeight: '900' },
  subtitle: { fontSize: 12.5, lineHeight: 18 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '900' },
  list: { gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  modeName: { fontSize: 13.5, fontWeight: '800' },
  modeDesc: { fontSize: 11, marginTop: 2 },
  badge: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  badgeText: { fontSize: 11.5, fontWeight: '900' },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  stepNum: { color: '#FFF', fontSize: 12, fontWeight: '900' },
  stepTitle: { fontSize: 13.5, fontWeight: '800' },
  stepDesc: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  rulesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  ruleTile: {
    width: '48.2%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 3,
  },
  ruleKicker: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.8 },
  ruleVal: { fontSize: 18, fontWeight: '900' },
  ruleSub: { fontSize: 10.5 },
  playbookBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  pbTag: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  pbStat: { fontSize: 10.5, fontWeight: '800' },
  pbTitle: { fontSize: 14, fontWeight: '800' },
  pbTeams: { fontSize: 11, fontWeight: '700' },
  pbDesc: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  botGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  botChip: {
    width: '31.5%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 2,
  },
  botName: { fontSize: 12.5, fontWeight: '900' },
  botRole: { fontSize: 10, fontWeight: '700' },
  faqItem: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  faqQ: { flex: 1, fontSize: 13, fontWeight: '800', lineHeight: 18 },
  faqA: { fontSize: 12, lineHeight: 18 },
  supportBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  supportTitle: { fontSize: 14, fontWeight: '900' },
  supportSub: { fontSize: 11.5, marginTop: 2 },
});
