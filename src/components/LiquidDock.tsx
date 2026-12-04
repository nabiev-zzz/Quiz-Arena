import { LocalizedText } from '../i18n/LocalizedText';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeContext';
import { getCommunityTokens } from '../theme/communityTokens';

export type LiquidDockItem = {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
};

type Props = {
  items: readonly LiquidDockItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  bottomInset: number;
};

const SPRING = { damping: 20, stiffness: 190, mass: 0.72 };

function DockItem({
  item,
  active,
  width,
  onPress,
  colors,
}: {
  item: LiquidDockItem;
  active: boolean;
  width: number;
  onPress: () => void;
  colors: ReturnType<typeof useTheme>['tokens']['colors'];
}) {
  const scale = useSharedValue(active ? 1.08 : 1);
  useEffect(() => {
    scale.value = withSpring(active ? 1.08 : 1, SPRING);
  }, [active, scale]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.item, { width }, pressed && styles.itemPressed]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={item.label}
      hitSlop={2}
    >
      <View style={styles.itemInner}>
        <Animated.View style={iconStyle}>
          <Ionicons
            name={active ? item.activeIcon : item.icon}
            size={24}
            color={active ? '#8BCBFF' : 'rgba(245,247,250,0.62)'}
          />
        </Animated.View>
        <LocalizedText
          numberOfLines={1}
          style={[
            styles.label,
            { color: active ? '#F5F7FA' : 'rgba(245,247,250,0.62)' },
            active && styles.activeLabel,
          ]}
        >
          {item.label}
        </LocalizedText>
      </View>
    </Pressable>
  );
}

export default function LiquidDock({
  items,
  activeKey,
  onSelect,
  bottomInset,
}: Props) {
  const { mode, isLiquidGlass, tokens } = useTheme();
  const palette = getCommunityTokens(mode, isLiquidGlass).notifications;
  const [dockWidth, setDockWidth] = useState(0);
  const indicatorX = useSharedValue(0);
  const itemWidth = items.length > 0 ? dockWidth / items.length : 0;
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeKey));

  useEffect(() => {
    if (itemWidth > 0) {
      indicatorX.value = withSpring(activeIndex * itemWidth, SPRING);
    }
  }, [activeIndex, indicatorX, itemWidth]);

  const indicatorStyle = useAnimatedStyle(() => ({
    width: Math.max(0, itemWidth - 8),
    transform: [{ translateX: indicatorX.value }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    setDockWidth(event.nativeEvent.layout.width);
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.position, { bottom: Math.max(bottomInset, 8) }]}
    >
      <View
        onLayout={handleLayout}
        style={[
          styles.dock,
          {
            borderColor: palette.colors.cardBorder,
            backgroundColor: Platform.OS === 'android'
              ? 'rgba(8,25,44,0.94)'
              : 'rgba(8,25,44,0.90)',
            shadowColor: '#000000',
            shadowOpacity: 0.20,
            shadowRadius: 18,
            shadowOffset: { width: 0, height: 8 },
            elevation: 9,
          },
        ]}
      >
        {isLiquidGlass && Platform.OS !== 'android' ? (
          <BlurView
            pointerEvents="none"
            intensity={52}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.liquidPill,
            {
              backgroundColor: 'rgba(139,203,255,0.14)',
              borderColor: 'rgba(139,203,255,0.22)',
            },
            indicatorStyle,
          ]}
        />
        <View style={styles.itemsRow}>
          {items.map((item) => (
            <DockItem
              key={item.id}
              item={item}
              active={item.id === activeKey}
              width={itemWidth}
              onPress={() => onSelect(item.id)}
              colors={tokens.colors}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  position: {
    position: Platform.OS === 'web' ? ('fixed' as any) : 'absolute',
    left: 16,
    right: 16,
    zIndex: 100,
  },
  dock: {
    height: 68,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  itemsRow: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 2,
  },
  liquidPill: {
    position: 'absolute',
    top: 5,
    bottom: 5,
    left: 4,
    borderRadius: 20,
    borderWidth: 1,
    zIndex: 1,
  },
  item: {
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    minHeight: 44,
  },
  itemPressed: { opacity: 0.84, transform: [{ scale: 0.95 }] },
  itemInner: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    gap: 4,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  activeLabel: {
    fontWeight: '800',
  },
});
