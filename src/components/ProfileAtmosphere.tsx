import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

const COLORS: Record<string, { a: string; b: string; c: string }> = {
  neon3d: { a: '#C084FC', b: '#22D3EE', c: '#7C3AED' },
  inferno3d: { a: '#FB923C', b: '#FB365D', c: '#FDE047' },
  frost3d: { a: '#38BDF8', b: '#CFFAFE', c: '#2563EB' },
  galaxy3d: { a: '#A78BFA', b: '#F472B6', c: '#6366F1' },
};

export default function ProfileAtmosphere({ value, active = true, reducedMotion = false }: { value?: string | null; active?: boolean; reducedMotion?: boolean }) {
  const colors = value ? COLORS[value] : undefined;
  const pulse = useSharedValue(0);
  const rotation = useSharedValue(0);
  const drift = useSharedValue(0);

  useEffect(() => {
    if (!colors || !active || reducedMotion) {
      pulse.value = 0;
      rotation.value = 0;
      drift.value = 0;
      return;
    }
    pulse.value = withRepeat(withSequence(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
      withTiming(0.35, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
    ), -1, false);
    rotation.value = withRepeat(withTiming(360, { duration: 24000, easing: Easing.linear }), -1, false);
    drift.value = withRepeat(withSequence(
      withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: 3200, easing: Easing.inOut(Easing.sin) }),
    ), -1, false);
    return () => { pulse.value = 0; rotation.value = 0; drift.value = 0; };
  }, [colors, active, reducedMotion, pulse, rotation, drift]);

  const orbitStyle = useAnimatedStyle(() => ({ opacity: active ? (reducedMotion ? 0.12 : 0.1 + pulse.value * 0.2) : 0, transform: [{ rotate: rotation.value + 'deg' }, { translateY: drift.value * 5 }] }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: active ? (reducedMotion ? 0.1 : 0.08 + pulse.value * 0.16) : 0, transform: [{ scale: 0.94 + pulse.value * 0.06 }] }));

  if (!colors) return null;
  return (
    <View pointerEvents="none" style={styles.overlay}>
      <Animated.View style={[styles.orbit, orbitStyle]}>
        <View style={[styles.orbitLine, { borderColor: colors.a }]} />
        <View style={[styles.orbitLine, styles.orbitLineTwo, { borderColor: colors.b }]} />
        <View style={[styles.orbitLine, styles.orbitLineThree, { borderColor: colors.c }]} />
        {[0, 1, 2, 3, 4, 5].map((item) => <View key={item} style={[styles.orbitSpark, { backgroundColor: item % 2 ? colors.b : colors.a }, item === 0 ? styles.sparkTop : item === 1 ? styles.sparkRight : item === 2 ? styles.sparkBottom : item === 3 ? styles.sparkLeft : item === 4 ? styles.sparkUpper : styles.sparkLower]} />)}
      </Animated.View>
      <Animated.View style={[styles.glow, { backgroundColor: colors.b }, glowStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  orbit: { position: 'absolute', top: -38, left: '-10%', width: '120%', height: 270, alignItems: 'center', justifyContent: 'center' },
  orbitLine: { position: 'absolute', width: '92%', height: '66%', borderWidth: 2, borderRadius: 999, opacity: 0.35, transform: [{ rotate: '18deg' }] },
  orbitLineTwo: { width: '110%', height: '42%', borderWidth: 1.5, opacity: 0.38, transform: [{ rotate: '-24deg' }] },
  orbitLineThree: { width: '75%', height: '92%', borderWidth: 1, opacity: 0.24, transform: [{ rotate: '55deg' }] },
  orbitSpark: { position: 'absolute', width: 6, height: 6, borderRadius: 8, opacity: 0.6 },
  sparkTop: { top: '7%', left: '48%' },
  sparkRight: { top: '49%', right: '5%', width: 5, height: 5 },
  sparkBottom: { bottom: '8%', left: '43%', width: 4, height: 4 },
  sparkLeft: { top: '42%', left: '4%', width: 5, height: 5 },
  sparkUpper: { top: '20%', right: '22%', width: 3, height: 3 },
  sparkLower: { bottom: '20%', left: '23%', width: 3, height: 3 },
  glow: { position: 'absolute', top: -110, left: '25%', width: '50%', height: 230, borderRadius: 999, opacity: 0.1 },
});
