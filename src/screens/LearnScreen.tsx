import { LocalizedText, LocalizedTextInput } from '../i18n/LocalizedText';
import { useEffect, useMemo, useState } from 'react';
import Animated, { useAnimatedScrollHandler, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { StyleSheet, View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import { getLearningNotes, type LearningNoteRecord } from '../services/learningService';
import { generatePersonalLearningPlan, getLearningPlans, getDueLearningReviews, completeLearningPlanTask, type LearningPlan, type LearningReview } from '../services/learningService';

interface LearnScreenProps {
  initialSubject?: Subject | null;
  onTopicSelect?: (subject: Subject, topic: Topic) => void;
  onAuthRequired?: (action: () => void) => void;
  dockStretch?: SharedValue<number>;
}

const normalize = (value: string) => value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();

export default function LearnScreen({ initialSubject, onTopicSelect, onAuthRequired, dockStretch }: LearnScreenProps) {
  const { tokens } = useTheme();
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
  const [historyExportKey, setHistoryExportKey] = useState<string | null>(null);
  const [historyExportError, setHistoryExportError] = useState('');
  const [statsExporting, setStatsExporting] = useState(false);
  const [statsExportError, setStatsExportError] = useState('');
  const [plans, setPlans] = useState<LearningPlan[]>([]);
  const [dueReviews, setDueReviews] = useState<LearningReview[]>([]);
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState('');
  const [savedNotes, setSavedNotes] = useState<LearningNoteRecord[]>([]);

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

  const filteredTopics = useMemo(() => {
    if (!selectedSubject) return [];
    const query = normalize(searchQuery);
    return query ? selectedSubject.topics.filter((topic) => normalize(topic.name + ' ' + topic.description).includes(query)) : selectedSubject.topics;
  }, [selectedSubject, searchQuery]);

  return (
    <Animated.ScrollView onScroll={dockScrollHandler} scrollEventThrottle={16} style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {selectedSubject ? (
        <>
          <Pressable style={styles.backButton} onPress={() => { setSelectedSubject(null); setSearchQuery(''); }}>
            <Ionicons name="chevron-back" size={17} color={colors.primary} />
            <LocalizedText style={styles.backText}>Barcha fanlar</LocalizedText>
          </Pressable>
          <View style={styles.detailHeader}>
            <View style={[styles.largeIconBox, { backgroundColor: selectedSubject.color + '20' }]}>
              <LocalizedText style={[styles.largeIcon, { color: selectedSubject.color }]}>{selectedSubject.icon}</LocalizedText>
            </View>
            <View style={styles.detailCopy}>
              <LocalizedText style={styles.eyebrow}>ZukkoLab  /  FANLAR</LocalizedText>
              <LocalizedText style={styles.title}>{selectedSubject.name}</LocalizedText>
              <LocalizedText style={styles.subtitle}>{selectedSubject.description}</LocalizedText>
            </View>
          </View>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={19} color={colors.textMuted} />
            <LocalizedTextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Mavzularni qidiring..." placeholderTextColor={colors.textMuted} style={styles.searchInput} returnKeyType="search" autoCorrect={false} />
            {searchQuery.length > 0 && <Pressable onPress={() => setSearchQuery('')} hitSlop={10}><Ionicons name="close-circle" size={18} color={colors.textMuted} /></Pressable>}
          </View>
          <View style={styles.sectionHeader}>
            <LocalizedText style={styles.sectionTitle}>BARCHA MAVZULAR</LocalizedText>
            <LocalizedText style={styles.sectionCount}>{filteredTopics.length} ta</LocalizedText>
          </View>
          <View style={styles.topicList}>
            {filteredTopics.map((topic) => {
              const index = selectedSubject.topics.findIndex((item) => item.id === topic.id);
              return (
                <Pressable key={topic.id} style={({ pressed }) => [styles.topicCard, pressed && styles.pressed]} onPress={() => onTopicSelect?.(selectedSubject, topic)}>
                  <View style={styles.topicNumber}><LocalizedText style={styles.numberText}>{String(index + 1).padStart(2, '0')}</LocalizedText></View>
                  <View style={styles.topicInfo}>
                    <LocalizedText style={styles.topicName}>{topic.name}</LocalizedText>
                    <LocalizedText style={styles.topicDescription}>{topic.description}</LocalizedText>
                    <LocalizedText style={styles.questionCount}>{topic.questionCount} ta savol</LocalizedText>
                  </View>
                  <Ionicons name="arrow-forward" size={16} color={colors.textMuted} />
                </Pressable>
              );
            })}
          </View>
          {filteredTopics.length === 0 && <LocalizedText style={styles.emptyText}>Bu qidiruv bo‘yicha mavzu topilmadi.</LocalizedText>}
        </>
      ) : (
        <>
          <View style={styles.sectionTabs}>
            {([
              { key: 'subjects', label: 'Fanlar', icon: 'library-outline' },
              { key: 'my-learning', label: 'Mening ta’limim', icon: 'school-outline' },
              { key: 'statistics', label: 'Statistika', icon: 'stats-chart-outline' },
            ] as const).map((tab) => (
              <Pressable key={tab.key} onPress={() => {
                const selectSection = () => { setSelectedSubject(null); setSearchQuery(''); setActiveSection(tab.key); };
                if (tab.key === 'subjects' || user) selectSection();
                else onAuthRequired?.(selectSection);
              }} style={[styles.sectionTab, activeSection === tab.key && styles.sectionTabActive]}>
                <Ionicons name={tab.icon} size={15} color={activeSection === tab.key ? '#FFFFFF' : colors.textMuted} />
                <LocalizedText style={[styles.sectionTabText, activeSection === tab.key && styles.sectionTabTextActive]}>{tab.label}</LocalizedText>
              </Pressable>
            ))}
          </View>
          {activeSection === 'statistics' ? (
            <>
              <View style={styles.header}>
                <LocalizedText style={styles.eyebrow}>ZukkoLab  /  TA'LIM</LocalizedText>
                <LocalizedText style={styles.title}>Ta’lim statistikasi</LocalizedText>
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
                    <LocalizedText style={styles.historySubtitle}>
                      {learningStats.topicTutorStats?.completedTopics ?? 0} ta mavzu yakunlangan · {learningStats.topicTutorStats?.startedTopics ?? 0} ta mavzu boshlangan · {learningStats.topicTutorStats?.totalMessages ?? 0} ta xabar
                    </LocalizedText>
                    {learningStats.topicTutorStats?.topics?.length ? learningStats.topicTutorStats.topics.slice(0, 12).map((item) => (
                      <View key={item.subjectId + ':' + item.topicId} style={styles.historyItem}>
                        <View style={{ flex: 1 }}>
                          <LocalizedText style={styles.historyTitle}>{item.topicName}</LocalizedText>
                          <LocalizedText style={styles.historySubtitle}>
                            {item.subjectName} · {item.status === 'completed' ? 'Yakunlangan' : 'Davom etmoqda'} · {item.tests} ta test · {item.correctAnswers}/{item.totalQuestions} to‘g‘ri
                          </LocalizedText>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <LocalizedText style={styles.historyTitle}>{item.bestAccuracy}%</LocalizedText>
                          <LocalizedText style={styles.historySubtitle}>{item.messageCount} xabar</LocalizedText>
                        </View>
                      </View>
                    )) : <LocalizedText style={styles.historySubtitle}>Hozircha mavzuli AI darsi boshlanmagan.</LocalizedText>}
                  </View>
                  <View style={styles.historyPanel}>
                    <LocalizedText style={styles.sectionTitle}>FANLAR BO‘YICHA NATIJALAR</LocalizedText>
                    {learningStats.subjectBreakdown.length ? learningStats.subjectBreakdown.map((item) => (
                      <View key={item.subjectId} style={styles.statsSubjectRow}>
                        <View style={styles.statsSubjectHeading}><LocalizedText style={styles.historyTitle}>{item.subjectName}</LocalizedText><LocalizedText style={styles.historySubtitle}>{Math.round(Number(item.accuracy) || 0)}% · {item.correctAnswers}/{item.totalQuestions} to‘g‘ri</LocalizedText></View>
                        <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.max(0, Math.min(100, Number(item.accuracy) || 0))}%` }]} /></View>
                      </View>
                    )) : <LocalizedText style={styles.historySubtitle}>Hozircha fanlar bo‘yicha natijalar yo‘q.</LocalizedText>}
                  </View>
                  <View style={styles.historyPanel}>
                    <LocalizedText style={styles.sectionTitle}>SO‘NGGI NATIJALAR</LocalizedText>
                    {learningStats.recentAttempts.length ? learningStats.recentAttempts.slice(0, 8).map((item) => (
                      <View key={item.id} style={styles.historyItem}><View style={{ flex: 1 }}><LocalizedText style={styles.historyTitle}>{item.topicName}</LocalizedText><LocalizedText style={styles.historySubtitle}>{item.subjectName} · {item.correctAnswers}/{item.totalQuestions} · {Math.round(Number(item.accuracy) || 0)}%</LocalizedText></View></View>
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
                    <LocalizedText style={styles.learningDashboardMetricLabel}>Takrorlash</LocalizedText>
                  </View>
                  <View style={styles.learningDashboardMetricDivider} />
                  <View style={styles.learningDashboardMetric}>
                    <LocalizedText style={styles.learningDashboardMetricValue}>{savedNotes.length}</LocalizedText>
                    <LocalizedText style={styles.learningDashboardMetricLabel}>Konspekt</LocalizedText>
                  </View>
                  <View style={styles.learningDashboardMetricDivider} />
                  <View style={styles.learningDashboardMetric}>
                    <LocalizedText style={styles.learningDashboardMetricValue}>{history.length}</LocalizedText>
                    <LocalizedText style={styles.learningDashboardMetricLabel}>Test tarixi</LocalizedText>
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
                <View style={{ flex: 1 }}><LocalizedText style={styles.historyTitle}>{review.topicName}</LocalizedText><LocalizedText style={styles.historySubtitle}>{review.subjectName} · {review.intervalDays} kunlik oraliq</LocalizedText></View>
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
              <Pressable style={styles.historyFormatChip} onPress={() => void exportLearningNotePdf(note)}><LocalizedText style={styles.historyFormatText}>PDF</LocalizedText></Pressable>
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
            <Pressable style={styles.statsExportButton} onPress={() => void exportStatistics()} disabled={statsExporting}>
              <Ionicons name="document-text-outline" size={17} color="#FFFFFF" />
              <LocalizedText style={styles.statsExportButtonText}>{statsExporting ? 'PDF tayyorlanmoqda…' : 'Umumiy statistikani PDF eksport qilish'}</LocalizedText>
              {statsExporting ? null : <Ionicons name="download-outline" size={17} color="#FFFFFF" />}
            </Pressable>
            {!!statsExportError && <LocalizedText style={styles.historyError}>{statsExportError}</LocalizedText>}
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
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={19} color={colors.textMuted} />
            <LocalizedTextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Fanlarni qidiring..." placeholderTextColor={colors.textMuted} style={styles.searchInput} returnKeyType="search" autoCorrect={false} />
            {searchQuery.length > 0 && <Pressable onPress={() => setSearchQuery('')} hitSlop={10}><Ionicons name="close-circle" size={18} color={colors.textMuted} /></Pressable>}
          </View>
          <View style={styles.sectionHeader}>
            <LocalizedText style={styles.sectionTitle}>BARCHA FANLAR</LocalizedText>
            <LocalizedText style={styles.sectionCount}>{filteredSubjects.length} ta</LocalizedText>
          </View>
          <View style={styles.subjectGrid}>
            {filteredSubjects.map((subject) => (
              <Pressable key={subject.id} style={({ pressed }) => [styles.subjectCard, pressed && styles.pressed]} onPress={() => { setSelectedSubject(subject); setSearchQuery(''); }}>
                <View style={styles.cardTopRow}>
                  <View style={[styles.subjectIcon, { backgroundColor: subject.color + '20' }]}>
                    <LocalizedText style={[styles.subjectGlyph, { color: subject.color }]}>{subject.icon}</LocalizedText>
                  </View>
                  <Ionicons name="star" size={17} color="#F5D27A" />
                </View>
                <LocalizedText style={styles.subjectName} numberOfLines={2}>{subject.name}</LocalizedText>
                <LocalizedText style={styles.subjectDescription} numberOfLines={2}>{subject.description}</LocalizedText>
                <LocalizedText style={styles.subjectCount}>{subject.topics.length} ta mavzu</LocalizedText>
              </Pressable>
            ))}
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
    content: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 136 },
    header: { marginTop: 8, marginBottom: 17 },
    learningDashboardHero: { position: 'relative', overflow: 'hidden', padding: 19, marginTop: 5, marginBottom: 19, borderRadius: 26, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, shadowColor: '#000000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
    learningDashboardOrb: { position: 'absolute', width: 180, height: 180, borderRadius: 90, top: -112, right: -55, backgroundColor: 'rgba(99,102,241,0.10)' },
    learningDashboardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 17 },
    learningDashboardBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
    learningDashboardBadgeText: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
    learningDashboardTitle: { color: colors.text, fontSize: 25, lineHeight: 31, fontWeight: '900', letterSpacing: -0.6 },
    learningDashboardSubtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 6, maxWidth: 310 },
    learningDashboardMetrics: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 19, paddingTop: 15, borderTopWidth: 1, borderTopColor: colors.border },
    learningDashboardMetric: { flex: 1, alignItems: 'center', gap: 3 },
    learningDashboardMetricValue: { color: colors.text, fontSize: 21, fontWeight: '900' },
    learningDashboardMetricLabel: { color: colors.textMuted, fontSize: 9, fontWeight: '700' },
    learningDashboardMetricDivider: { width: 1, height: 29, backgroundColor: colors.border },
    learningDashboardSectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, paddingHorizontal: 2 },
    learningDashboardSectionTitle: { color: colors.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
    learningDashboardSectionHint: { color: colors.textMuted, fontSize: 9 },
    learningDashboardActions: { flexDirection: 'row', gap: 9, marginBottom: 20 },
    learningDashboardAction: { flex: 1, minWidth: 0, minHeight: 112, padding: 11, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, justifyContent: 'space-between' },
    learningDashboardActionIcon: { width: 35, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
    learningDashboardActionTitle: { color: colors.text, fontSize: 10, fontWeight: '900' },
    learningDashboardActionHint: { color: colors.textMuted, fontSize: 8, lineHeight: 12, marginTop: 3 },

    sectionTabs: { flexDirection: 'row', gap: 4, padding: 5, marginBottom: 14, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    sectionTab: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 3, borderRadius: 12 },
    sectionTabActive: { backgroundColor: colors.primary, shadowColor: colors.primary, shadowOpacity: 0.16, shadowRadius: 8, elevation: 2 },
    sectionTabText: { color: colors.textMuted, fontSize: 9, fontWeight: '800', flexShrink: 1 },
    sectionTabTextActive: { color: '#FFFFFF' },
    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 16 },
    statCard: { width: '48%', minHeight: 112, padding: 14, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 6 },
    statValue: { color: colors.text, fontSize: 23, fontWeight: '900' },
    statLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '700' },
    statsSubjectRow: { gap: 8, paddingTop: 11, borderTopWidth: 1, borderTopColor: colors.border },
    statsSubjectHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    progressTrack: { height: 7, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surfaceElevated },
    progressFill: { height: 7, borderRadius: 6, backgroundColor: colors.primary },
    statsEmpty: { padding: 22, borderRadius: 18, backgroundColor: colors.surface, alignItems: 'center' },
    learningHeroCard: { position: 'relative', overflow: 'hidden', minHeight: 260, padding: 17, marginBottom: 23, borderRadius: 28, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, shadowColor: '#000000', shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
    learningHeroGlowTop: { position: 'absolute', width: 210, height: 210, borderRadius: 105, top: -110, right: -55, backgroundColor: 'rgba(80,160,220,0.08)' },
    learningHeroGlowBottom: { position: 'absolute', width: 170, height: 170, borderRadius: 85, bottom: -105, left: -65, backgroundColor: 'rgba(80,160,220,0.06)' },
    learningHeroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    learningHeroBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 20, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
    learningHeroBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
    learningHeroIcon: { width: 76, height: 76, alignSelf: 'center', marginTop: 13, marginBottom: 8, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(80,160,220,0.10)', borderWidth: 1, borderColor: colors.border },
    learningHeroTitle: { color: colors.text, fontSize: 23, fontWeight: '900', textAlign: 'center' },
    learningHeroSubtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6, marginBottom: 14 },
    eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '900', letterSpacing: 1.8, marginBottom: 10 },
    title: { color: colors.text, fontSize: 27, lineHeight: 34, fontWeight: '900', letterSpacing: -0.7 },
    subtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 20, marginTop: 7 },
    searchBox: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 13, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(164,174,224,0.28)', backgroundColor: colors.surface, marginBottom: 17 },
    searchInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 13, paddingVertical: 10 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 11 },
    sectionTitle: { color: colors.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.1 },
    sectionCount: { color: colors.textMuted, fontSize: 10, fontWeight: '700' },
    subjectGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 13 },
    subjectCard: { width: '48.5%', minHeight: 174, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 15, shadowColor: '#000000', shadowOpacity: 0.04, shadowRadius: 8, elevation: 1 },
    cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
    subjectIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    subjectGlyph: { fontSize: 22, fontWeight: '800' },
    subjectName: { color: colors.text, fontSize: 13, fontWeight: '800', marginBottom: 4 },
    subjectDescription: { color: colors.textMuted, fontSize: 10, lineHeight: 14, minHeight: 28 },
    subjectCount: { color: colors.primary, fontSize: 10, fontWeight: '800', marginTop: 9 },
    learningHubCard: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 11, borderRadius: 17, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primary },
    learningHubIcon: { width: 41, height: 41, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.17)', alignItems: 'center', justifyContent: 'center' },
    learningHubCopy: { flex: 1, minWidth: 0 },
    learningHubTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', marginBottom: 4 },
    learningHubSubtitle: { color: '#E8DFFF', fontSize: 10, lineHeight: 15 },
    historyPanel: { marginBottom: 18, padding: 16, borderRadius: 23, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 12 },
    statsExportButton: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.primary },
    statsExportButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
    historyHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    historySubtitle: { color: colors.textMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    historyItem: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 },
    historyTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
    historyFormats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    historyFormatChip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
    historyFormatText: { color: colors.primary, fontSize: 9, fontWeight: '900' },
    historyError: { color: colors.danger, fontSize: 10, lineHeight: 15 },
    footerHint: { color: colors.textMuted, fontSize: 10, textAlign: 'center', marginTop: 18, marginBottom: 10 },
    backButton: { minHeight: 38, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 13, paddingRight: 18 },
    backText: { color: colors.primary, fontSize: 13, fontWeight: '800' },
    detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 19 },
    largeIconBox: { width: 58, height: 58, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    largeIcon: { fontSize: 31, fontWeight: '800' },
    detailCopy: { flex: 1, minWidth: 0 },
    topicList: { gap: 8 },
    topicCard: { minHeight: 72, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 18, padding: 15, borderWidth: 1, borderColor: colors.glassBorder, gap: 11 },
    topicNumber: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
    numberText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
    topicInfo: { flex: 1, minWidth: 0 },
    topicName: { color: colors.text, fontSize: 12, fontWeight: '800' },
    topicDescription: { color: colors.textMuted, fontSize: 10, marginTop: 3 },
    questionCount: { color: colors.primary, fontSize: 10, fontWeight: '700', marginTop: 5 },
    emptyText: { color: colors.textMuted, fontSize: 12, textAlign: 'center', paddingVertical: 20 },
    pressed: { opacity: 0.72, transform: [{ scale: 0.985 }] },
  });
}
