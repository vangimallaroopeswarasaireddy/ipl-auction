import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../theme/ThemeProvider';

const STADIUM_IMAGE = require('../../assets/cricket-stadium-bg.jpg');

interface StadiumBackdrop3DProps {
  /** Slightly lighter scrim for showcase screens like Auth */
  intensity?: 'hero' | 'subtle';
}

/**
 * Full-screen 3D-perspective animated cricket stadium backdrop.
 * Uses React Native Animated with useNativeDriver for smooth 60fps
 * camera pan, breathing zoom, 3D tilt, and drifting floodlight glows
 * across Expo Go, Android, and iOS with zero extra native dependencies.
 */
export function StadiumBackdrop3D({ intensity = 'hero' }: StadiumBackdrop3DProps) {
  const { isDark } = useAppTheme();

  const cameraProgress = useRef(new Animated.Value(0)).current;
  const beamProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const cameraLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(cameraProgress, {
          toValue: 1,
          duration: 14000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(cameraProgress, {
          toValue: 0,
          duration: 14000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const beamLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(beamProgress, {
          toValue: 1,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(beamProgress, {
          toValue: 0,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    cameraLoop.start();
    beamLoop.start();

    return () => {
      cameraLoop.stop();
      beamLoop.stop();
    };
  }, [cameraProgress, beamProgress]);

  const scale = cameraProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1.14, 1.24, 1.16],
  });

  const translateX = cameraProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [-14, 12, -8],
  });

  const translateY = cameraProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [-8, 10, -4],
  });

  const rotateY = cameraProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['-3.5deg', '3.5deg', '-2deg'],
  });

  const rotateX = cameraProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['2deg', '-1.5deg', '2deg'],
  });

  const cyanShift = beamProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-40, 40],
  });

  const cyanOpacity = beamProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.18, 0.34, 0.18],
  });

  const violetShift = beamProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [36, -36],
  });

  const scrimColor = isDark
    ? intensity === 'hero'
      ? 'rgba(8, 11, 20, 0.56)'
      : 'rgba(8, 11, 20, 0.78)'
    : intensity === 'hero'
    ? 'rgba(244, 246, 251, 0.42)'
    : 'rgba(244, 246, 251, 0.72)';

  const topVignette = isDark ? 'rgba(8, 11, 20, 0.45)' : 'rgba(244, 246, 251, 0.32)';
  const bottomVignette = isDark ? 'rgba(8, 11, 20, 0.80)' : 'rgba(244, 246, 251, 0.68)';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* 3D Animated Stadium Image Layer */}
      <Animated.Image
        source={STADIUM_IMAGE}
        resizeMode="cover"
        style={[
          styles.image,
          {
            transform: [
              { perspective: 900 },
              { scale },
              { translateX },
              { translateY },
              { rotateX },
              { rotateY },
            ],
          },
        ]}
      />

      {/* Animated Floodlight Shimmer Orbs */}
      <Animated.View
        style={[
          styles.cyanGlow,
          {
            opacity: cyanOpacity,
            transform: [{ translateX: cyanShift }, { scale: 1.15 }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.violetGlow,
          {
            opacity: cyanOpacity,
            transform: [{ translateX: violetShift }, { scale: 1.1 }],
          },
        ]}
      />

      {/* Readability Scrim & Top/Bottom Depth Vignettes */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }]} />
      <View style={[styles.topVignette, { backgroundColor: topVignette }]} />
      <View style={[styles.bottomVignette, { backgroundColor: bottomVignette }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  cyanGlow: {
    position: 'absolute',
    top: -60,
    left: -40,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(0, 212, 255, 0.28)',
  },
  violetGlow: {
    position: 'absolute',
    top: 40,
    right: -50,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(139, 92, 246, 0.26)',
  },
  topVignette: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 150,
  },
  bottomVignette: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 180,
  },
});
