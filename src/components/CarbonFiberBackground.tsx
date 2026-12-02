import React from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Low-contrast matte carbon-fiber twill texture.
 * Kept behind screen content so cards and text remain readable.
 */
export default function CarbonFiberBackground() {
  return (
    <View pointerEvents="none" style={styles.layer}>
      {Array.from({ length: 256 }, (_, index) => {
        const alternate = (Math.floor(index / 8) + index % 8) % 2 === 0;
        return (
          <View key={index} style={[styles.tile, { backgroundColor: alternate ? '#090A0C' : '#0C0D0F' }]}>
            <View style={[styles.fiber, styles.fiberPrimary, { opacity: alternate ? 0.22 : 0.14 }]} />
            <View style={[styles.fiber, styles.fiberSecondary, { opacity: alternate ? 0.12 : 0.2 }]} />
            <View style={[styles.highlight, { opacity: alternate ? 0.16 : 0.08 }]} />
          </View>
        );
      })}
      <View style={styles.shade} />
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    overflow: 'hidden',
    backgroundColor: '#090A0C',
    opacity: 0.72,
  },
  tile: {
    width: '12.5%',
    height: 32,
    overflow: 'hidden',
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.035)',
  },
  fiber: {
    position: 'absolute',
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#30343A',
  },
  fiberPrimary: {
    top: 7,
    left: -7,
    transform: [{ rotate: '45deg' }],
  },
  fiberSecondary: {
    top: 19,
    left: -9,
    height: 4,
    backgroundColor: '#020304',
    transform: [{ rotate: '45deg' }],
  },
  highlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1,
    height: 32,
    backgroundColor: '#555B63',
    transform: [{ rotate: '45deg' }],
  },
  shade: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
});
