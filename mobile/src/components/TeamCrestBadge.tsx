import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TEAM_THEME } from '../../../shared/index.js';

interface Props {
  teamId: string;
  size?: 'sm' | 'md' | 'lg';
}

export function TeamCrestBadge({ teamId, size = 'md' }: Props) {
  const id = String(teamId || 'MI').toUpperCase();
  const theme = TEAM_THEME[id] || { primary: '#1D4ED8', accent: '#D4AF37', text: '#FFFFFF' };

  const dims = size === 'sm' ? 30 : size === 'lg' ? 52 : 40;
  const fontSize = size === 'sm' ? 10 : size === 'lg' ? 16 : 12;

  return (
    <View
      style={[
        styles.badge,
        {
          width: dims,
          height: dims,
          borderRadius: Math.round(dims * 0.28),
          backgroundColor: theme.primary,
          borderColor: theme.accent,
        },
      ]}
    >
      <Text style={[styles.text, { color: theme.text, fontSize }]}>{id}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  text: {
    fontWeight: '900',
    letterSpacing: 0.6,
  },
});
