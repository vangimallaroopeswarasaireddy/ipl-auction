import React, { useState } from 'react';
import {
  Linking,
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
  ATTRIBUTION,
  DEVELOPER,
  DEVELOPER_NOTE,
  WHAT_POWERS_PLATFORM,
} from '../../../shared/index.js';
import { submitUserFeedback } from '../services/directoryApi';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';

const CATEGORIES = [
  { id: 'general' as const, label: 'General' },
  { id: 'bug' as const, label: 'Bug Report' },
  { id: 'feature' as const, label: 'Feature Idea' },
  { id: 'ui' as const, label: 'UI / Image' },
];

export function AboutSupportScreen({ navigation }: { navigation: any }) {
  const { colors } = useAppTheme();
  const { isTablet } = useResponsive();
  const [category, setCategory] = useState<'general' | 'bug' | 'feature' | 'ui'>('general');
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async () => {
    setStatus(null);
    if (message.trim().length < 5) {
      setStatus('Please enter at least 5 characters.');
      return;
    }
    setBusy(true);
    try {
      await submitUserFeedback({
        category,
        rating,
        message: message.trim(),
      });
      setMessage('');
      setStatus('Feedback received! Thank you for helping improve IPL Auction.');
    } catch {
      setStatus(`Could not reach backend right now. Email us at ${DEVELOPER.contactEmail}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={[styles.scroll, isTablet && styles.scrollTablet]}>
        <View style={[styles.container, isTablet && { maxWidth: 820 }]}>
          <View style={styles.topRow}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Ionicons name="arrow-back" size={18} color={colors.text} />
            </TouchableOpacity>
            <View style={styles.flex}>
              <Text style={[styles.kicker, { color: colors.accent }]}>ABOUT &amp; HELP DESK</Text>
              <Text style={[styles.title, { color: colors.text }]}>About &amp; Support</Text>
            </View>
          </View>

          {/* Support Ticket Form */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="chatbubbles" size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>Contact &amp; Feedback</Text>
            </View>
            <Text style={[styles.sub, { color: colors.textMuted }]}>
              Report bugs, suggest new features, or request photo/content review.
            </Text>

            <View style={styles.chipRow}>
              {CATEGORIES.map((c) => {
                const active = category === c.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => setCategory(c.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? '#FFF' : colors.textMuted }]}>
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.ratingRow}>
              <Text style={[styles.label, { color: colors.textMuted }]}>EXPERIENCE RATING</Text>
              <View style={styles.stars}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <TouchableOpacity key={n} onPress={() => setRating(n)}>
                    <Ionicons
                      name={n <= rating ? 'star' : 'star-outline'}
                      size={22}
                      color={n <= rating ? colors.accent : colors.textMuted}
                    />
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <TextInput
              value={message}
              onChangeText={setMessage}
              multiline
              placeholder="Describe your feedback, bug, or question..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: colors.border,
                  color: colors.text,
                  minHeight: 88,
                  textAlignVertical: 'top',
                },
              ]}
            />
            {status && <Text style={[styles.statusText, { color: colors.accent }]}>{status}</Text>}

            <TouchableOpacity
              disabled={busy}
              onPress={handleSubmit}
              style={[styles.primaryBtn, { backgroundColor: colors.accent, opacity: busy ? 0.65 : 1 }]}
            >
              <Text style={[styles.primaryBtnText, { color: colors.accentText }]}>
                {busy ? 'Sending...' : 'Submit Feedback'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Linking.openURL(`mailto:${DEVELOPER.contactEmail}`).catch(() => {});
              }}
              style={[styles.emailRow, { borderColor: colors.border }]}
            >
              <Ionicons name="mail-outline" size={16} color={colors.primary} />
              <Text style={[styles.emailText, { color: colors.primary }]}>
                Direct Email: {DEVELOPER.contactEmail}
              </Text>
            </TouchableOpacity>
          </View>

          {/* About the Project & Developer */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.kicker, { color: colors.accent }]}>{DEVELOPER_NOTE.heading}</Text>
            <Text style={[styles.devName, { color: colors.text }]}>{DEVELOPER.name}</Text>
            <Text style={[styles.devMeta, { color: colors.primary }]}>
              {DEVELOPER.role} • {DEVELOPER.projectName}
            </Text>
            <Text style={[styles.devMeta, { color: colors.textMuted }]}>
              {DEVELOPER.degree} (Batch {DEVELOPER.batch}) • {DEVELOPER.college}
            </Text>

            <View style={{ gap: 6, marginTop: 4 }}>
              {DEVELOPER_NOTE.paragraphs.map((p: string, i: number) => (
                <Text key={i} style={[styles.body, { color: colors.textMuted }]}>
                  {p}
                </Text>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textMuted, marginTop: 6 }]}>
              WHAT POWERS THIS PLATFORM
            </Text>
            <View style={styles.chipRow}>
              {WHAT_POWERS_PLATFORM.map((item: string) => (
                <View
                  key={item}
                  style={[styles.chip, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <Text style={[styles.chipText, { color: colors.text }]}>• {item}</Text>
                </View>
              ))}
            </View>
            <Text style={[styles.attrib, { color: colors.textMuted }]}>{ATTRIBUTION.notice}</Text>
          </View>

          {/* Legal & Credits */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.label, { color: colors.textMuted }]}>
              LEGAL, PRIVACY &amp; CREDITS
            </Text>
            <View style={styles.chipRow}>
              {[
                { label: 'Privacy Policy', url: 'https://ipl-auction-web-fncs.onrender.com/privacy' },
                { label: 'Terms of Service', url: 'https://ipl-auction-web-fncs.onrender.com/terms' },
                { label: 'Cookie Policy', url: 'https://ipl-auction-web-fncs.onrender.com/cookie-policy' },
                { label: 'Photo Credits', url: 'https://ipl-auction-web-fncs.onrender.com/credits' },
                { label: 'Web Version', url: 'https://ipl-auction-web-fncs.onrender.com/' },
              ].map((link) => (
                <TouchableOpacity
                  key={link.url}
                  onPress={() => {
                    Linking.openURL(link.url).catch(() => {});
                  }}
                  style={[styles.chip, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                >
                  <Text style={[styles.chipText, { color: colors.primary }]}>{link.label}</Text>
                </TouchableOpacity>
              ))}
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
  scroll: { padding: 16, paddingBottom: 32 },
  scrollTablet: { alignItems: 'center' },
  container: { width: '100%', gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.3 },
  title: { fontSize: 24, fontWeight: '900' },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '900' },
  sub: { fontSize: 12, lineHeight: 17 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  chipText: { fontSize: 11.5, fontWeight: '800' },
  ratingRow: { gap: 6 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  stars: { flexDirection: 'row', gap: 8 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  statusText: { fontSize: 12, fontWeight: '700' },
  primaryBtn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  primaryBtnText: { fontSize: 13.5, fontWeight: '900' },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderTopWidth: 1,
    paddingTop: 12,
  },
  emailText: { fontSize: 12, fontWeight: '800' },
  devName: { fontSize: 18, fontWeight: '900' },
  devMeta: { fontSize: 12, fontWeight: '600' },
  body: { fontSize: 12.5, lineHeight: 19 },
  attrib: { fontSize: 11, lineHeight: 16, fontStyle: 'italic' },
});
