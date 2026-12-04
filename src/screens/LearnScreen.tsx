import { LocalizedText, LocalizedTextInput } from '../i18n/LocalizedText';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Animated, { FadeInDown, FadeOutUp, LinearTransition, interpolate, useAnimatedStyle, useAnimatedScrollHandler, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { StyleSheet, View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { AppBackground, AppText, GlassCard, GlassIconButton, IconTile, Pill, SectionHeader } from '../components/ui/DesignSystem';
import { subjects } from '../data/subjects';
import type { Subject, Topic } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { getLearningHistory, getLearningHistoryItem, type LearningHistorySummary } from '../services/learningService';
import { exportLearningAttempt, exportLearningNotePdf, TEST_EXPORT_FORMATS, type TestExportFormat } from '../services/testExportService';
import { useAuth } from '../context/AuthContext';
import { getLearningStats, type LearningStats } from '../services/learningService';
import { getPremiumStatus } from '../services/subscriptionService';
import { shareStatisticsPdf } from '../services/statisticsReportService';
import { Share } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getLearningNotes, type LearningNoteRecord } from '../services/learningService';
import { generatePersonalLearningPlan, getLearningPlans, getDueLearningReviews, completeLearningPlanTask, type LearningPlan, type LearningReview } from '../services/learningService';

interface LearnScreenProps {
  initialSubject?: Subject | null;
  onTopicSelect?: (subject: Subject, topic: Topic) => void;
  onTopicResume?: (subjectId: string, topicId: string) => void;
  onAuthRequired?: (action: () => void) => void;
  dockStretch?: SharedValue<number>;
}

const normalize = (value: string) => value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();

type TopicGroup = { id: string; title: string; topics: Topic[]; grouped: boolean };
const normalizeTopicText = (value: string) => value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();

function buildTopicGroups(topics: Topic[]): TopicGroup[] {
  if (!topics.length) return [];
  // Bir xil ID takror kelsa, birinchi asl server obyektini saqlaymiz.
  const uniqueById = new Map<string, Topic>();
  topics.forEach((topic) => { if (!uniqueById.has(String(topic.id))) uniqueById.set(String(topic.id), topic); });
  const uniqueTopics = Array.from(uniqueById.values());
  const parsed = uniqueTopics.map((topic) => {
    const match = topic.name.match(/\s+(—|–|-)\s+/);
    if (!match || match.index === undefined) {
      const malformed = /\s+[—–-]\s*$/.test(topic.name) || /^\s*[—–-]\s+/.test(topic.name);
      return { topic, section: null as string | null, malformed };
    }
    const section = topic.name.slice(0, match.index).trim().replace(/\s+/g, ' ');
    const lesson = topic.name.slice(match.index + match[0].length).trim();
    if (!section || !lesson) return { topic, section: null as string | null, malformed: true };
    return { topic, section, malformed: false };
  });
  const parseableCount = parsed.filter((entry) => entry.section !== null).length;
  const groupedFormat = parseableCount >= Math.max(2, Math.ceil(uniqueTopics.length * 0.6));
  if (!groupedFormat) {
    const flatGroups = uniqueTopics.map((topic) => ({ id: 'topic:' + topic.id, title: topic.name, topics: [topic], grouped: false }));
    if (__DEV__) console.info('[ZukkoLab topic audit]', { total: uniqueTopics.length, groups: flatGroups.length, groupCounts: flatGroups.map((group) => ({ title: group.title, count: group.topics.length })), otherCount: 0, groupedTotal: flatGroups.length, uniqueIds: new Set(uniqueTopics.map((topic) => String(topic.id))).size });
    return flatGroups;
  }

  const groups: TopicGroup[] = [];
  const groupMap = new Map<string, TopicGroup>();
  let basicsGroup: TopicGroup | null = null;
  let otherGroup: TopicGroup | null = null;
  parsed.forEach(({ topic, section, malformed }) => {
    if (!section) {
      if (malformed) {
        if (!otherGroup) {
          otherGroup = { id: 'section:other', title: 'Boshqa mavzular', topics: [], grouped: true };
          groups.push(otherGroup);
        }
        otherGroup.topics.push(topic);
        return;
      }
      // Tire ishlatilmagan odatiy sarlavhalar "Asosiy mavzular"ga tushadi.
      if (!basicsGroup) {
        basicsGroup = { id: 'section:basics', title: 'Asosiy mavzular', topics: [], grouped: true };
        groups.push(basicsGroup);
      }
      basicsGroup.topics.push(topic);
      return;
    }
    const key = section.toLocaleLowerCase();
    let group = groupMap.get(key);
    if (!group) {
      group = { id: 'section:' + key, title: section, topics: [], grouped: true };
      groupMap.set(key, group);
      groups.push(group);
    }
    group.topics.push(topic);
  });

  // Audit kafolati: parse natijasiga tushmagan har qanday obyekt yo‘qolmaydi.
  const groupedIds = new Set(groups.flatMap((group) => group.topics.map((topic) => String(topic.id))));
  const unassigned = uniqueTopics.filter((topic) => !groupedIds.has(String(topic.id)));
  if (unassigned.length) {
    otherGroup = { id: 'section:other', title: 'Boshqa mavzular', topics: unassigned, grouped: true };
    groups.push(otherGroup);
  }
  if (__DEV__) {
    const groupedTotal = groups.reduce((sum, group) => sum + group.topics.length, 0);
    console.info('[ZukkoLab topic audit]', {
      total: uniqueTopics.length,
      groups: groups.length,
      groupCounts: groups.map((group) => ({ title: group.title, count: group.topics.length })),
      otherCount: otherGroup?.topics.length ?? 0,
      groupedTotal,
      uniqueIds: new Set(uniqueTopics.map((topic) => String(topic.id))).size,
    });
  }
  return groups;
}

const lessonIcon = (name: string): keyof typeof Ionicons.glyphMap => {
  const value = normalizeTopicText(name);
  if (value.includes('qoidalar') || value.includes('formula')) return 'calculator-outline';
  if (value.includes('misollar') || value.includes('yechim')) return 'pencil-outline';
  if (value.includes('mashq')) return 'barbell-outline';
  if (value.includes('murakkab') || value.includes('topshiriq')) return 'flame-outline';
  return 'book-outline';
};

function TopicTitle({ value, query, accent }: { value: string; query: string; accent: string }) {
  if (!query) return <AppText style={detailStyles.topicName}>{value}</AppText>;
  const index = value.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (index < 0) return <AppText style={detailStyles.topicName}>{value}</AppText>;
  return (
    <AppText style={detailStyles.topicName}>
      {value.slice(0, index)}<AppText style={[detailStyles.topicName, { color: accent }]}>{value.slice(index, index + query.length)}</AppText>{value.slice(index + query.length)}
    </AppText>
  );
}

function getTopicLessonName(name: string): string {
  const match = name.match(/\s+(—|–|-)\s+/);
  return match && match.index !== undefined
    ? name.slice(match.index + match[0].length).trim()
    : name;
}

const TopicGroupCard = React.memo(function TopicGroupCard({
  group, index, expanded, onToggle, onTopicSelect, subject, query, accent,
}: {
  group: TopicGroup; index: number; expanded: boolean; onToggle: (id: string) => void;
  onTopicSelect?: (subject: Subject, topic: Topic) => void; subject: Subject; query: string; accent: string;
}) {
  const rotation = useSharedValue(expanded ? 180 : 0);
  useEffect(() => { rotation.value = withTiming(expanded ? 180 : 0, { duration: 180 }); }, [expanded, rotation]);
  const chevronStyle = useAnimatedStyle(() => ({ transform: [{ rotate: rotation.value + 'deg' }] }));
  const rows = group.topics.map((topic, rowIndex) => {
    const lessonName = getTopicLessonName(topic.name);
    const row = (
      <View style={detailStyles.lessonRow}>
        <IconTile icon={lessonIcon(lessonName)} color={accent} size="XS" />
        <View style={detailStyles.lessonCopy}><TopicTitle value={lessonName} query={query} accent={accent} /></View>
        <Ionicons name="chevron-forward" size={15} color="rgba(255,255,255,0.42)" />
      </View>
    );
    return (
      <Animated.View key={String(topic.id)} entering={FadeInDown.delay(Math.min(rowIndex, 8) * 20).duration(180)}>
        <Pressable onPress={() => onTopicSelect?.(subject, topic)} accessibilityRole="button" accessibilityLabel={topic.name} style={({ pressed }) => [detailStyles.lessonPressable, pressed && detailStyles.pressed]}>
          {row}
        </Pressable>
      </Animated.View>
    );
  });

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 7) * 35).duration(240)} style={{ marginHorizontal: 16, marginBottom: 10 }}>
      {group.grouped ? (
        <GlassCard radius={22} padding={13}>
          <Pressable onPress={() => onToggle(group.id)} accessibilityRole="button" accessibilityLabel={group.title + (expanded ? ', yoyilgan' : ', yig‘ilgan')} accessibilityState={{ expanded }} style={({ pressed }) => [pressed && detailStyles.pressed]}>
            <View style={detailStyles.groupHeader}>
              <View style={[detailStyles.groupNumber, { backgroundColor: accent + '26' }]}><AppText style={[detailStyles.groupNumberText, { color: accent }]}>{String(index + 1).padStart(2, '0')}</AppText></View>
              <View style={detailStyles.groupCopy}>
                <AppText style={detailStyles.groupTitle} numberOfLines={2}>{group.title}</AppText>
                <AppText variant="tertiary" style={detailStyles.groupSubtitle}>{group.topics.length} ta dars</AppText>
              </View>
              <Animated.View style={chevronStyle}><Ionicons name="chevron-down" size={17} color="rgba(255,255,255,0.65)" /></Animated.View>
            </View>
          </Pressable>
          {expanded ? (
            <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOutUp.duration(130)} layout={LinearTransition.duration(230)} style={detailStyles.lessonList}>
              {rows}
            </Animated.View>
          ) : null}
        </GlassCard>
      ) : (
        <GlassCard radius={18} padding={11}>
          {group.topics.map((topic) => (
            <Pressable key={String(topic.id)} onPress={() => onTopicSelect?.(subject, topic)} accessibilityRole="button" accessibilityLabel={topic.name} style={({ pressed }) => [detailStyles.lessonPressable, pressed && detailStyles.pressed]}>
              <View style={detailStyles.lessonRow}>
                <IconTile icon="book-outline" color={accent} size="XS" />
                <View style={detailStyles.lessonCopy}><TopicTitle value={topic.name} query={query} accent={accent} /></View>
                <Ionicons name="chevron-forward" size={15} color="rgba(255,255,255,0.42)" />
              </View>
            </Pressable>
          ))}
        </GlassCard>
      )}
    </Animated.View>
  );
});

const detailStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  topBar: { minHeight: 58, position: 'relative', overflow: 'visible', backgroundColor: 'transparent', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 4 },
  stickyIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  stickyTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  stickyCopy: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
  stickySearch: { position: 'absolute', top: 58, left: 0, right: 0, zIndex: 5, overflow: 'hidden', backgroundColor: 'rgba(10,28,48,0.82)', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(205,228,250,0.12)' },
  stickySearchInner: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 8 },
  heroWrap: { paddingHorizontal: 16, paddingTop: 8 },
  hero: { flexDirection: 'column', gap: 10, padding: 14, borderRadius: 24, marginBottom: 0 },
  heroMain: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroStats: { width: '100%', paddingTop: 2 },
  heroIcon: { width: 58, height: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  heroIconText: { fontSize: 30, fontWeight: '800' },
  heroCopy: { flex: 1, minWidth: 0 },
  eyebrow: { fontSize: 11, lineHeight: 15, letterSpacing: 0.6, fontWeight: '800', marginBottom: 3 },
  heroTitle: { fontSize: 28, lineHeight: 33, fontWeight: '800', letterSpacing: -0.6 },
  heroDescription: { fontSize: 13, lineHeight: 18, marginTop: 3 },
  stats: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2, marginBottom: 12 },
  searchWrap: { paddingHorizontal: 16, marginBottom: 4, marginTop: 16 },
  search: { minHeight: 50, borderRadius: 18, borderWidth: 1, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,255,255,0.075)' },
  searchInput: { flex: 1, minWidth: 0, color: '#FFFFFF', fontSize: 14, paddingVertical: 11 },
  section: { paddingHorizontal: 16, marginTop: 24, marginBottom: 12 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  groupHeader: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10 },
  groupNumber: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  groupNumberText: { fontSize: 12, fontWeight: '900' },
  groupCopy: { flex: 1, minWidth: 0 },
  groupTitle: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  groupSubtitle: { fontSize: 12, lineHeight: 15, marginTop: 2 },
  lessonList: { marginTop: 10, paddingLeft: 0, gap: 6 },
  lessonPressable: { minHeight: 56, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 15, backgroundColor: 'rgba(22,48,76,0.58)', borderWidth: 1, borderColor: 'rgba(205,228,250,0.12)' },
  lessonRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 7, paddingRight: 3 },
  lessonCopy: { flex: 1, minWidth: 0 },
  topicName: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  flatTopic: { marginBottom: 9 },
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  empty: { paddingHorizontal: 20, paddingVertical: 28, alignItems: 'center', gap: 8 },
  listContent: { paddingBottom: 190 },
  heroCollapse: { overflow: 'hidden' },
});
  lessonPressable: { minHeight: 52, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.10)' },
  lessonRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5, paddingRight: 4 },
  lessonCopy: { flex: 1, minWidth: 0 },
  topicName: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  flatTopic: { marginBottom: 9 },
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  empty: { paddingHorizontal: 20, paddingVertical: 28, alignItems: 'center', gap: 8 },
  listContent: { paddingBottom: 190 },
  heroCollapse: { overflow: 'hidden' },
});


export default function LearnScreen({ initialSubject, onTopicSelect, onTopicResume, onAuthRequired, dockStretch }: LearnScreenProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const colors = tokens.colors;
  const styles = makeStyles(colors);
  const lastDockScrollY = useSharedValue(0);
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(initialSubject ?? null);
  const [activeSection, setActiveSection] = useState<'subjects' | 'my-learning' | 'statistics'>('subjects');
  const [learningStats, setLearningStats] = useState<LearningStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [history, setHistory] = useState<LearningHistorySummary[]>([]);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [topicTutorHistoryExpanded, setTopicTutorHistoryExpanded] = useState(false);
  const [historyExportKey, setHistoryExportKey] = useState<string | null>(null);
  const [historyExportError, setHistoryExportError] = useState('');
  const [statsExporting, setStatsExporting] = useState(false);
  const [statsExportError, setStatsExportError] = useState('');
  const [plans, setPlans] = useState<LearningPlan[]>([]);
  const [dueReviews, setDueReviews] = useState<LearningReview[]>([]);
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState('');
  const [savedNotes, setSavedNotes] = useState<LearningNoteRecord[]>([]);
  const [detailQuery, setDetailQuery] = useState('');
  const [debouncedDetailQuery, setDebouncedDetailQuery] = useState('');
  const [focusedSearch, setFocusedSearch] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const detailScrollY = useSharedValue(0);
  const detailHeaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(detailScrollY.value, [0, 105], [1, 0.12], 'clamp'),
    transform: [{ scale: interpolate(detailScrollY.value, [0, 105], [1, 0.92], 'clamp') }],
    height: interpolate(detailScrollY.value, [0, 120], [176, 0], 'clamp'),
  }));
  const stickyIdentityStyle = useAnimatedStyle(() => ({
    opacity: interpolate(detailScrollY.value, [35, 105], [0, 1], 'clamp'),
    transform: [{ translateY: interpolate(detailScrollY.value, [35, 105], [7, 0], 'clamp') }],
  }));
  const stickySearchStyle = useAnimatedStyle(() => ({
    height: interpolate(detailScrollY.value, [70, 118], [0, 66], 'clamp'),
    opacity: interpolate(detailScrollY.value, [70, 112], [0, 1], 'clamp'),
  }));
  const detailScrollHandler = useAnimatedScrollHandler({ onScroll: (event) => { detailScrollY.value = event.contentOffset.y; } });
  useEffect(() => {
    const handle = setTimeout(() => setDebouncedDetailQuery(detailQuery.trim()), 150);
    return () => clearTimeout(handle);
  }, [detailQuery]);


  const dockScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      if (!dockStretch) return;
      const nextY = event.contentOffset.y;
      const delta = nextY - lastDockScrollY.value;
      lastDockScrollY.value = nextY;
      dockStretch.value = withSpring(Math.max(-1, Math.min(1, delta / 30)), { damping: 11, stiffness: 160, mass: 0.7 });
    },
    onEndDrag: () => { if (dockStretch) dockStretch.value = withSpring(0, { damping: 11, stiffness: 160, mass: 0.7 }); },
    onMomentumEnd: () => { if (dockStretch) dockStretch.value = withSpring(0, { damping: 11, stiffness: 160, mass: 0.7 }); },
  });

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.allSettled([getLearningHistory(), getLearningPlans(), getDueLearningReviews(), getLearningNotes()]).then((results) => {
      if (!active) return;
      if (results[0].status === 'fulfilled') setHistory(results[0].value);
      if (results[1].status === 'fulfilled') setPlans(results[1].value);
      if (results[2].status === 'fulfilled') setDueReviews(results[2].value);
      if (results[3].status === 'fulfilled') setSavedNotes(results[3].value);
    });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (activeSection !== 'statistics') return;
    let active = true;
    setStatsLoading(true);
    getLearningStats().then((result) => { if (active) setLearningStats(result); })
      .catch(() => { if (active) setLearningStats(null); })
      .finally(() => { if (active) setStatsLoading(false); });
    return () => { active = false; };
  }, [activeSection]);

  const buildPersonalPlan = async () => {
    if (planBusy) return;
    setPlanBusy(true); setPlanError('');
    try {
      const plan = await generatePersonalLearningPlan(30);
      setPlans((previous) => [plan, ...previous]);
    } catch (failure) { setPlanError(failure instanceof Error ? failure.message : 'Reja tuzilmadi.'); }
    finally { setPlanBusy(false); }
  };

  const finishPlanTask = async (planId: string, taskId: string) => {
    try { const updated = await completeLearningPlanTask(planId, taskId); setPlans((previous) => previous.map((item) => item.id === updated.id ? updated : item)); }
    catch (failure) { setPlanError(failure instanceof Error ? failure.message : 'Vazifa saqlanmadi.'); }
  };

  const exportHistoryItem = async (attemptId: string, format: TestExportFormat) => {
    const key = `${attemptId}:${format}`;
    if (historyExportKey) return;
    setHistoryExportKey(key);
    setHistoryExportError('');
    try {
      const attempt = await getLearningHistoryItem(attemptId);
      await exportLearningAttempt(attempt, format);
    } catch (failure) {
      setHistoryExportError(failure instanceof Error ? failure.message : 'Eksport qilishda xatolik yuz berdi.');
    } finally {
      setHistoryExportKey(null);
    }
  };

  const exportStatistics = async () => {
    if (statsExporting) return;
    setStatsExporting(true);
    setStatsExportError('');
    try {
      const [learningResult, premiumResult] = await Promise.allSettled([
        getLearningStats(),
        getPremiumStatus(),
      ]);
      if (learningResult.status !== 'fulfilled') {
        throw learningResult.reason instanceof Error
          ? learningResult.reason
          : new Error('Ta’lim statistikasini yuklab bo‘lmadi.');
      }
      await shareStatisticsPdf({
        user: {
          displayName: user?.displayName,
          username: user?.username,
          level: user?.level,
          xp: user?.xp,
          rankPoints: user?.rankPoints,
        },
        learning: learningResult.value,
        battle: null,
        tier: premiumResult.status === 'fulfilled' ? premiumResult.value.tier : 'free',
      });
    } catch (failure) {
      setStatsExportError(failure instanceof Error ? failure.message : 'PDF eksport qilishda xatolik yuz berdi.');
    } finally {
      setStatsExporting(false);
    }
  };
  const filteredSubjects = useMemo(() => {
    const query = normalize(searchQuery);
    return query ? subjects.filter((subject) => normalize(subject.name + ' ' + subject.description).includes(query)) : subjects;
  }, [searchQuery]);

  const topicGroups = useMemo(() => buildTopicGroups(selectedSubject?.topics ?? []), [selectedSubject]);
  const visibleTopicGroups = useMemo(() => {
    const query = normalizeTopicText(debouncedDetailQuery);
    return topicGroups.map((group) => ({
      ...group,
      topics: query ? group.topics.filter((topic) => normalizeTopicText(topic.name + ' ' + topic.description).includes(query)) : group.topics,
    })).filter((group) => group.topics.length > 0);
  }, [topicGroups, debouncedDetailQuery]);
  useEffect(() => {
    if (!selectedSubject) return;
    setExpandedGroups(new Set(topicGroups.map((group) => group.id)));
    setDetailQuery('');
    setDebouncedDetailQuery('');
    detailScrollY.value = 0;
  }, [selectedSubject?.id]);
  const toggleGroup = useCallback((id: string) => {
    setExpandedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);


 if (selectedSubject) {
    const accent = selectedSubject.color || '#8BCBFF';
    const filteredCount = visibleTopicGroups.reduce((sum, group) => sum + group.topics.length, 0);
    const totalTopicCount = topicGroups.reduce((sum, group) => sum + group.topics.length, 0);
    const allExpanded = visibleTopicGroups.length > 0 && visibleTopicGroups.every((group) => expandedGroups.has(group.id));
    const toggleAllGroups = () => setExpandedGroups(allExpanded ? new Set() : new Set(topicGroups.map((group) => group.id)));
    const renderDetailSearch = () => (
      <View style={[detailStyles.search, focusedSearch && { borderColor: accent, shadowColor: accent, shadowOpacity: 0.22, shadowRadius: 9, elevation: 2 }, { borderColor: focusedSearch ? accent : 'rgba(205,228,250,0.16)' }]}>
        <Ionicons name="search-outline" size={19} color="rgba(255,255,255,0.62)" />
        <LocalizedTextInput
          value={detailQuery}
          onChangeText={setDetailQuery}
          placeholder="Mavzularni qidiring..."
          placeholderTextColor="rgba(255,255,255,0.48)"
          style={detailStyles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
          onFocus={() => setFocusedSearch(true)}
          onBlur={() => setFocusedSearch(false)}
          accessibilityLabel="Mavzularni qidiring"
        />
        {detailQuery.length > 0 ? (
          <Pressable onPress={() => setDetailQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Qidiruvni tozalash" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close-circle" size={19} color="rgba(255,255,255,0.68)" />
          </Pressable>
        ) : null}
      </View>
    );
    const detailHeader = (
      <View>
        <Animated.View style={[detailStyles.heroCollapse, detailHeaderStyle]}>
          <Animated.View entering={FadeInDown.duration(260)} style={detailStyles.heroWrap}>
            <GlassCard radius={24} padding={14} style={detailStyles.hero}>
              <View style={detailStyles.heroMain}>
                <View style={[detailStyles.heroIcon, { backgroundColor: accent + '26' }]}>
                  <AppText style={[detailStyles.heroIconText, { color: accent }]}>{selectedSubject.icon}</AppText>
                </View>
                <View style={detailStyles.heroCopy}>
                  <AppText variant="secondary" style={[detailStyles.eyebrow, { color: accent }]}>ZukkoLab / FANLAR</AppText>
                  <AppText style={detailStyles.heroTitle}>{selectedSubject.name}</AppText>
                  <AppText variant="secondary" style={detailStyles.heroDescription} numberOfLines={2}>{selectedSubject.description}</AppText>
                </View>
              </View>
              <View style={detailStyles.heroStats}><Pill label={totalTopicCount + ' ta mavzu'} /></View>
            </GlassCard>
          </Animated.View>
        </Animated.View>
        <View style={detailStyles.searchWrap}>{renderDetailSearch()}</View>
        <View style={detailStyles.section}>
          {debouncedDetailQuery ? (
            <View style={detailStyles.sectionHeaderRow}>
              <SectionHeader title="BARCHA MAVZULAR" style={{ flex: 1, marginBottom: 0 }} />
              <Pill label={filteredCount + ' ta topildi'} />
            </View>
          ) : (
            <SectionHeader
              title="BARCHA MAVZULAR"
              actionLabel={allExpanded ? 'Hammasini yig‘ish' : 'Hammasini yoyish'}
              onAction={toggleAllGroups}
              actionColor={accent}
            />
          )}
        </View>
      </View>
    );
    return (
      <View style={detailStyles.root}>
        <AppBackground style={StyleSheet.absoluteFill}><></></AppBackground>
        <View style={detailStyles.topBar}>
          <GlassIconButton icon="chevron-back" onPress={() => { setSelectedSubject(null); setSearchQuery(''); setDetailQuery(''); }} accessibilityLabel="Barcha fanlar" />
          <AppText variant="secondary" style={{ fontSize: 13, fontWeight: '600' }}>Barcha fanlar</AppText>
          <Animated.View style={[detailStyles.stickyCopy, stickyIdentityStyle]} pointerEvents="none">
            <View style={[detailStyles.stickyIcon, { backgroundColor: accent + '26' }]}><AppText style={{ color: accent, fontSize: 17, fontWeight: '800' }}>{selectedSubject.icon}</AppText></View>
            <AppText style={detailStyles.stickyTitle} numberOfLines={1}>{selectedSubject.name}</AppText>
          </Animated.View>
        </View>
        <Animated.View style={[detailStyles.stickySearch, stickySearchStyle]} pointerEvents="box-none">
          <BlurView intensity={48} tint="dark" style={StyleSheet.absoluteFill} pointerEvents="none" />
          <View style={detailStyles.stickySearchInner}>{renderDetailSearch()}</View>
        </Animated.View>
        <Animated.FlatList
          key={selectedSubject.id}
          data={visibleTopicGroups}
          keyExtractor={(group) => group.id}
          renderItem={({ item, index }) => (
            <TopicGroupCard
              group={item}
              index={index}
              expanded={!!debouncedDetailQuery || expandedGroups.has(item.id)}
              onToggle={toggleGroup}
              onTopicSelect={onTopicSelect}
              subject={selectedSubject}
              query={debouncedDetailQuery}
              accent={accent}
            />
          )}
          ListHeaderComponent={detailHeader}
          ListEmptyComponent={(
            <View style={detailStyles.empty}>
              <Ionicons name={totalTopicCount ? "search-outline" : "book-outline"} size={25} color="rgba(255,255,255,0.48)" />
              <AppText variant="secondary">{totalTopicCount ? 'Hech narsa topilmadi' : 'Hozircha mavzular yo‘q'}</AppText>
            </View>
          )}
          contentContainerStyle={detailStyles.listContent}
          onScroll={detailScrollHandler}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
        />
      </View>
    );
  }

  return (
    <Animated.ScrollView onScroll={dockScrollHandler} scrollEventThrottle={16} style={styles.container} contentContainerStyle={[styles.content, { paddingBottom: 112 + insets.bottom }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {(
        <>
          {activeSection === 'subjects' && (
            <View style={[styles.searchBox, styles.searchBoxBleed]}>
              <Ionicons name="search-outline" size={19} color={colors.textMuted} />
              <LocalizedTextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Fanlarni qidiring..." placeholderTextColor={colors.textMuted} style={styles.searchInput} returnKeyType="search" autoCorrect={false} />
              {searchQuery.length > 0 && <Pressable onPress={() => setSearchQuery('')} hitSlop={10}><Ionicons name="close-circle" size={18} color={colors.textMuted} /></Pressable>}
            </View>
          )}
          <View style={styles.sectionTabs}>
            {([
              { key: 'subjects', label: 'Fanlar', icon: 'library-outline' },
              { key: 'my-learning', label: 'Mening ta’lim', icon: 'school-outline' },
              { key: 'statistics', label: 'Statistika', icon: 'stats-chart-outline' },
            ] as const).map((tab) => (
              <Pressable key={tab.key} onPress={() => {
                const selectSection = () => { setSelectedSubject(null); setSearchQuery(''); setActiveSection(tab.key); };
                if (tab.key === 'subjects' || user) selectSection();
                else onAuthRequired?.(selectSection);
              }} style={[styles.sectionTab, activeSection === tab.key && styles.sectionTabActive]}>
                <Ionicons name={tab.icon} size={15} color={activeSection === tab.key ? '#FFFFFF' : colors.textMuted} />
                <LocalizedText numberOfLines={1} style={[styles.sectionTabText, activeSection === tab.key && styles.sectionTabTextActive]}>{tab.label}</LocalizedText>
              </Pressable>
            ))}
          </View>
          {activeSection === 'statistics' ? (
            <>
              <View style={styles.header}>
                <LocalizedText style={styles.eyebrow}>ZukkoLab  /  TA'LIM</LocalizedText>
                <LocalizedText style={[styles.title, { color: '#FFFFFF' }]}>Ta’lim statistikasi</LocalizedText>
                <LocalizedText style={styles.subtitle}>Faqat darslar va testlardagi natijalaringiz. Battle natijalari bu yerga qo‘shilmaydi.</LocalizedText>
              </View>
              {statsLoading ? <View style={styles.statsEmpty}><LocalizedText style={styles.historySubtitle}>Statistika yuklanmoqda...</LocalizedText></View> : learningStats ? (
                <>
                  <View style={styles.statsGrid}>
                    <View style={styles.statCard}><Ionicons name="book-outline" size={19} color="#A78BFA" /><LocalizedText style={styles.statValue}>{learningStats.completedLessons ?? learningStats.totalAttempts}</LocalizedText><LocalizedText style={styles.statLabel}>Tugallangan dars/test</LocalizedText></View>
                    <View style={styles.statCard}><Ionicons name="checkmark-done-outline" size={19} color="#4ADE80" /><LocalizedText style={styles.statValue}>{Math.round(Number(learningStats.accuracy) || 0)}%</LocalizedText><LocalizedText style={styles.statLabel}>To‘g‘ri javoblar</LocalizedText></View>
                    <View style={styles.statCard}><Ionicons name="help-circle-outline" size={19} color="#60A5FA" /><LocalizedText style={styles.statValue}>{learningStats.totalQuestions}</LocalizedText><LocalizedText style={styles.statLabel}>Jami savollar</LocalizedText></View>
                    <View style={styles.statCard}><Ionicons name="time-outline" size={19} color="#FBBF24" /><LocalizedText style={styles.statValue}>{learningStats.totalLearningMinutes ?? Math.round((learningStats.totalLessonDurationSeconds ?? 0) / 60)}</LocalizedText><LocalizedText style={styles.statLabel}>O‘qilgan daqiqa</LocalizedText></View>
                  </View>
                  <View style={styles.historyPanel}>
                    <LocalizedText style={styles.sectionTitle}>MAVZULI AI USTOZ TARIXI</LocalizedText>
                    <View style={styles.topicTutorSummary}>
                      <View style={styles.topicTutorChip}><LocalizedText style={styles.topicTutorChipValue}>{learningStats.topicTutorStats?.completedTopics ?? 0}</LocalizedText><LocalizedText style={styles.topicTutorChipLabel}>Yakunlangan</LocalizedText></View>
                      <View style={styles.topicTutorChip}><LocalizedText style={styles.topicTutorChipValue}>{learningStats.topicTutorStats?.startedTopics ?? 0}</LocalizedText><LocalizedText style={styles.topicTutorChipLabel}>Boshlangan</LocalizedText></View>
                      <View style={styles.topicTutorChip}><LocalizedText style={styles.topicTutorChipValue}>{learningStats.topicTutorStats?.totalMessages ?? 0}</LocalizedText><LocalizedText style={styles.topicTutorChipLabel}>Xabarlar</LocalizedText></View>
                    </View>
                    {learningStats.topicTutorStats?.topics?.length ? (
                      <>
                        {learningStats.topicTutorStats.topics.slice(0, topicTutorHistoryExpanded ? undefined : 3).map((item) => {
                          const hasTests = item.tests > 0 && item.totalQuestions > 0;
                          const accuracy = Math.round(Number(item.bestAccuracy) || 0);
                          const accuracyColor = accuracy < 50 ? '#FB7185' : accuracy < 80 ? '#FBBF24' : '#4ADE80';
                          return (
                            <View key={item.subjectId + ':' + item.topicId} style={styles.historyItem}>
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <LocalizedText style={styles.historyTitle}>{item.topicName}</LocalizedText>
                                <View style={styles.topicHistoryMeta}>
                                  <LocalizedText style={styles.historySubtitle}>{item.subjectName}</LocalizedText>
                                  <View style={[styles.statusBadge, item.status === 'completed' ? styles.statusBadgeDone : styles.statusBadgeActive]}>
                                    <LocalizedText style={[styles.statusBadgeText, { color: item.status === 'completed' ? '#75E0B5' : '#8BCBFF' }]}>{item.status === 'completed' ? 'Yakunlangan' : 'Davom etmoqda'}</LocalizedText>
                                  </View>
                                </View>
                                <LocalizedText style={styles.historySubtitle}>{hasTests ? String(item.tests) + ' ta test · ' + item.correctAnswers + '/' + item.totalQuestions + ' to‘g‘ri' : 'Hali test yechilmagan'}</LocalizedText>
                              </View>
                              {hasTests ? <LocalizedText style={[styles.historyAccuracy, { color: accuracyColor }]}>{accuracy}%</LocalizedText> : null}
                              {item.status === 'started' ? (
                                <Pressable
                                  style={styles.resumeTopicButton}
                                  onPress={() => onTopicResume?.(item.subjectId, item.topicId)}
                                  disabled={!onTopicResume}
                                  accessibilityRole="button"
                                  accessibilityLabel={item.subjectName + ', ' + item.topicName + ' darsini davom ettirish'}
                                >
                                  <Ionicons name="play" size={13} color="#FFFFFF" />
                                  <LocalizedText style={styles.resumeTopicButtonText}>Davom etish</LocalizedText>
                                </Pressable>
                              ) : null}
                            </View>
                          );
                        })}
                        {learningStats.topicTutorStats.topics.length > 3 ? (
                          <Pressable style={styles.showAllButton} onPress={() => setTopicTutorHistoryExpanded((value) => !value)}>
                            <LocalizedText style={styles.showAllButtonText}>{topicTutorHistoryExpanded ? 'Kamroq ko‘rsatish' : 'Hammasini ko‘rish'}</LocalizedText>
                            <Ionicons name={topicTutorHistoryExpanded ? 'chevron-up' : 'chevron-down'} size={15} color="#8BCBFF" />
                          </Pressable>
                        ) : null}
                      </>
                    ) : <LocalizedText style={styles.historySubtitle}>Hozircha mavzuli AI darsi boshlanmagan.</LocalizedText>}
                  </View>
                  <View style={styles.historyPanel}>
                    <LocalizedText style={styles.sectionTitle}>FANLAR BO‘YICHA NATIJALAR</LocalizedText>
                    {learningStats.subjectBreakdown.length ? learningStats.subjectBreakdown.map((item) => (
                      <View key={item.subjectId} style={styles.statsSubjectRow}>
                        <View style={styles.statsSubjectHeading}>
                          <LocalizedText style={styles.historyTitle}>{item.subjectName}</LocalizedText>
                          <LocalizedText style={[styles.historySubtitle, { color: (Number(item.accuracy) || 0) < 50 ? '#FB7185' : (Number(item.accuracy) || 0) < 80 ? '#FBBF24' : '#4ADE80' }]}>{Math.round(Number(item.accuracy) || 0)}% · {item.correctAnswers}/{item.totalQuestions} to‘g‘ri</LocalizedText>
                        </View>
                        <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.max(0, Math.min(100, Number(item.accuracy) || 0))}%`, backgroundColor: (Number(item.accuracy) || 0) < 50 ? '#FB7185' : (Number(item.accuracy) || 0) < 80 ? '#FBBF24' : '#4ADE80' }]} /></View>
                      </View>
                    )) : <LocalizedText style={styles.historySubtitle}>Hozircha fanlar bo‘yicha natijalar yo‘q.</LocalizedText>}
                  </View>
                  <View style={styles.historyPanel}>
                    <LocalizedText style={styles.sectionTitle}>SO‘NGGI NATIJALAR</LocalizedText>
                    {learningStats.recentAttempts.length ? learningStats.recentAttempts.slice(0, 8).map((item) => (
                      <View key={item.id} style={styles.historyItem}><View style={{ flex: 1 }}><LocalizedText style={styles.historyTitle}>{item.topicName}</LocalizedText><LocalizedText style={styles.historySubtitle}>{item.subjectName} · {item.correctAnswers}/{item.totalQuestions}</LocalizedText></View><LocalizedText style={[styles.historyAccuracy, { color: (Number(item.accuracy) || 0) < 50 ? '#FB7185' : (Number(item.accuracy) || 0) < 80 ? '#FBBF24' : '#4ADE80' }]}>{Math.round(Number(item.accuracy) || 0)}%</LocalizedText></View>
                    )) : <LocalizedText style={styles.historySubtitle}>Hozircha test topshirilmagan.</LocalizedText>}
                  </View>
                  <Pressable style={styles.statsExportButton} onPress={() => void exportStatistics()} disabled={statsExporting}>
                    <Ionicons name="document-text-outline" size={17} color="#FFFFFF" /><LocalizedText style={styles.statsExportButtonText}>{statsExporting ? 'PDF tayyorlanmoqda…' : 'Ta’lim statistikasini PDF eksport qilish'}</LocalizedText><Ionicons name="download-outline" size={17} color="#FFFFFF" />
                  </Pressable>
                  {!!statsExportError && <LocalizedText style={styles.historyError}>{statsExportError}</LocalizedText>}
                </>
              ) : <View style={styles.statsEmpty}><LocalizedText style={styles.historySubtitle}>Statistikani yuklab bo‘lmadi. Internetni tekshirib, qayta oching.</LocalizedText></View>}
            </>
          ) : null}
          {activeSection === 'my-learning' ? (
            <>
              <View style={styles.learningDashboardHero}>
                <View style={styles.learningDashboardOrb} />
                <View style={styles.learningDashboardTop}>
                  <View style={styles.learningDashboardBadge}>
                    <Ionicons name="sparkles-outline" size={13} color={colors.primary} />
                    <LocalizedText style={styles.learningDashboardBadgeText}>SHAXSIY O‘QUV MARKAZI</LocalizedText>
                  </View>
                  <Ionicons name="school" size={25} color={colors.primary} />
                </View>
                <LocalizedText style={styles.learningDashboardTitle}>Mening ta’limim</LocalizedText>
                <LocalizedText style={styles.learningDashboardSubtitle}>Bilimingizni rejalashtiring, takrorlang va natijalaringizni kuzating — barchasi bir joyda.</LocalizedText>
                <View style={styles.learningDashboardMetrics}>
                  <View style={styles.learningDashboardMetric}>
                    <LocalizedText style={styles.learningDashboardMetricValue}>{dueReviews.length}</LocalizedText>
                    <LocalizedText style={styles.learningDashboardMetricLabel}>Takrorlash</LocalizedText><LocalizedText style={styles.learningDashboardMetricHint}>Muddati yetgan mavzular</LocalizedText>
                  </View>
                  <View style={styles.learningDashboardMetricDivider} />
                  <View style={styles.learningDashboardMetric}>
                    <LocalizedText style={styles.learningDashboardMetricValue}>{savedNotes.length}</LocalizedText>
                    <LocalizedText style={styles.learningDashboardMetricLabel}>Konspekt</LocalizedText><LocalizedText style={styles.learningDashboardMetricHint}>Saqlangan dars yozuvlari</LocalizedText>
                  </View>
                  <View style={styles.learningDashboardMetricDivider} />
                  <View style={styles.learningDashboardMetric}>
                    <LocalizedText style={styles.learningDashboardMetricValue}>{history.length}</LocalizedText>
                    <LocalizedText style={styles.learningDashboardMetricLabel}>Test tarixi</LocalizedText><LocalizedText style={styles.learningDashboardMetricHint}>Saqlangan urinishlar</LocalizedText>
                  </View>
                </View>
              </View>
              <View style={styles.learningDashboardSectionHeading}>
                <LocalizedText style={styles.learningDashboardSectionTitle}>TEZKOR AMALLAR</LocalizedText>
                <LocalizedText style={styles.learningDashboardSectionHint}>Bir tegishda davom eting</LocalizedText>
              </View>
              <View style={styles.learningDashboardActions}>
                <Pressable style={styles.learningDashboardAction} onPress={() => void buildPersonalPlan()} disabled={planBusy}>
                  <View style={[styles.learningDashboardActionIcon, { backgroundColor: 'rgba(99,102,241,0.14)' }]}>
                    <Ionicons name="calendar-outline" size={19} color="#818CF8" />
                  </View>
                  <LocalizedText style={styles.learningDashboardActionTitle}>{planBusy ? 'Tayyorlanmoqda…' : 'Reja tuzish'}</LocalizedText>
                  <LocalizedText style={styles.learningDashboardActionHint}>7 kunlik reja</LocalizedText>
                </Pressable>
                <Pressable style={styles.learningDashboardAction} onPress={() => setHistoryExpanded(true)}>
                  <View style={[styles.learningDashboardActionIcon, { backgroundColor: 'rgba(16,185,129,0.14)' }]}>
                    <Ionicons name="clipboard-outline" size={19} color="#10B981" />
                  </View>
                  <LocalizedText style={styles.learningDashboardActionTitle}>Testlar tarixi</LocalizedText>
                  <LocalizedText style={styles.learningDashboardActionHint}>Natijalarni ko‘rish</LocalizedText>
                </Pressable>
                <Pressable style={styles.learningDashboardAction} onPress={() => { const first = dueReviews[0]; const subject = first ? subjects.find((item) => item.id === first.subjectId) : undefined; const topic = subject && first ? subject.topics.find((item) => item.id === first.topicId) : undefined; if (subject && topic) onTopicSelect?.(subject, topic); }}>
                  <View style={[styles.learningDashboardActionIcon, { backgroundColor: 'rgba(245,158,11,0.14)' }]}>
                    <Ionicons name="refresh-outline" size={19} color="#F59E0B" />
                  </View>
                  <LocalizedText style={styles.learningDashboardActionTitle}>Takrorlash</LocalizedText>
                  <LocalizedText style={styles.learningDashboardActionHint}>{dueReviews.length ? 'Birinchi mavzuni ochish' : 'Hozircha yo‘q'}</LocalizedText>
                </Pressable>
              </View>
              <View style={styles.learningDashboardSectionHeading}>
                <LocalizedText style={styles.learningDashboardSectionTitle}>O‘QUV FAOLIYATINGIZ</LocalizedText>
                <LocalizedText style={styles.learningDashboardSectionHint}>Shaxsiy ma’lumotlaringiz</LocalizedText>
              </View>
          <View style={styles.historyPanel}>
            <View style={styles.historyHeader}>
              <View style={{ flex: 1 }}>
                <LocalizedText style={styles.sectionTitle}>UNUTILAYOTGAN MAVZULAR</LocalizedText>
                <LocalizedText style={styles.historySubtitle}>{dueReviews.length} ta mavzuni takrorlash vaqti keldi</LocalizedText>
              </View>
              <Ionicons name="time-outline" size={19} color={colors.primary} />
            </View>
            {dueReviews.slice(0, 5).map((review) => {
              const subject = subjects.find((item) => item.id === review.subjectId);
              const topic = subject?.topics.find((item) => item.id === review.topicId);
              return <Pressable key={review.id} style={styles.historyItem} onPress={() => { if (subject && topic) onTopicSelect?.(subject, topic); }}>
                <View style={{ flex: 1 }}><LocalizedText style={styles.historyTitle}>{review.topicName}</LocalizedText><LocalizedText style={styles.historySubtitle}>{review.subjectName} · Keyingi takror: {review.intervalDays} kundan keyin</LocalizedText></View>
                <Ionicons name="arrow-forward" size={16} color={colors.primary} />
              </Pressable>;
            })}
            <View style={[styles.historyHeader, { marginTop: 14 }]}>
              <View style={{ flex: 1 }}><LocalizedText style={styles.sectionTitle}>SHAXSIY TA’LIM REJASI</LocalizedText><LocalizedText style={styles.historySubtitle}>Bilim darajangizga qarab 7 kunlik reja</LocalizedText></View>
              <Pressable onPress={() => void buildPersonalPlan()} disabled={planBusy} style={styles.historyFormatChip}><LocalizedText style={styles.historyFormatText}>{planBusy ? '...' : '+ Reja'}</LocalizedText></Pressable>
            </View>
            {plans.slice(0, 1).map((plan) => <View key={plan.id}>
              <LocalizedText style={styles.historyTitle}>{plan.title} · {plan.tasks.filter((task) => task.completedAt).length}/{plan.tasks.length}</LocalizedText>
              <LocalizedText style={styles.historySubtitle}>{plan.goal} · kuniga {plan.dailyMinutes} daqiqa</LocalizedText>
              {plan.tasks.slice(0, 7).map((task) => {
                const subject = subjects.find((item) => item.id === task.subjectId);
                const topic = subject?.topics.find((item) => item.id === task.topicId);
                return <View key={task.id} style={styles.historyItem}>
                  <Pressable style={{ flex: 1 }} disabled={!!task.completedAt || !subject || !topic} onPress={() => { if (subject && topic) onTopicSelect?.(subject, topic); }}>
                    <LocalizedText style={[styles.historyTitle, task.completedAt ? { textDecorationLine: 'line-through', opacity: 0.55 } : null]}>{task.topicName}</LocalizedText><LocalizedText style={styles.historySubtitle}>{task.subjectName} · {task.day} · {task.completedAt ? 'Bajarildi' : 'Darsni boshlash'}</LocalizedText>
                  </Pressable>
                  <Pressable style={styles.historyFormatChip} disabled={!!task.completedAt} onPress={() => void finishPlanTask(plan.id, task.id)}><Ionicons name={task.completedAt ? 'checkmark-circle' : 'checkmark-outline'} size={16} color={task.completedAt ? '#16A36A' : colors.primary} /></Pressable>
                </View>;
              })}
            </View>)}
            {!!planError && <LocalizedText style={styles.historyError}>{planError}</LocalizedText>}
            <View style={[styles.historyHeader, { marginTop: 14 }]}>
              <View style={{ flex: 1 }}><LocalizedText style={styles.sectionTitle}>SAQLANGAN KONSPEKTLAR</LocalizedText><LocalizedText style={styles.historySubtitle}>{savedNotes.length} ta dars materiali</LocalizedText></View>
              <Ionicons name="documents-outline" size={18} color={colors.primary} />
            </View>
            {savedNotes.slice(0, 5).map((note) => <View key={note.id} style={styles.historyItem}>
              <Pressable style={{ flex: 1 }} onPress={() => void Share.share({ title: note.topicName, message: note.content })}>
                <LocalizedText style={styles.historyTitle}>{note.topicName}</LocalizedText><LocalizedText style={styles.historySubtitle}>{note.subjectName} · konspektni ulashish</LocalizedText>
              </Pressable>
              <Pressable style={styles.historyFormatChip} onPress={() => void exportLearningNotePdf(note)}><LocalizedText style={styles.historyFormatText}>Konspektni PDF ochiş</LocalizedText></Pressable>
            </View>)}
          </View>
          <View style={styles.historyPanel}>
            <View style={styles.historyHeader}>
              <View style={{ flex: 1 }}>
                <LocalizedText style={styles.sectionTitle}>TESTLAR TARIXI</LocalizedText>
                <LocalizedText style={styles.historySubtitle}>{history.length} ta saqlangan test · avvalgi natijalarni eksport qilish</LocalizedText>
              </View>
              <Pressable onPress={() => setHistoryExpanded((value) => !value)} hitSlop={10}>
                <Ionicons name={historyExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primary} />
              </Pressable>
            </View>
            {historyExpanded ? (
              history.length ? history.slice(0, 100).map((item) => (
                <View key={item.id} style={styles.historyItem}>
                  <View style={{ flex: 1 }}>
                    <LocalizedText style={styles.historyTitle} numberOfLines={1}>{item.topicName}</LocalizedText>
                    <LocalizedText style={styles.historySubtitle}>{item.subjectName} · {item.correctAnswers}/{item.totalQuestions} · {Math.round(Number(item.accuracy))}%</LocalizedText>
                  </View>
                  <View style={styles.historyFormats}>
                    {TEST_EXPORT_FORMATS.map((format) => {
                      const key = `${item.id}:${format.value}`;
                      return (
                        <Pressable key={format.value} style={styles.historyFormatChip} disabled={!!historyExportKey} onPress={() => void exportHistoryItem(item.id, format.value)}>
                          <LocalizedText style={styles.historyFormatText}>{historyExportKey === key ? '…' : format.label}</LocalizedText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )) : <LocalizedText style={styles.historySubtitle}>Hozircha saqlangan test yo‘q.</LocalizedText>
            ) : null}
            {!!historyExportError && <LocalizedText style={styles.historyError}>{historyExportError}</LocalizedText>}
          </View>
          </>
          ) : activeSection === 'subjects' ? (
            <>
          <View style={styles.sectionHeader}>
            <LocalizedText style={styles.sectionTitle}>BARCHA FANLAR</LocalizedText>
            <LocalizedText style={styles.sectionCount}>{filteredSubjects.length} ta</LocalizedText>
          </View>
          <View style={styles.subjectListBleed}>
            <View style={styles.subjectList}>
              {filteredSubjects.map((subject) => (
                <Pressable key={subject.id} style={({ pressed }) => [styles.subjectListRow, pressed && styles.pressed]} onPress={() => { setSelectedSubject(subject); setSearchQuery(''); }}>
                  <LocalizedText style={styles.subjectListName}>{subject.name}</LocalizedText>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              ))}
            </View>
          </View>
          {filteredSubjects.length === 0 && <LocalizedText style={styles.emptyText}>Bu qidiruv bo‘yicha fan topilmadi.</LocalizedText>}
          <LocalizedText style={styles.footerHint}>Fanni tanlang va o‘rganishni boshlang.</LocalizedText>
            </>
          ) : null}
        </>
      )}
    </Animated.ScrollView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>['tokens']['colors']) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    content: { paddingHorizontal: 4, paddingTop: 14, paddingBottom: 136 },
    header: { marginTop: 8, marginBottom: 17 },
    learningDashboardHero: { position: 'relative', overflow: 'hidden', padding: 15, marginTop: 5, marginBottom: 16, borderRadius: 22, backgroundColor: 'rgba(22,48,76,0.76)', borderWidth: 1, borderColor: 'rgba(205,228,250,0.16)' },
    learningDashboardOrb: { position: 'absolute', width: 180, height: 180, borderRadius: 90, top: -112, right: -55, backgroundColor: 'rgba(99,102,241,0.10)' },
    learningDashboardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 17 },
    learningDashboardBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
    learningDashboardBadgeText: { color: colors.primary, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
    learningDashboardTitle: { color: colors.text, fontSize: 25, lineHeight: 31, fontWeight: '900', letterSpacing: -0.6 },
    learningDashboardSubtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 6, maxWidth: 310 },
    learningDashboardMetrics: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 19, paddingTop: 15, borderTopWidth: 1, borderTopColor: colors.border },
    learningDashboardMetric: { flex: 1, alignItems: 'center', gap: 3 },
    learningDashboardMetricValue: { color: colors.text, fontSize: 21, fontWeight: '900' },
    learningDashboardMetricLabel: { color: 'rgba(235,244,255,0.92)', fontSize: 12, fontWeight: '800' },
    learningDashboardMetricHint: { color: 'rgba(220,234,249,0.68)', fontSize: 10, lineHeight: 13, textAlign: 'center' },
    learningDashboardMetricDivider: { width: 1, height: 29, backgroundColor: colors.border },
    learningDashboardSectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, paddingHorizontal: 2 },
    learningDashboardSectionTitle: { color: colors.textMuted, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
    learningDashboardSectionHint: { color: colors.textMuted, fontSize: 9 },
    learningDashboardActions: { flexDirection: 'row', gap: 9, marginBottom: 20 },
    learningDashboardAction: { flex: 1, minWidth: 0, minHeight: 112, padding: 15, borderRadius: 22, backgroundColor: 'rgba(22,48,76,0.76)', borderWidth: 1, borderColor: 'rgba(205,228,250,0.16)', justifyContent: 'space-between' },
    learningDashboardActionIcon: { width: 35, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
    learningDashboardActionTitle: { color: colors.text, fontSize: 12, fontWeight: '900' },
    learningDashboardActionHint: { color: colors.textMuted, fontSize: 12, lineHeight: 12, marginTop: 3 },

    sectionTabs: { flexDirection: 'row', gap: 5, padding: 5, marginHorizontal: 0, marginBottom: 17, borderRadius: 29, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    sectionTab: { flex: 1, minWidth: 0, minHeight: 58, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 2, borderRadius: 23 },
    sectionTabActive: { backgroundColor: colors.primary, shadowColor: colors.primary, shadowOpacity: 0.16, shadowRadius: 8, elevation: 2 },
    sectionTabText: { color: colors.textMuted, fontSize: 11, lineHeight: 14, fontWeight: '800', flexShrink: 0 },
    sectionTabTextActive: { color: '#FFFFFF' },
    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 16 },
    statCard: { width: '48%', minHeight: 112, padding: 15, borderRadius: 22, backgroundColor: 'rgba(22,48,76,0.76)', borderWidth: 1, borderColor: 'rgba(205,228,250,0.16)', gap: 6 },
    statValue: { color: colors.text, fontSize: 23, fontWeight: '900' },
    statLabel: { color: 'rgba(225,238,251,0.78)', fontSize: 12, fontWeight: '700' },
    statsSubjectRow: { gap: 8, paddingTop: 11, borderTopWidth: 1, borderTopColor: colors.border },
    statsSubjectHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    progressTrack: { height: 7, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surfaceElevated },
    progressFill: { height: 7, borderRadius: 6, backgroundColor: colors.primary },
    statsEmpty: { padding: 15, borderRadius: 22, backgroundColor: 'rgba(22,48,76,0.76)', borderWidth: 1, borderColor: 'rgba(205,228,250,0.16)', alignItems: 'center' },
    learningHeroCard: { position: 'relative', overflow: 'hidden', minHeight: 260, padding: 17, marginBottom: 23, borderRadius: 28, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, shadowColor: '#000000', shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
    learningHeroGlowTop: { position: 'absolute', width: 210, height: 210, borderRadius: 105, top: -110, right: -55, backgroundColor: 'rgba(80,160,220,0.08)' },
    learningHeroGlowBottom: { position: 'absolute', width: 170, height: 170, borderRadius: 85, bottom: -105, left: -65, backgroundColor: 'rgba(80,160,220,0.06)' },
    learningHeroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    learningHeroBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 20, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
    learningHeroBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900', letterSpacing: 1.2 },
    learningHeroIcon: { width: 76, height: 76, alignSelf: 'center', marginTop: 13, marginBottom: 8, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(80,160,220,0.10)', borderWidth: 1, borderColor: colors.border },
    learningHeroTitle: { color: colors.text, fontSize: 23, fontWeight: '900', textAlign: 'center' },
    learningHeroSubtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6, marginBottom: 14 },
    eyebrow: { color: colors.primary, fontSize: 12, fontWeight: '900', letterSpacing: 1.8, marginBottom: 10 },
    title: { color: '#FFFFFF', fontSize: 27, lineHeight: 34, fontWeight: '900', letterSpacing: -0.7 },
    subtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 20, marginTop: 7 },
    searchBox: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 13, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(164,174,224,0.28)', backgroundColor: colors.surface, marginBottom: 17 },
    searchBoxBleed: { marginHorizontal: 0, minHeight: 48, borderRadius: 30, borderWidth: 1, paddingHorizontal: 17 },
    searchInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 13, paddingVertical: 10 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 11 },
    sectionTitle: { color: colors.textMuted, fontSize: 12, fontWeight: '900', letterSpacing: 1.1 },
    sectionCount: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
    subjectListBleed: { marginHorizontal: -4 },
    subjectList: { gap: 10 },
    subjectListRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 17, paddingVertical: 12, borderRadius: 19, backgroundColor: 'rgba(22,48,76,0.76)', borderWidth: 1, borderColor: 'rgba(205,228,250,0.16)' },
    subjectListName: { color: '#F5F7FA', fontSize: 15, fontWeight: '800' },
    cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
    subjectIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    subjectGlyph: { fontSize: 22, fontWeight: '800' },
    subjectName: { color: colors.text, fontSize: 13, fontWeight: '800', marginBottom: 4 },
    subjectDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 14, minHeight: 28 },
    subjectCount: { color: colors.primary, fontSize: 12, fontWeight: '800', marginTop: 9 },
    learningHubCard: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 11, borderRadius: 17, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primary },
    learningHubIcon: { width: 41, height: 41, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.17)', alignItems: 'center', justifyContent: 'center' },
    learningHubCopy: { flex: 1, minWidth: 0 },
    learningHubTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', marginBottom: 4 },
    learningHubSubtitle: { color: '#E8DFFF', fontSize: 12, lineHeight: 15 },
    historyPanel: { marginBottom: 16, padding: 15, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(205,228,250,0.16)', backgroundColor: 'rgba(22,48,76,0.76)', gap: 12 },
    statsExportButton: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.primary },
    statsExportButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
    historyHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    historySubtitle: { color: 'rgba(225,238,251,0.76)', fontSize: 12, lineHeight: 16, marginTop: 3 },
    topicTutorSummary: { flexDirection: 'row', gap: 8 },
    topicTutorChip: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 5, borderRadius: 14, backgroundColor: 'rgba(139,203,255,0.09)', borderWidth: 1, borderColor: 'rgba(205,228,250,0.13)' },
    topicTutorChipValue: { color: '#FFFFFF', fontSize: 17, lineHeight: 21, fontWeight: '900' },
    topicTutorChipLabel: { color: 'rgba(225,238,251,0.78)', fontSize: 10, fontWeight: '700', textAlign: 'center' },
    topicHistoryMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
    statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
    statusBadgeDone: { backgroundColor: 'rgba(74,222,128,0.12)', borderColor: 'rgba(74,222,128,0.30)' },
    statusBadgeActive: { backgroundColor: 'rgba(139,203,255,0.12)', borderColor: 'rgba(139,203,255,0.28)' },
    statusBadgeText: { fontSize: 10, lineHeight: 13, fontWeight: '800' },
    historyAccuracy: { fontSize: 16, fontWeight: '900' },
    showAllButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, backgroundColor: 'rgba(139,203,255,0.08)', borderWidth: 1, borderColor: 'rgba(139,203,255,0.18)' },
    showAllButtonText: { color: '#8BCBFF', fontSize: 12, fontWeight: '800' },
    resumeTopicButton: { alignSelf: 'flex-start', minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, marginTop: 9, borderRadius: 12, backgroundColor: 'rgba(139,203,255,0.18)', borderWidth: 1, borderColor: 'rgba(139,203,255,0.34)' },
    resumeTopicButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
    historyItem: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 },
    historyTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
    historyFormats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    historyFormatChip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
    historyFormatText: { color: colors.primary, fontSize: 12, fontWeight: '900' },
    historyError: { color: colors.danger, fontSize: 12, lineHeight: 15 },
    footerHint: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 18, marginBottom: 10 },
    backButton: { minHeight: 38, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 13, paddingRight: 18 },
    backText: { color: colors.primary, fontSize: 13, fontWeight: '800' },
    detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 19 },
    largeIconBox: { width: 58, height: 58, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    largeIcon: { fontSize: 31, fontWeight: '800' },
    detailCopy: { flex: 1, minWidth: 0 },
    topicListBleed: { marginHorizontal: -4 },
    topicList: { borderTopWidth: 1, borderTopColor: colors.border },
    topicRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.border },
    topicRowName: { color: colors.text, fontSize: 15, fontWeight: '700', flex: 1, paddingRight: 12 },
    emptyText: { color: colors.textMuted, fontSize: 12, textAlign: 'center', paddingVertical: 20 },
    pressed: { opacity: 0.72, transform: [{ scale: 0.985 }] },
  });
}
