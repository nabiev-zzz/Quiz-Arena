import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useAnimatedReaction,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

type AnimatedSplashProps = {
  onFinish: () => void;
  onReveal?: (duration?: number) => void;
  name?: string;
  slogan?: string;
};

const INTRO_MS = 6000;
const PARTICLES = Array.from({ length: 28 }, (_, index) => index);
const clamp01 = (value: number) => { 'worklet'; return Math.min(1, Math.max(0, value)); };

function easeInOut(value: number): number {
  'worklet';
  const t = clamp01(value);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function interpolateEase(value: number, input: number[], output: number[]): number {
  'worklet';
  if (value <= input[0]) return output[0];
  const last = input.length - 1;
  if (value >= input[last]) return output[last];
  for (let i = 0; i < last; i += 1) {
    if (value <= input[i + 1]) {
      const local = easeInOut((value - input[i]) / (input[i + 1] - input[i]));
      return output[i] + (output[i + 1] - output[i]) * local;
    }
  }
  return output[last];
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
    const phase = easeInOut(clamp01((t - 0.25) / 0.375));
    const angle = index * 2.399963 + phase * (Math.PI * 2.1 + index * 0.025);
    const distance = interpolateEase(
      t,
      [0.25, 0.375, 0.625],
      [radius * 2.05, radius * (0.91 + (index % 4) * 0.012), 0],
      Extrapolation.CLAMP,
    );
    const opacity = interpolateEase(
      t,
      [0.245, 0.275, 0.43, 0.625],
      [0, 0.92, 0.82, 0],
      Extrapolation.CLAMP,
    );
    const size = 2 + (index % 3);
    return {
      opacity,
      width: size,
      height: size,
      borderRadius: size / 2,
      transform: [
        { translateX: Math.cos(angle) * distance },
        { translateY: Math.sin(angle) * distance },
        { scale: 0.85 + 0.15 * Math.sin(index * 1.31 + phase * 5) },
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
    const start = 0.625 + index * 0.01;
    const end = Math.min(0.75, start + 0.055);
    const opacity = interpolateEase(progress.value, [start, end], [0, 1]);
    return {
      opacity,
      transform: [{ translateY: (1 - opacity) * fontSize * 0.38 }],
    };
  });
  return (
    <Animated.Text
      numberOfLines={1}
      style={[styles.appLetter, { fontSize, lineHeight: fontSize * 1.2 }, style]}
    >
      {letter === ' ' ? '\u00A0' : letter}
    </Animated.Text>
  );
}

function AnimatedSloganLetter({
  letter,
  index,
  count,
  progress,
  fontSize,
}: {
  letter: string;
  index: number;
  count: number;
  progress: SharedValue<number>;
  fontSize: number;
}) {
  const style = useAnimatedStyle(() => {
    const opacity = interpolateEase(progress.value, [0.75, 0.875], [0, 1]);
    const spread = (1 - opacity) * fontSize * 0.18;
    return {
      opacity,
      transform: [
        { translateX: (index - (count - 1) / 2) * spread },
        { translateY: (1 - opacity) * 10 },
      ],
    };
  });
  return <Animated.Text style={[styles.sloganLetter, { fontSize, letterSpacing: fontSize * 0.14 }, style]}>{letter === ' ' ? '\u00A0' : letter}</Animated.Text>;
}

export default function AnimatedSplash({
  onFinish,
  onReveal,
  name = 'ZukkoLab',
  slogan = 'Where curiosity becomes craft.',
}: AnimatedSplashProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const skipFade = useSharedValue(1);
  const [accessibilityChecked, setAccessibilityChecked] = useState(false);
  const finishRef = useRef(onFinish);
  const revealRef = useRef(onReveal);
  const revealStartedRef = useRef(false);
  const finishedRef = useRef(false);
  const skippingRef = useRef(false);
  const pausedRef = useRef(false);
  const reducedMotionRef = useRef(false);

  const unit = Math.min(width, height);
  const ringSize = unit * 0.4;
  const radius = ringSize / 2;
  const fontSize = Math.max(29, Math.min(unit * 0.092, 43));
  const taglineSize = Math.max(10, Math.min(unit * 0.029, 13));
  const letters = useMemo(() => Array.from(name), [name]);
  const centerY = height * 0.44;
  const groupShift = useAnimatedStyle(() => ({
    transform: [{
      translateY: -interpolateEase(progress.value, [0.625, 0.75], [0, unit * 0.105]),
    }],
  }));

  useEffect(() => {
    finishRef.current = onFinish;
    revealRef.current = onReveal;
  }, [onFinish, onReveal]);

  const reveal = useCallback((duration = 750) => {
    if (revealStartedRef.current) return;
    revealStartedRef.current = true;
    revealRef.current?.(duration);
  }, []);

  const complete = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    finishRef.current();
  }, []);

  const startOrResume = useCallback(() => {
    if (finishedRef.current || skippingRef.current || reducedMotionRef.current) return;
    if (AppState.currentState !== 'active' || (Platform.OS === 'web' && typeof document !== 'undefined' && document.hidden)) { pausedRef.current = true; return; }
    pausedRef.current = false;
    const remaining = Math.max(0, 1 - progress.value);
    if (remaining <= 0) {
      complete();
      return;
    }
    progress.value = withTiming(
      1,
      { duration: Math.max(1, Math.round(INTRO_MS * remaining)), easing: Easing.linear },
      (finished) => {
        if (finished) runOnJS(complete)();
      },
    );
  }, [complete, progress]);

  useEffect(() => {
    let mounted = true;
    const resumePausedAnimation = () => {
      if (!pausedRef.current) return;
      if (skippingRef.current) {
        pausedRef.current = false;
        skipFade.value = withTiming(0, { duration: Math.max(1, Math.round(450 * skipFade.value)), easing: Easing.out(Easing.cubic) }, (finished) => {
          if (finished) runOnJS(complete)();
        });
      } else {
        startOrResume();
      }
    };
    const pauseAnimation = () => {
      pausedRef.current = true;
      cancelAnimation(progress);
      cancelAnimation(skipFade);
    };

    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (!mounted) return;
      reducedMotionRef.current = enabled;
      setAccessibilityChecked(true);
      if (enabled) { reveal(0); complete(); }
      else startOrResume();
    }).catch(() => {
      if (mounted) { setAccessibilityChecked(true); startOrResume(); }
    });

    const reduceSubscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      reducedMotionRef.current = enabled;
      if (enabled) {
        cancelAnimation(progress);
        cancelAnimation(skipFade);
        reveal(0);
        complete();
      }
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') pauseAnimation();
      else resumePausedAnimation();
    });

    const onVisibilityChange = () => {
      if (document.hidden) pauseAnimation();
      else resumePausedAnimation();
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      mounted = false;
      reduceSubscription.remove();
      appStateSubscription.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      cancelAnimation(progress);
      cancelAnimation(skipFade);
    };
  }, [complete, progress, reveal, skipFade, startOrResume]);

  const skip = useCallback(() => {
    if (finishedRef.current || skippingRef.current) return;
    skippingRef.current = true;
    pausedRef.current = false;
    reveal(450);
    cancelAnimation(progress);
    skipFade.value = withTiming(0, { duration: 450, easing: Easing.out(Easing.cubic) }, (finished) => {
      if (finished) runOnJS(complete)();
    });
  }, [complete, progress, reveal, skipFade]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        skip();
        return true;
      });
      return () => back.remove();
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        skip();
      }
    };
    if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown);
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown);
    };
  }, [skip]);

  useAnimatedReaction(
    () => progress.value,
    (value, previous) => {
      if (value >= 0.875 && (previous === null || previous < 0.875)) {
        runOnJS(reveal)(750);
      }
    },
    [reveal],
  );

  const diskStyle = useAnimatedStyle(() => ({
    opacity: interpolateEase(progress.value, [0, 0.18, 0.5], [0, 0.68, 0.86]),
    transform: [{
      scale: interpolateEase(progress.value, [0, 0.25, 0.5], [0.86, 1, 1.035]),
    }],
  }));

  const lineStyle = useAnimatedStyle(() => ({
    opacity: interpolateEase(progress.value, [0, 0.08, 0.23, 0.29], [0, 0.9, 0.9, 0]),
    transform: [{ scaleX: interpolateEase(progress.value, [0, 0.125, 0.29], [0, 1, 0.35]) }],
  }));

  const ringStyle = useAnimatedStyle(() => {
    const breath = 1 + Math.sin(progress.value * Math.PI * 10) * 0.012;
    return {
      opacity: interpolateEase(progress.value, [0.105, 0.25, 0.9, 1], [0, 1, 1, 0]),
      transform: [{ scale: interpolateEase(progress.value, [0.105, 0.25], [0.7, 1]) * breath }],
    };
  });

  const octagonStyle = useAnimatedStyle(() => ({
    opacity: interpolateEase(progress.value, [0.25, 0.36, 0.58], [0, 0.55, 0.28]),
    transform: [{ rotate: '22.5deg' }, { scale: interpolateEase(progress.value, [0.25, 0.38], [0.75, 1]) }],
  }));

  const sweepStyle = useAnimatedStyle(() => ({
    opacity: interpolateEase(progress.value, [0.375, 0.43, 0.5], [0, 0.62, 0]),
    transform: [{ translateX: interpolateEase(progress.value, [0.375, 0.5], [-radius * 1.55, radius * 1.55]) }],
  }));

  const zTopStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: interpolateEase(progress.value, [0.5, 0.555], [0, 1]) }],
  }));
  const zDiagonalStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: '135deg' }, { scaleX: interpolateEase(progress.value, [0.525, 0.59], [0, 1]) }],
  }));
  const zBottomStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: interpolateEase(progress.value, [0.55, 0.625], [0, 1]) }],
  }));

  const nameRowStyle = useAnimatedStyle(() => ({
    opacity: interpolateEase(progress.value, [0.625, 0.75], [0, 1]),
  }));

  const sloganLetters = useMemo(() => Array.from(slogan), [slogan]);

  const exitStyle = useAnimatedStyle(() => {
    const fade = interpolateEase(progress.value, [0.875, 1], [0, 1]);
    return { opacity: (1 - fade) * skipFade.value, transform: [{ scale: 1 + fade * 0.05 + (1 - skipFade.value) * 0.02 }] };
  });

  const diskSize = width * 1.6;
  const stageTop = centerY - radius;

  if (!accessibilityChecked) return null;

  return (
    <View pointerEvents="box-none" style={styles.container}>
      <StatusBar style="light" />
      <Animated.View pointerEvents="none" style={[styles.backdrop, exitStyle]}>
        <Animated.View
          style={[
            styles.largeDisk,
            { width: diskSize, height: diskSize, borderRadius: diskSize / 2, left: (width - diskSize) / 2, top: centerY - diskSize / 2 },
            diskStyle,
          ]}
        />
        <Animated.View style={[styles.logoGroup, groupShift, { top: stageTop, width, height: ringSize + fontSize * 2.35 }]}>
          <View style={[styles.logoStage, { width: ringSize, height: ringSize, left: (width - ringSize) / 2 }]}>
            <Animated.View style={[styles.openingLine, { width: ringSize * 2.65 }, lineStyle]} />
            <Animated.View style={[styles.ring, { width: ringSize, height: ringSize, borderRadius: ringSize / 2, borderWidth: Math.max(1.5, unit * 0.005) }, ringStyle]} />
            <Animated.View style={[styles.octagon, { width: ringSize * 0.69, height: ringSize * 0.69 }, octagonStyle]} />
            {PARTICLES.map((index) => <Particle key={index} index={index} progress={progress} radius={radius} />)}
            <Animated.View style={[styles.lightSweep, { width: ringSize * 0.7, height: ringSize * 0.7, borderRadius: ringSize }, sweepStyle]} />
            <View style={[styles.zMark, { width: ringSize * 0.54, height: ringSize * 0.54 }]}>
              <Animated.View style={[styles.zStroke, styles.zTop, { width: ringSize * 0.43, height: Math.max(2, unit * 0.007) }, zTopStyle]} />
              <Animated.View style={[styles.zStroke, styles.zDiagonal, { width: ringSize * 0.61, height: Math.max(2, unit * 0.007) }, zDiagonalStyle]} />
              <Animated.View style={[styles.zStroke, styles.zBottom, { width: ringSize * 0.43, height: Math.max(2, unit * 0.007) }, zBottomStyle]} />
            </View>
          </View>
          <Animated.View style={[styles.nameRow, { top: ringSize + unit * 0.045, width }, nameRowStyle]}>
            {letters.map((letter, index) => (
              <AnimatedLetter key={`${letter}-${index}`} letter={letter} index={index} progress={progress} fontSize={fontSize} />
            ))}
          </Animated.View>
          <View style={[styles.tagline, { top: ringSize + unit * 0.045 + fontSize * 1.25 }]}>
            {sloganLetters.map((letter, index) => (
              <AnimatedSloganLetter key={index} letter={letter} index={index} count={sloganLetters.length} progress={progress} fontSize={taglineSize} />
            ))}
          </View>
        </Animated.View>
      </Animated.View>

      <Animated.View style={[styles.skipLayer, exitStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Skip intro animation"
        onPress={skip}
        style={[styles.skip, { top: insets.top + 10 }]}
      >
        <Text style={styles.skipText}>Skip</Text>
      </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 1000 },
  backdrop: { ...StyleSheet.absoluteFill, overflow: 'hidden', backgroundColor: '#07080D', alignItems: 'center' },
  largeDisk: { position: 'absolute', backgroundColor: '#1F3535', shadowColor: '#6EE7D0', shadowOpacity: 0.16, shadowRadius: 44, elevation: 2 },
  logoGroup: { position: 'absolute', alignItems: 'center' },
  logoStage: { position: 'absolute', top: 0, alignItems: 'center', justifyContent: 'center' },
  openingLine: { position: 'absolute', height: 1.5, borderRadius: 99, backgroundColor: '#6EE7D0', shadowColor: '#6EE7D0', shadowOpacity: 0.65, shadowRadius: 10 },
  ring: { position: 'absolute', borderWidth: 2, borderColor: '#6EE7D0', backgroundColor: 'rgba(110,231,208,0.055)', shadowColor: '#6EE7D0', shadowOpacity: 0.62, shadowRadius: 20, elevation: 8 },
  octagon: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(110,231,208,0.72)', borderRadius: 7, backgroundColor: 'rgba(110,231,208,0.035)' },
  particle: { position: 'absolute', backgroundColor: '#EAF2FF', shadowColor: '#EAF2FF', shadowOpacity: 0.8, shadowRadius: 5, elevation: 4 },
  lightSweep: { position: 'absolute', backgroundColor: 'rgba(234,242,255,0.2)', shadowColor: '#EAF2FF', shadowOpacity: 0.4, shadowRadius: 20 },
  zMark: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  zStroke: { position: 'absolute', borderRadius: 99, backgroundColor: '#EAF2FF', shadowColor: '#6EE7D0', shadowOpacity: 0.95, shadowRadius: 9, elevation: 5 },
  zTop: { top: '18%', left: '10%' },
  zDiagonal: { },
  zBottom: { bottom: '18%', right: '10%' },
  nameRow: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  appLetter: { color: '#EAF2FF', fontWeight: '800', letterSpacing: 0.25, includeFontPadding: false },
  tagline: { position: 'absolute', width: '100%', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  sloganLetter: { color: '#9AA7BD', fontWeight: '500', letterSpacing: 0 },
  skipLayer: { ...StyleSheet.absoluteFill, zIndex: 2 },
  skip: { position: 'absolute', right: 16, minHeight: 34, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(154,167,189,0.55)', backgroundColor: 'rgba(7,8,13,0.35)' },
  skipText: { color: '#9AA7BD', fontSize: 13, fontWeight: '600' },
});
