import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

type PineTreeProps = {
  left: number;
  width: number;
  height: number;
  bottom: number;
  color: string;
  opacity?: number;
};

function PineTree({ left, width, height, bottom, color, opacity = 1 }: PineTreeProps) {
  return (
    <View
      pointerEvents="none"
      style={[styles.tree, { left: `${left}%`, width, height, bottom, opacity }]}
    >
      <View
        style={[
          styles.treeLayer,
          {
            borderLeftWidth: width * 0.5,
            borderRightWidth: width * 0.5,
            borderBottomWidth: height * 0.48,
            borderBottomColor: color,
            bottom: height * 0.34,
          },
        ]}
      />
      <View
        style={[
          styles.treeLayer,
          {
            borderLeftWidth: width * 0.42,
            borderRightWidth: width * 0.42,
            borderBottomWidth: height * 0.38,
            borderBottomColor: color,
            bottom: height * 0.17,
          },
        ]}
      />
      <View
        style={[
          styles.treeLayer,
          {
            borderLeftWidth: width * 0.34,
            borderRightWidth: width * 0.34,
            borderBottomWidth: height * 0.29,
            borderBottomColor: color,
            bottom: 0,
          },
        ]}
      />
      <View style={[styles.snowCap, { width: width * 0.34, bottom: height * 0.75 }]} />
      <View style={[styles.snowBranch, { width: width * 0.55, bottom: height * 0.53 }]} />
      <View style={[styles.snowBranch, { width: width * 0.72, bottom: height * 0.29 }]} />
      <View style={[styles.trunk, { height: height * 0.13 }]} />
    </View>
  );
}

const stars = [
  [13, 8, 1.3], [29, 16, 1], [47, 6, 1.5], [67, 13, 1],
  [87, 7, 1.4], [94, 20, 1], [9, 25, 1.2], [38, 27, 0.9],
  [58, 23, 1.1], [78, 29, 0.9], [21, 35, 0.8],
] as const;

/** Winter night landscape inspired by the supplied SVG; decorative and non-interactive. */
export default function WinterForestBackdrop() {
  return (
    <View pointerEvents="none" accessible={false} style={styles.layer}>
      <LinearGradient
        colors={['#07122B', '#10284B', '#17335F', '#5D8AB8']}
        locations={[0, 0.34, 0.68, 1]}
        style={StyleSheet.absoluteFill}
      />

      {stars.map(([left, top, size], index) => (
        <View
          key={index}
          style={[styles.star, { left: `${left}%`, top: `${top}%`, width: size * 2, height: size * 2 }]}
        />
      ))}

      <View style={styles.moonAura} />
      <View style={styles.moonOuter} />
      <View style={styles.moon}>
        <View style={styles.moonCraterOne} />
        <View style={styles.moonCraterTwo} />
        <View style={styles.moonCraterThree} />
      </View>

      <View style={styles.farHills}>
        <View style={[styles.hill, styles.farHillLeft]} />
        <View style={[styles.hill, styles.farHillRight]} />
        <View style={styles.farHillBase} />
      </View>
      <View style={styles.midHills}>
        <View style={[styles.hill, styles.midHillLeft]} />
        <View style={[styles.hill, styles.midHillRight]} />
        <View style={styles.midHillBase} />
      </View>

      <View style={styles.forest}>
        <PineTree left={-2} width={92} height={164} bottom={72} color="#16304F" opacity={0.94} />
        <PineTree left={27} width={76} height={132} bottom={65} color="#173653" opacity={0.9} />
        <PineTree left={80} width={112} height={190} bottom={72} color="#16304F" opacity={0.98} />
        <PineTree left={54} width={66} height={116} bottom={62} color="#1B3A59" opacity={0.88} />
      </View>

      <View style={styles.snowForeground}>
        <View style={[styles.hill, styles.snowHillLeft]} />
        <View style={[styles.hill, styles.snowHillRight]} />
        <View style={styles.snowBase} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', zIndex: 0, elevation: 0 },
  star: { position: 'absolute', borderRadius: 10, backgroundColor: '#FFFFFF', opacity: 0.86 },
  moonAura: {
    position: 'absolute', top: '9%', right: '1%', width: 260, height: 260,
    borderRadius: 130, backgroundColor: 'rgba(207,227,255,0.055)',
  },
  moonOuter: {
    position: 'absolute', top: '15%', right: '9%', width: 142, height: 142,
    borderRadius: 71, backgroundColor: 'rgba(207,227,255,0.13)',
  },
  moon: {
    position: 'absolute', top: '17.1%', right: '13.1%', width: 92, height: 92,
    borderRadius: 46, backgroundColor: '#F3F7FF',
    shadowColor: '#D7E9FF', shadowOpacity: 0.35, shadowRadius: 18, elevation: 8,
  },
  moonCraterOne: { position: 'absolute', top: 23, left: 18, width: 15, height: 15, borderRadius: 8, backgroundColor: '#DFE8F7' },
  moonCraterTwo: { position: 'absolute', top: 51, left: 53, width: 21, height: 21, borderRadius: 11, backgroundColor: '#DFE8F7' },
  moonCraterThree: { position: 'absolute', top: 15, left: 55, width: 10, height: 10, borderRadius: 5, backgroundColor: '#E7EEFA' },
  farHills: { position: 'absolute', left: 0, right: 0, bottom: 205, height: 250 },
  hill: { position: 'absolute', borderRadius: 500 },
  farHillLeft: { left: -190, bottom: 0, width: 510, height: 190, backgroundColor: '#2C4A75' },
  farHillRight: { right: -220, bottom: 0, width: 570, height: 210, backgroundColor: '#2C4A75' },
  farHillBase: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 70, backgroundColor: '#2C4A75' },
  midHills: { position: 'absolute', left: 0, right: 0, bottom: 125, height: 250 },
  midHillLeft: { left: -220, bottom: 0, width: 620, height: 190, backgroundColor: '#6D8FB8' },
  midHillRight: { right: -250, bottom: 0, width: 650, height: 220, backgroundColor: '#6D8FB8' },
  midHillBase: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 65, backgroundColor: '#6D8FB8' },
  forest: { position: 'absolute', left: 0, right: 0, bottom: 48, height: 220 },
  tree: { position: 'absolute', alignItems: 'center' },
  treeLayer: {
    position: 'absolute', width: 0, height: 0,
    borderLeftColor: 'transparent', borderRightColor: 'transparent',
    borderStyle: 'solid',
  },
  snowCap: {
    position: 'absolute', height: 0, borderLeftWidth: 0, borderRightWidth: 0,
    borderBottomWidth: 17, borderBottomColor: '#F4F9FF',
    borderLeftColor: 'transparent', borderRightColor: 'transparent',
  },
  snowBranch: { position: 'absolute', height: 2.5, borderRadius: 3, backgroundColor: '#F4F9FF', opacity: 0.88 },
  trunk: { position: 'absolute', bottom: 0, width: 6, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: '#263A43' },
  snowForeground: { position: 'absolute', left: 0, right: 0, bottom: -110, height: 260 },
  snowHillLeft: { left: -180, bottom: 80, width: 570, height: 170, backgroundColor: '#F4F9FF' },
  snowHillRight: { right: -210, bottom: 80, width: 650, height: 190, backgroundColor: '#E8F1FB' },
  snowBase: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 150, backgroundColor: '#E8F1FB' },
});
