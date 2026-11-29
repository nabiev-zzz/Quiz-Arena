import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export const PROFILE_BACKGROUNDS = [
  { id: 'midnight', label: 'Midnight', colors: ['#0B1023', '#243B72', '#514A91'] as const },
  { id: 'aurora', label: 'Aurora', colors: ['#102D3A', '#176B70', '#7455A6'] as const },
  { id: 'ocean', label: 'Ocean', colors: ['#082F49', '#075985', '#38BDF8'] as const },
  { id: 'sunset', label: 'Sunset', colors: ['#431407', '#9A3412', '#F59E0B'] as const },
  { id: 'forest', label: 'Forest', colors: ['#052E2B', '#166534', '#84A98C'] as const },
  { id: 'cosmic', label: 'Cosmic', colors: ['#1E1B4B', '#6D28D9', '#BE185D'] as const },
] as const;

export default function ProfileBanner({ value, style }: { value?: string | null; style?: StyleProp<ViewStyle> }) {
  const background = PROFILE_BACKGROUNDS.find((item) => item.id === value) ?? PROFILE_BACKGROUNDS[0];
  return (
    <View style={[styles.container, style]}>
      <LinearGradient colors={background.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.glowOne} />
      <View pointerEvents="none" style={styles.glowTwo} />
      <View pointerEvents="none" style={styles.lineOne} />
      <View pointerEvents="none" style={styles.lineTwo} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { overflow: 'hidden', position: 'relative', backgroundColor: '#172554' },
  glowOne: { position: 'absolute', width: 190, height: 190, borderRadius: 100, right: -28, top: -110, backgroundColor: 'rgba(255,255,255,0.16)' },
  glowTwo: { position: 'absolute', width: 125, height: 125, borderRadius: 80, left: '22%', bottom: -100, backgroundColor: 'rgba(255,255,255,0.12)' },
  lineOne: { position: 'absolute', width: '70%', height: 1, right: -18, top: '42%', backgroundColor: 'rgba(255,255,255,0.22)', transform: [{ rotate: '-17deg' }] },
  lineTwo: { position: 'absolute', width: '58%', height: 1, right: 14, top: '57%', backgroundColor: 'rgba(255,255,255,0.14)', transform: [{ rotate: '-17deg' }] },
});
