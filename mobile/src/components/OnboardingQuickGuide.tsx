import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme/ThemeProvider';

const MOBILE_ONBOARDING_KEY = 'ipl_auction_mobile_onboarding_dismissed_v1';

export function OnboardingQuickGuide() {
  const { colors } = useAppTheme();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(MOBILE_ONBOARDING_KEY)
      .then((val) => {
        if (val !== '1') setVisible(true);
      })
      .catch(() => setVisible(true));
  }, []);

  const dismiss = () => {
    setVisible(false);
    AsyncStorage.setItem(MOBILE_ONBOARDING_KEY, '1').catch(() => {});
  };

  if (!visible) return null;

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: colors.badgeBg, borderColor: 'rgba(245, 158, 11, 0.35)' },
      ]}
    >
      <View style={styles.row}>
        <View style={styles.titleRow}>
          <Ionicons name="sparkles" size={14} color={colors.accent} />
          <Text style={[styles.kicker, { color: colors.accent }]}>FIRST AUCTION QUICK GUIDE</Text>
        </View>
        <TouchableOpacity onPress={dismiss} accessibilityLabel="Dismiss quick guide">
          <Ionicons name="close" size={16} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        Select your franchise &amp; format (Mega ₹120 Cr, Mini ₹130 Cr, Classic XI, Mini Sprint, or Legends). Practice offline against AI bots anytime or launch a cloud room to bid live with Web, Android &amp; iOS managers (+₹0.20 / +₹0.25 Cr increments).
      </Text>
      <TouchableOpacity onPress={dismiss} style={styles.dismissBtn}>
        <Text style={[styles.dismissText, { color: colors.accent }]}>Got it, hide guide</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kicker: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  body: { fontSize: 12, lineHeight: 18 },
  dismissBtn: { alignSelf: 'flex-end' },
  dismissText: { fontSize: 11, fontWeight: '800' },
});
