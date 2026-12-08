import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

interface Props {
  name?: string;
  uri?: string | null;
  size?: number;
  accentColor?: string;
}

function getInitials(name = 'Player') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'IP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Native player portrait component: renders crisp HTTPS headshots and automatically
 * renders an interactive native initials badge when offline or when URL is an inline SVG data URI.
 */
export function PlayerAvatar({ name = 'Player', uri, size = 56, accentColor = '#D4AF37' }: Props) {
  const [failed, setFailed] = useState(false);

  const isNativeBitmapUrl =
    Boolean(uri) &&
    typeof uri === 'string' &&
    uri.startsWith('http') &&
    !uri.includes('/default.png');

  if (isNativeBitmapUrl && !failed) {
    return (
      <Image
        source={{ uri: uri as string }}
        style={[
          styles.image,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.25),
            borderColor: accentColor,
          },
        ]}
        onError={() => setFailed(true)}
        resizeMode="cover"
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.25),
          borderColor: accentColor,
        },
      ]}
    >
      <Text style={[styles.initials, { fontSize: Math.round(size * 0.34) }]}>
        {getInitials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    borderWidth: 1.5,
    backgroundColor: '#131926',
  },
  fallback: {
    borderWidth: 1.5,
    backgroundColor: '#141B2D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: '#F8FAFC',
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});
