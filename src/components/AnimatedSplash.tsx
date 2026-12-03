import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

type AnimatedSplashProps = {
  onFinish: () => void;
  name?: string;
  slogan?: string;
  total?: number;
};

const DUR = 8;
const PARTICLES = Array.from({ length: 28 }, (_, index) => index);

function clamp(value: number, min = 0, max = 1): number {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

function Particle({
  index,
  progress,
  radius,
}: {
  index: number;
  progress: SharedValue<number>;
  radius: number;
}) {
  const style = useAnimatedStyle(() => {
    const t = progress.value;
    const angle = index * 2.399 + t * (0.9 + (index % 5) * 0.25);
    const distance = interpolate(
      t,
      [2, 3, 4, 5],
      [radius * 2.4, radius, radius, 0],
      Extrapolation.CLAMP,
    );
    const pulse = 1 + 0.1 * Math.sin(index * 1.7 + t * 2);
    const opacity = interpolate(
      t,
      [2, 2.4, 4.3, 5],
      [0, 1, 1, 0],
      Extrapolation.CLAMP,
    );

    return {
      opacity,
      transform: [
        { translateX: Math.cos(angle) * distance * pulse },
        { translateY: Math.sin(angle) * distance * pulse },
        { scale: 0.8 + (index % 3) * 0.25 },
      ],
    };
  });

  return <Animated.View pointerEvents="none" style={[styles.particle, style]} />;
}

function AnimatedLetter({
  letter,
  index,
  progress,
  fontSize,
}: {
  letter: string;
  index: number;
  progress: SharedValue<number>;
  fontSize: number;
}) {
  const style = useAnimatedStyle(() => {
    const opacity = interpolate(
      progress.value,
      [5 + index * 0.06, 5.55 + index * 0.06],
      [0, 1],
      Extrapolation.CLAMP,
    );
    return {
      opacity,
      transform: [{ translateY: (1 - opacity) * fontSize * 0.4 }],
    };
  });

  return (
    <Animated.Text style={[styles.appLetter, { fontSize, lineHeight: fontSize * 1.2 }, style]}>
      {letter === ' ' ? '\u00A0' : letter}
    </Animated.Text>
  );
}

export default function AnimatedSplash({
  onFinish,
  name = 'ZukkoLab',
  slogan = 'Where curiosity becomes craft.',
  total = 6,
}: AnimatedSplashProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const onFinishRef = useRef(onFinish);
  const unit = Math.min(width * 1.15, height);
  const radius = unit * 0.17;
  const fontSize = clamp(unit * 0.1, 30, 80);
  const letters = Array.from(name);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  const complete = useCallback(() => {
    onFinishRef.current();
  }, []);

  useEffect(() => {
    progress.value = withTiming(
      DUR,
      { duration: Math.max(1800, total * 1000), easing: Easing.linear },
      (finished) => {
        if (finished) runOnJS(complete)();
      },
    );

    return () => {
      progress.value = 0;
    };
  }, [complete, progress, total]);

  const skip = () => {
    progress.value = withTiming(
      DUR,
      { duration: 450, easing: Easing.out(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(complete)();
      },
    );
  };

  const ambientStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.4, 3], [0, 0.2], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.value, [0.4, 3], [0.65, 1.15], Extrapolation.CLAMP) }],
  }));

  const lineStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.35, 1.7, 2], [0, 1, 1, 0], Extrapolation.CLAMP),
    width: interpolate(progress.value, [0, 1], [0, radius * 2.6], Extrapolation.CLAMP),
    transform: [{ scaleY: interpolate(progress.value, [0, 4, 5], [1, 1, 1.6], Extrapolation.CLAMP) }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.9, 1.6, 2, 5.2], [0, 0.75, 1, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.value, [0.9, 2, 5], [0.72, 1, 1.04], Extrapolation.CLAMP) }],
  }));

  const diskStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [4, 5, 5.4], [0, 0.13, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.value, [4, 5], [0.8, 1], Extrapolation.CLAMP) }],
  }));

  const sweepStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [3, 3.5, 4], [0, 0.55, 0], Extrapolation.CLAMP),
    transform: [{
      translateX: interpolate(progress.value, [3, 4], [-radius * 1.7, radius * 1.7], Extrapolation.CLAMP),
    }],
  }));

  const markStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [4.1, 4.55, 5], [0, 0.65, 1], Extrapolation.CLAMP),
  }));

  const sloganStyle = useAnimatedStyle(() => {
    const opacity = interpolate(progress.value, [6, 7], [0, 1], Extrapolation.CLAMP);
    return {
      opacity,
      transform: [{ translateY: (1 - opacity) * 10 }],
      letterSpacing: interpolate(progress.value, [6, 7], [5.1, 2.2], Extrapolation.CLAMP),
    };
  });

  const exitStyle = useAnimatedStyle(() => {
    const fade = interpolate(progress.value, [7, 8], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: 1 - fade,
      transform: [{ scale: 1 + fade * 0.05 }],
    };
  });

  return (
    <View pointerEvents="box-none" style={styles.container}>
      <StatusBar style="light" />
      <Animated.View pointerEvents="none" style={[styles.backdrop, exitStyle]}>
        <Animated.View style={[styles.ambient, { width: unit * 1.2, height: unit * 1.2, borderRadius: unit }, ambientStyle]} />
        <View style={[styles.logoStage, { width: radius * 2.8, height: radius * 2.8 }]}>
          <Animated.View style={[styles.openingLine, lineStyle]} />
          <Animated.View
            style={[
              styles.ring,
              { width: radius * 2, height: radius * 2, borderRadius: radius, borderWidth: Math.max(1.5, unit * 0.006) },
              ringStyle,
            ]}
          />
          <Animated.View
            style={[
              styles.innerDisk,
              { width: radius * 2, height: radius * 2, borderRadius: radius },
              diskStyle,
            ]}
          />
          {PARTICLES.map((index) => (
            <Particle key={index} index={index} progress={progress} radius={radius} />
          ))}
          <Animated.View
            style={[
              styles.lightSweep,
              { width: radius * 1.8, height: radius * 1.8, borderRadius: radius },
              sweepStyle,
            ]}
          />
          <Animated.View style={[styles.zMark, { width: radius, height: radius }, markStyle]}>
            <Animated.View style={[styles.zStroke, styles.zTop, { width: radius * 0.8, height: Math.max(2, unit * 0.008) }]} />
            <Animated.View style={[styles.zStroke, styles.zDiagonal, { width: radius * 1.13, height: Math.max(2, unit * 0.008) }]} />
            <Animated.View style={[styles.zStroke, styles.zBottom, { width: radius * 0.8, height: Math.max(2, unit * 0.008) }]} />
          </Animated.View>
        </View>

        <View style={styles.nameRow}>
          {letters.map((letter, index) => (
            <AnimatedLetter
              key={`${letter}-${index}`}
              letter={letter}
              index={index}
              progress={progress}
              fontSize={fontSize}
            />
          ))}
        </View>
        <Animated.Text style={[styles.tagline, { fontSize: clamp(unit * 0.03, 11, 18) }, sloganStyle]}>
          {slogan}
        </Animated.Text>
      </Animated.View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Skip intro animation"
        onPress={skip}
        style={[styles.skip, { top: insets.top + 12 }]}
      >
        <Text style={styles.skipText}>Skip</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 1000,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    backgroundColor: '#07080D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ambient: {
    position: 'absolute',
    backgroundColor: '#6EE7D0',
    opacity: 0.12,
  },
  logoStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  openingLine: {
    position: 'absolute',
    height: 2.5,
    borderRadius: 99,
    backgroundColor: '#6EE7D0',
    shadowColor: '#6EE7D0',
    shadowOpacity: 0.95,
    shadowRadius: 18,
    elevation: 12,
  },
  ring: {
    position: 'absolute',
    borderColor: '#6EE7D0',
    shadowColor: '#6EE7D0',
    shadowOpacity: 0.8,
    shadowRadius: 18,
    elevation: 10,
  },
  innerDisk: {
    position: 'absolute',
    backgroundColor: '#6EE7D0',
  },
  particle: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: 3,
    backgroundColor: '#EAF2FF',
    shadowColor: '#EAF2FF',
    shadowOpacity: 0.8,
    shadowRadius: 6,
    elevation: 5,
  },
  lightSweep: {
    position: 'absolute',
    backgroundColor: 'rgba(234,242,255,0.35)',
  },
  zMark: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zStroke: {
    position: 'absolute',
    borderRadius: 99,
    backgroundColor: '#EAF2FF',
    shadowColor: '#6EE7D0',
    shadowOpacity: 0.9,
    shadowRadius: 10,
    elevation: 8,
  },
  zTop: {
    top: '20%',
  },
  zDiagonal: {
    transform: [{ rotate: '135deg' }],
  },
  zBottom: {
    bottom: '20%',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 16,
  },
  appLetter: {
    color: '#EAF2FF',
    fontWeight: '800',
    letterSpacing: 0.8,
    includeFontPadding: false,
  },
  tagline: {
    color: '#9AA7BD',
    fontWeight: '600',
    marginTop: 12,
    paddingHorizontal: 20,
    textAlign: 'center',
  },
  skip: {
    position: 'absolute',
    right: 16,
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(154,167,189,0.55)',
    backgroundColor: 'rgba(7,8,13,0.35)',
  },
  skipText: {
    color: '#9AA7BD',
    fontSize: 13,
    fontWeight: '600',
  },
});
