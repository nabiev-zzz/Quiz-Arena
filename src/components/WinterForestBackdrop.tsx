import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

type TreeProps = { width: number; height: number; tone: string; snow: string; left: number; opacity?: number };

function PineTree({ width, height, tone, snow, left, opacity = 1 }: TreeProps) {
  return (
    <View pointerEvents="none" style={[styles.tree, { left: `${left}%`, width, height, opacity }]}>
      <View style={[styles.crown, { borderLeftWidth: width * 0.5, borderRightWidth: width * 0.5, borderBottomWidth: height * 0.52, borderBottomColor: tone }]} />
      <View style={[styles.middle, { borderLeftWidth: width * 0.42, borderRightWidth: width * 0.42, borderBottomWidth: height * 0.39, borderBottomColor: tone }]} />
      <View style={[styles.lower, { borderLeftWidth: width * 0.34, borderRightWidth: width * 0.34, borderBottomWidth: height * 0.28, borderBottomColor: tone }]} />
      <View style={[styles.snowLine, { width: width * 0.38, backgroundColor: snow, top: height * 0.39 }]} />
      <View style={[styles.trunk, { width: Math.max(3, width * 0.075), height: height * 0.12, backgroundColor: '#263A43' }]} />
    </View>
  );
}

/** Decorative, non-interactive winter forest layer. It sits behind all screen content. */
export default function WinterForestBackdrop() {
  return (
    <View pointerEvents="none" accessible={false} style={styles.layer}>
      <LinearGradient
        colors={['rgba(7,18,34,0)', 'rgba(9,29,45,0.10)', 'rgba(8,25,39,0.30)', 'rgba(5,19,32,0.52)']}
        locations={[0, 0.48, 0.78, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.moonGlow} />
      <View style={styles.farTreeLine}>
        <PineTree left={1} width={72} height={122} tone="#183447" snow="#A9C8D8" opacity={0.56} />
        <PineTree left={13} width={58} height={96} tone="#1B3A4A" snow="#B7D0DC" opacity={0.52} />
        <PineTree left={29} width={82} height={138} tone="#173447" snow="#B7D0DC" opacity={0.58} />
        <PineTree left={47} width={62} height={104} tone="#1C3B4B" snow="#C2D8E2" opacity={0.52} />
        <PineTree left={63} width={86} height={142} tone="#173447" snow="#B7D0DC" opacity={0.58} />
        <PineTree left={83} width={70} height={116} tone="#1B3A4A" snow="#B7D0DC" opacity={0.54} />
      </View>
      <View style={styles.nearTreeLine}>
        <PineTree left={-5} width={116} height={194} tone="#102B3A" snow="#D4E5EC" opacity={0.88} />
        <PineTree left={18} width={92} height={154} tone="#123344" snow="#D4E5EC" opacity={0.84} />
        <PineTree left={39} width={120} height={202} tone="#102B3A" snow="#D4E5EC" opacity={0.9} />
        <PineTree left={67} width={96} height={162} tone="#123344" snow="#D4E5EC" opacity={0.86} />
        <PineTree left={87} width={122} height={205} tone="#102B3A" snow="#D4E5EC" opacity={0.9} />
      </View>
      <View style={styles.snowbank} />
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, overflow: 'hidden', zIndex: 0, elevation: 0 },
  moonGlow: { position: 'absolute', top: '9%', right: '10%', width: 190, height: 190, borderRadius: 100, backgroundColor: 'rgba(153,205,229,0.055)' },
  farTreeLine: { position: 'absolute', left: 0, right: 0, bottom: 44, height: 150 },
  nearTreeLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 210 },
  tree: { position: 'absolute', bottom: 0, alignItems: 'center', justifyContent: 'flex-end' },
  crown: { position: 'absolute', bottom: '38%', width: 0, height: 0, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  middle: { position: 'absolute', bottom: '20%', width: 0, height: 0, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  lower: { position: 'absolute', bottom: '4%', width: 0, height: 0, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  snowLine: { position: 'absolute', height: 2, borderRadius: 2, left: '31%', opacity: 0.65 },
  trunk: { position: 'absolute', bottom: 0, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  snowbank: { position: 'absolute', left: -40, right: -40, bottom: -64, height: 112, borderRadius: 100, backgroundColor: 'rgba(186,216,230,0.10)' },
});
