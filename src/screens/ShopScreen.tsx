import { LocalizedText } from '../i18n/LocalizedText';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeContext';

interface Props { onBack: () => void; }

export default function ShopScreen({ onBack }: Props) {
  const { user } = useAuth();
  const { tokens } = useTheme();
  const c = tokens.colors;
  const styles = makeStyles(c);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Orqaga" style={styles.backButton} onPress={onBack}>
          <Ionicons name="arrow-back" size={22} color={c.text} />
        </Pressable>
        <View style={styles.headerTitleWrap}>
          <LocalizedText style={styles.eyebrow}>ZukkoLab</LocalizedText>
          <LocalizedText style={styles.title}>ZC SHOP</LocalizedText>
        </View>
        <View style={styles.balance}>
          <LocalizedText style={styles.balanceValue}>{Number(user?.zcBalance ?? 0).toLocaleString('en-US')}</LocalizedText>
          <LocalizedText style={styles.balanceLabel}>ZC</LocalizedText>
        </View>
      </View>
      <View style={styles.emptyState}>
        <View style={styles.emptyIcon}>
          <Ionicons name="storefront-outline" size={30} color={c.textMuted} />
        </View>
        <LocalizedText style={styles.emptyTitle}>Shop hozircha bo‘sh</LocalizedText>
      </View>
    </View>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['tokens']['colors']) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: 'transparent' },
    header: { minHeight: 68, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: c.border },
    backButton: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface },
    headerTitleWrap: { flex: 1 },
    eyebrow: { color: c.textMuted, fontSize: 9, fontWeight: '800', letterSpacing: 2 },
    title: { color: c.text, fontSize: 17, fontWeight: '900', letterSpacing: 1 },
    balance: { alignItems: 'flex-end' },
    balanceValue: { color: '#D9B65B', fontSize: 18, fontWeight: '900' },
    balanceLabel: { color: c.textMuted, fontSize: 10, fontWeight: '800' },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 70 },
    emptyIcon: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, marginBottom: 14 },
    emptyTitle: { color: c.textMuted, fontSize: 14, fontWeight: '700' },
  });
}
