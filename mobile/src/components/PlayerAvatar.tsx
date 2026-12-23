import React, { useEffect, useMemo, useState } from 'react';
import { Image, ImageSourcePropType, Platform, StyleSheet, Text, View } from 'react-native';

interface Props {
  name?: string;
  uri?: string | null;
  size?: number;
  accentColor?: string;
}

const BROWSER_IMAGE_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const WIKIMEDIA_USER_AGENT =
  'IPLAuctionMobile/2.0 (https://ipl-auction-web-fncs.onrender.com; contact@ipl-auction.app)';

function getInitials(name = 'Player') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'IP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function normalizePlayerImageUrl(uri?: string | null): string | null {
  if (!uri || typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:')) return null;
  if (trimmed.includes('/default.png')) return null;

  let normalized = trimmed;
  if (normalized.startsWith('//')) {
    normalized = `https:${normalized}`;
  } else if (normalized.startsWith('http://')) {
    normalized = normalized.replace(/^http:\/\//i, 'https://');
  }

  if (!normalized.startsWith('https://')) return null;
  return normalized.replace(/ /g, '%20');
}

export function buildPlayerImageHeaders(url: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': BROWSER_IMAGE_USER_AGENT,
    Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5',
  };

  try {
    const hostname = new URL(url).hostname.toLowerCase();
    if (hostname.includes('iplt20.com')) {
      headers.Referer = 'https://www.iplt20.com/';
    } else if (hostname.includes('hscicdn.com') || hostname.includes('espncricinfo.com')) {
      headers.Referer = 'https://www.espncricinfo.com/';
    } else if (hostname.includes('wikimedia.org') || hostname.includes('wikipedia.org')) {
      // Wikimedia requires a descriptive app User-Agent and rejects generic mobile UAs
      headers['User-Agent'] = WIKIMEDIA_USER_AGENT;
    }
  } catch {
    // Keep default headers
  }

  return headers;
}

/**
 * Native player portrait component: renders crisp HTTPS headshots with proper
 * User-Agent/Referer headers (required by Wikimedia, IPLT20, and ESPNcricinfo
 * CDNs on Android & iOS) and automatically shows an initials badge fallback
 * when offline or for inline SVG data URIs.
 */
export function PlayerAvatar({ name = 'Player', uri, size = 56, accentColor = '#D4AF37' }: Props) {
  const [failed, setFailed] = useState(false);

  const normalizedUri = useMemo(() => normalizePlayerImageUrl(uri), [uri]);

  useEffect(() => {
    setFailed(false);
  }, [normalizedUri]);

  const imageSource: ImageSourcePropType | null = useMemo(() => {
    if (!normalizedUri) return null;
    return {
      uri: normalizedUri,
      headers: buildPlayerImageHeaders(normalizedUri),
      ...(Platform.OS === 'ios' ? { cache: 'force-cache' as const } : {}),
    };
  }, [normalizedUri]);

  const radius = Math.round(size * 0.25);
  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderColor: accentColor,
        },
      ]}
    >
      <Text style={[styles.initials, { fontSize: Math.round(size * 0.34) }]}>
        {getInitials(name)}
      </Text>
      {imageSource && !failed && (
        <Image
          source={imageSource}
          style={[
            styles.imageOverlay,
            {
              width: size,
              height: size,
              borderRadius: radius,
            },
          ]}
          onError={() => setFailed(true)}
          resizeMode="cover"
          fadeDuration={150}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  imageOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  fallback: {
    borderWidth: 1.5,
    backgroundColor: '#141B2D',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {
    color: '#F8FAFC',
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});
