import { LocalizedText, LocalizedTextInput, LocalizedText as NativeText } from '../i18n/LocalizedText';
import { Ionicons } from '@expo/vector-icons';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Linking,
  PanResponder,
  Vibration,
  Animated as RNAnimated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput as NativeTextInput,
  View,
  Share,
  Alert,
  BackHandler,
} from 'react-native';
import { AudioModule, RecordingPresets, createAudioPlayer, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';

import {
  AiTutorMessage,
  getTutorHistory,
  sendTutorMessage,
  transcribeTutorAudio,
  getTutorSpeech,
  generateTutorLessonNotes,
  completeTutorTopicLesson,
} from '../services/aiTutorService';
import { saveLearningNote } from '../services/learningService';
import { useTheme } from '../theme/ThemeContext';

interface AiTutorScreenProps {
  onBack: () => void;
  lessonContext?: { subjectId: string; subjectName: string; topicId: string; topicName: string; topicDescription: string };
  language?: 'uz' | 'ru' | 'en';
  onLessonComplete?: () => void;
  bottomDockSpace?: number;
  dockStretch?: SharedValue<number>;
}

const AI_TUTOR_TOKENS = {
  background: '#0B0F1A', surface: '#131A2B', border: 'rgba(255,255,255,0.08)',
  text: '#F5F7FF', muted: '#A9B4CC', accent: '#8CCBFF', ink: '#0B0F1A',
  radiusSmall: 12, radiusBubble: 20, radiusInput: 24, radiusPill: 999,
  space4: 4, space8: 8, space12: 12, space16: 16, space24: 24,
} as const;

const CONNECTION_ERROR =
  'Serverga ulanib bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.';

type TrianglePoint = { x: number; y: number };

function TriangleEdge({ from, to, color }: { from: TrianglePoint; to: TrianglePoint; color: string }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);
  return (
    <View
      style={{
        position: 'absolute',
        left: (from.x + to.x) / 2 - length / 2,
        top: (from.y + to.y) / 2 - 1.5,
        width: length,
        height: 3,
        borderRadius: 3,
        backgroundColor: color,
        transform: [{ rotate: `${angle}rad` }],
      }}
    />
  );
}

function TriangleDiagramCard({
  title,
  subtitle,
  points,
  color,
}: {
  title: string;
  subtitle: string;
  points: [TrianglePoint, TrianglePoint, TrianglePoint];
  color: string;
}) {
  return (
    <View style={{
      width: '48%',
      minHeight: 142,
      marginBottom: 10,
      padding: 9,
      borderRadius: 13,
      backgroundColor: 'rgba(140,203,255,0.07)',
      borderWidth: 1,
      borderColor: 'rgba(140,203,255,0.2)',
      alignItems: 'center',
    }}>
      <NativeText style={{ color, fontSize: 12, fontWeight: '900' }}>{title}</NativeText>
      <NativeText style={{ color: '#A9B4CC', fontSize: 10, marginTop: 2 }}>{subtitle}</NativeText>
      <View style={{ width: 120, height: 86, marginTop: 5 }}>
        <TriangleEdge from={points[0]} to={points[1]} color={color} />
        <TriangleEdge from={points[1]} to={points[2]} color={color} />
        <TriangleEdge from={points[2]} to={points[0]} color={color} />
      </View>
    </View>
  );
}

function TriangleLessonDiagrams() {
  const diagrams: Array<{
    title: string;
    subtitle: string;
    points: [TrianglePoint, TrianglePoint, TrianglePoint];
  }> = [
    { title: 'Teng tomonli', subtitle: '3 tomoni teng', points: [{ x: 60, y: 7 }, { x: 20, y: 77 }, { x: 100, y: 77 }] },
    { title: 'Teng yonli', subtitle: '2 tomoni teng', points: [{ x: 60, y: 7 }, { x: 27, y: 77 }, { x: 93, y: 77 }] },
    { title: 'Turli tomonli', subtitle: '3 tomoni har xil', points: [{ x: 31, y: 7 }, { x: 12, y: 77 }, { x: 108, y: 77 }] },
    { title: 'To‘g‘ri burchakli', subtitle: '1 burchagi 90°', points: [{ x: 15, y: 7 }, { x: 15, y: 77 }, { x: 105, y: 77 }] },
    { title: 'O‘tkir burchakli', subtitle: '3 burchagi 90° dan kichik', points: [{ x: 60, y: 7 }, { x: 17, y: 77 }, { x: 103, y: 77 }] },
    { title: 'O‘tmas burchakli', subtitle: '1 burchagi 90° dan katta', points: [{ x: 60, y: 25 }, { x: 5, y: 68 }, { x: 115, y: 68 }] },
  ];
  return (
    <View style={{ marginTop: 12, marginBottom: 8 }}>
      <NativeText style={{ color: '#8CCBFF', fontSize: 13, fontWeight: '900', marginBottom: 9 }}>
        Uchburchak turlari — doskadagi chizmalar
      </NativeText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {diagrams.map((diagram, index) => (
          <TriangleDiagramCard
            key={diagram.title}
            title={diagram.title}
            subtitle={diagram.subtitle}
            points={diagram.points}
            color={index % 2 === 0 ? '#8CCBFF' : '#B8A0FF'}
          />
        ))}
      </View>
    </View>
  );
}

export default function AiTutorScreen({
  onBack,
  lessonContext,
  language = 'uz',
  onLessonComplete,
  bottomDockSpace = 0,
  dockStretch,
}: AiTutorScreenProps) {
  const { tokens } = useTheme();
  // AI Tutor follows the same global theme as the rest of ZukkoLab.
  const colors = tokens.colors;
  const styles = makeStyles(colors);
  const lastDockScrollY = useSharedValue(0);
  const dockScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      if (!dockStretch) return;
      const nextY = event.contentOffset.y;
      const delta = nextY - lastDockScrollY.value;
      lastDockScrollY.value = nextY;
      // eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are mutable by design.
      dockStretch.value = withSpring(
        Math.max(-1, Math.min(1, delta / 30)),
        { damping: 11, stiffness: 160, mass: 0.7 },
      );
    },
    onEndDrag: () => {
      if (dockStretch) {
        // eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are mutable by design.
        dockStretch.value = withSpring(0, { damping: 11, stiffness: 160, mass: 0.7 });
      }
    },
    onMomentumEnd: () => {
      if (dockStretch) {
        // eslint-disable-next-line react-hooks/immutability -- Reanimated shared values are mutable by design.
        dockStretch.value = withSpring(0, { damping: 11, stiffness: 160, mass: 0.7 });
      }
    },
  });

  const [messages, setMessages] = useState<AiTutorMessage[]>([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [historyFailed, setHistoryFailed] = useState(false);
  const [failedMessageIds, setFailedMessageIds] = useState<string[]>([]);
  const [quotaInfo, setQuotaInfo] = useState<{ limit: number | null; remaining: number | null; used: number | null } | null>(null);
  const lessonIntroStarted = useRef(false);
  const audioRecorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true, directory: 'document' });
  const recorderState = useAudioRecorderState(audioRecorder, 100);
  const speechPlayer = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [recordingPanelVisible, setRecordingPanelVisible] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voicePermissionDenied, setVoicePermissionDenied] = useState(false);
  const [pendingVoiceUri, setPendingVoiceUri] = useState<string | null>(null);
  const [transcribingVoice, setTranscribingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recordingStartedAt = useRef<number | null>(null);
  const recordingActiveRef = useRef(false);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingPanelAnim = useRef(new RNAnimated.Value(0)).current;
  const micPulse = useRef(new RNAnimated.Value(1)).current;
  const [speechLoadingId, setSpeechLoadingId] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [speechCompletedMessageId, setSpeechCompletedMessageId] = useState<string | null>(null);
  const [subtitleText, setSubtitleText] = useState('');
  const [boardVisibleLines, setBoardVisibleLines] = useState(0);
  const [speechErrorId, setSpeechErrorId] = useState<string | null>(null);
  const [speechErrorText, setSpeechErrorText] = useState('');
  const speechSubscription = useRef<{ remove: () => void } | null>(null);
  const speechRequestId = useRef(0);
  const speechAbortController = useRef<AbortController | null>(null);
  const speechFileCleanup = useRef<(() => void) | null>(null);
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [speechPreferenceLoaded, setSpeechPreferenceLoaded] = useState(false);
  const [notesBusy, setNotesBusy] = useState(false);
  const [completingLesson, setCompletingLesson] = useState(false);
  const [lessonStage, setLessonStage] = useState(1);

  const listRef = useRef<FlatList<AiTutorMessage>>(null);
  const activeRequestRef = useRef<AbortController | null>(null);

  const stopTutorSpeech = () => {
    const interruptedMessageId = speakingMessageId || speechLoadingId;
    speechRequestId.current += 1;
    speechAbortController.current?.abort();
    speechAbortController.current = null;
    speechSubscription.current?.remove();
    speechSubscription.current = null;
    if (speechPlayer.current) {
      try { speechPlayer.current.pause(); speechPlayer.current.remove(); } catch {}
      speechPlayer.current = null;
    }
    speechFileCleanup.current?.();
    speechFileCleanup.current = null;
    setSpeechLoadingId(null);
    setSpeakingMessageId(null);
    setSubtitleText('');
    if (interruptedMessageId) setSpeechCompletedMessageId(interruptedMessageId);
  };

  const loadHistory = useCallback(async () => {
    // A newly opened topic always starts as a fresh lesson board. Do not make
    // the board depend on the optional history endpoint; the server-side tutor
    // worker still loads prior topic context when generating the lesson.
    if (lessonContext) {
      setMessages([]);
      setHistoryFailed(false);
      setError('');
      setLoadingHistory(false);
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    setLoadingHistory(true);
    setHistoryFailed(false);
    setError('');

    try {
      const history = await getTutorHistory(controller.signal);
      setMessages(history);
    } catch (err) {
      console.log('AI Tutor history error:', err);
      setHistoryFailed(true);
      setError(CONNECTION_ERROR);
    } finally {
      clearTimeout(timeout);
      setLoadingHistory(false);
    }
  }, [lessonContext?.subjectId, lessonContext?.topicId]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { stopTutorSpeech(); onBack(); return true; });
    return () => subscription.remove();
  }, [onBack]);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync('zukkolab_tutor_voice_enabled').then((value) => {
      if (active) setSpeechEnabled(value !== '0');
    }).catch((failure) => console.warn('AI Tutor voice preference load failed:', failure)).finally(() => {
      if (active) setSpeechPreferenceLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Async history hydration is intentionally triggered on screen entry.
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    // A newly opened topic always starts from stage one.
    setLessonStage(1);
    lessonIntroStarted.current = false;
  }, [lessonContext?.topicId]);

  useEffect(() => {
    if (!lessonContext || loadingHistory || lessonIntroStarted.current) return;
    lessonIntroStarted.current = true;
    // A topic lesson must always start from stage one, even if history loading failed or old turns exist.
    setHistoryFailed(false);
    setError('');
    const prompt = [
      'LESSON_MODE: STRUCTURED_TOPIC_COURSE',
      `Sen ZukkoLab ilovasidagi shaxsiy AI ustozsan. O‘quvchi ${lessonContext.subjectName} fanidan “${lessonContext.topicName}” mavzusini to‘liq o‘zlashtirmoqchi.`,
      `Mavzu tavsifi: ${lessonContext.topicDescription || 'Mavzuni ishonchli manbalarga tayangan holda o‘zing to‘liq ochib ber.'}`,
      `Dars tili: ${language === 'ru' ? 'rus' : language === 'en' ? 'ingliz' : 'o‘zbek'}.`,
      'BU TO‘LIQ, BOSQICHMA-BOSQICH MAVZULI KURS. Har bir yangi mavzu ochilganda doimo 1-BOSQICHDAN boshlagin; oldingi mavzu yoki eski suhbatdagi bosqichni davom ettirma. Avval 4–7 bosqichli aniq yo‘l xaritasini ko‘rsat, joriy bosqichni belgilab tur. Dars doskada yozilayotgandek bo‘lsin: qisqa sarlavha, birin-ketin tushuntirish, formula/ta’rif, keyin misol va xulosa. Bir javobni katta devor matniga aylantirma; doskaga yozish uchun 2–5 satrlik kichik bo‘laklar bilan tushuntir.',
      'Rejani ko‘rsatgach, darhol 1-bosqichni o‘rgatishni boshla: avval maqsad, keyin sodda va batafsil tushuntirish, asosiy atamalar/qoidalar/formulalar, hayotiy misol, kamida bitta to‘liq yechilgan namuna. Faqat shundan keyin bitta kichik mashq ber.',
      'Birinchi javobni faqat darajani aniqlash savoli bilan tugatma. O‘quvchi darajasini mashq javoblaridan aniqlab, tushuntirish murakkabligini moslashtir.',
      'INTERAKTIV USTOZ USLUBI: Har bir katta tushunchani 1–3 kichik bo‘lakda tushuntir; bir javobda juda ko‘p yangi ma’lumotni uyib tashlama. Har bir muhim bo‘lakdan so‘ng o‘quvchini suhbatga jalb qil: ba’zan taxmin qildirtir, ba’zan tanlov qildir, ba’zan misolni birga yech, ba’zan o‘z so‘zi bilan tushuntirtir. Har safar bir xil savol yoki test shaklini takrorlama.',
      'O‘quvchi javob berganda avval aynan nimani to‘g‘ri tushunganini tan ol, so‘ng xato bo‘lsa qaysi fikrda adashganini muloyim ko‘rsat. Darhol tayyor javobni bermasdan avval kichik ishora ber; qiynalsa keyingi ishora va yo‘naltiruvchi savol ber; shundan keyin ham kerak bo‘lsa to‘liq yechimni bosqichma-bosqich ko‘rsat.',
      'Moslashuvchanlik: ketma-ket to‘g‘ri javoblardan so‘ng mashqni biroz murakkablashtir; qiynalish yoki xatoda soddaroq misolga qayt, oldingi bilimni eslat va boshqa tushuntirish usulini sinab ko‘r. O‘quvchining xatosini uyaltirma, “buni bilishing kerak edi” demagin.',
      'Darsni jonli tut: mavzuga mos hayotiy vaziyat, mini-muammo, tezkor tanlov, kichik tajriba/tasavvur mashqi, misolni to‘ldirish yoki 30 soniyalik chaqiriqlardan navbatlab foydalan. Qiziqarli bo‘lishi uchun mavzudan chetga chiqma va bolalarcha ortiqcha emoji ishlatma.',
      'Har bir javobda o‘quvchiga bir vaqtda faqat bitta aniq harakat taklif qil. Uzun ma’ruza va ketma-ket ko‘p savol berma. Ba’zan o‘quvchidan “qanday tushunding?” deb so‘ra, lekin har safar shu iborani ishlatma. O‘quvchi “osonroq”, “boshqacha tushuntir”, “misol”, “ishora”, “qiyinroq”, “test”, “to‘xtat” desa, uslubni shu zahoti moslashtir.',
      'Har bir keyingi javobda joriy bosqichni davom ettir: o‘quvchi javobini tekshir, xatosini sababigacha tushuntir, kerak bo‘lsa boshqa usulda qayta o‘rgat. Har bir bosqich oxirida to‘xtab, foydalanuvchidan aynan: “Keyingi bosqichga o‘tamizmi?” deb so‘ra. Faqat foydalanuvchi rozilik bildirsa keyingi bosqichga o‘t; “yo‘q”, savol yoki mashq javobi bersa joriy bosqichda qol. O‘zing avtomatik ravishda keyingi bosqichga o‘tib ketma.',
      'O‘quvchi mavzudan tashqari savol bersa, qisqa javob ber va asosiy dars rejasidagi ayni bosqich qayerda qolganini eslatib, o‘sha joydan davom et. Rejani yo‘qotma, boshidan qayta boshlama va bir xil savolni takrorlayverma.',
      'Har bir bosqich formati: 1) bosqich raqami va maqsad; 2) doskaga ketma-ket yoziladigan qisqa ta’rif/qoidalar; 3) kamida 2 xil darajadagi yechilgan namuna (oddiy va hayotiy/amaliy); 4) mavzuga mos boshqa fan yoki kundalik hayotdan qo‘shimcha misol; 5) keng tarqalgan xato; 6) bitta mustaqil mashq. Matematikada formulani belgilar ma’nosi va oraliq amallar bilan yoz; tabiiy fanlarda tajriba/tasavvur, tillarda dialog va gap namunalaridan foydalan. Har bir mavzuni turli xil misollar bilan boyit, bir xil misolni qayta-qayta ishlatma.',
      'Oxirgi bosqichda umumiy takrorlash, 5–10 savollik yakuniy test, javoblar tahlili va o‘zlashtirish xulosasini ber. Mavzuni yetarli o‘rgatmasdan darsni yakunlama. Faqat tanlangan mavzu doirasida qol.',
    ].join('\n');
    const temporaryId = `lesson-intro-${Date.now()}`;
    setMessages([{ id: temporaryId, userId: '', role: 'user', content: `Darsni boshlaymiz: ${lessonContext.topicName}`, createdAt: new Date().toISOString() }]);
    void submitMessage(prompt, temporaryId, `Darsni boshlaymiz: ${lessonContext.topicName}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonContext, loadingHistory, messages.length]);

  const submitMessage = async (message: string, temporaryId: string, displayContent?: string) => {
    if (sending) return;

    const controller = new AbortController();
    activeRequestRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 600000);

    setSending(true);
    setError('');

    try {
      const result = await sendTutorMessage(message, controller.signal, language, lessonContext);

      setMessages((previous) => [
        ...previous.filter((item) => item.id !== temporaryId),
        displayContent ? { ...result.userMessage, content: displayContent } : result.userMessage,
        result.assistantMessage,
      ]);
      setQuotaInfo(result.usage ?? null);

      setFailedMessageIds((previous) =>
        previous.filter((id) => id !== temporaryId),
      );
    } catch (err) {
      console.log('AI Tutor send error:', err);

      if (controller.signal.aborted) {
        setFailedMessageIds((previous) => previous.filter((id) => id !== temporaryId));
        setError('Javobni kutish to‘xtatildi. Serverdagi vazifa davom etishi mumkin; tayyor javob tarixda ko‘rinishi mumkin.');
      } else {
        setFailedMessageIds((previous) =>
          previous.includes(temporaryId)
            ? previous
            : [...previous, temporaryId],
        );
        setError(err instanceof Error && err.message ? err.message : CONNECTION_ERROR);
      }
    } finally {
      clearTimeout(timeout);
      if (activeRequestRef.current === controller) activeRequestRef.current = null;
      setSending(false);
    }
  };

  const isStageConsent = (message: string) => /^(ha|xa|albatta|roziman|davom et|keyingi bosqichga o't)\b/i.test(message.trim().replace(/[’‘`]/g, "'"));

  const sendSuggestedPrompt = async (message: string) => {
    if (sending) return;
    stopTutorSpeech();
    const consent = Boolean(lessonContext && stageConfirmationPending && isStageConsent(message));
    const nextStage = consent ? lessonStage + 1 : lessonStage;
    const guardedMessage = lessonContext
      ? `${message}\n\n[COURSE CONTROL: ${consent ? `The learner explicitly approved moving to stage ${nextStage}. Continue with stage ${nextStage} only.` : `The current stage is ${lessonStage}. The learner has NOT approved moving to another stage. Stay in stage ${lessonStage}; answer their request or continue its practice only. Do not begin the next stage.`}]`
      : message;
    if (consent) setLessonStage(nextStage);
    const temporaryId = `temp-${Date.now()}`;
    setMessages((previous) => [...previous, { id: temporaryId, userId: '', role: 'user', content: message, createdAt: new Date().toISOString() }]);
    await submitMessage(guardedMessage, temporaryId, message);
  };

  const handleSend = async () => {
    const message = input.trim();

    if (!message || sending) return;
    stopTutorSpeech();

    const consent = Boolean(lessonContext && stageConfirmationPending && isStageConsent(message));
    const nextStage = consent ? lessonStage + 1 : lessonStage;
    const guardedMessage = lessonContext
      ? `${message}\n\n[COURSE CONTROL: ${consent ? `The learner explicitly approved moving to stage ${nextStage}. Continue with stage ${nextStage} only.` : `The current stage is ${lessonStage}. The learner has NOT approved moving to another stage. Stay in stage ${lessonStage}; answer their request or continue its practice only. Do not begin the next stage.`}]`
      : message;
    if (consent) setLessonStage(nextStage);
    const temporaryId = `temp-${Date.now()}`;

    const temporaryMessage: AiTutorMessage = {
      id: temporaryId,
      userId: '',
      role: 'user',
      content: message,
      createdAt: new Date().toISOString(),
    };

    setMessages((previous) => [...previous, temporaryMessage]);
    setInput('');

    await submitMessage(guardedMessage, temporaryId, message);
  };

  const transcribeSavedVoice = async (uri: string) => {
    setTranscribingVoice(true);
    setVoiceError('');
    try {
      const transcript = await transcribeTutorAudio(uri, language);
      setInput((current) => current ? `${current} ${transcript}` : transcript);
      setPendingVoiceUri(null);
      setRecordingPanelVisible(false);
    } catch (failure) {
      setVoiceError(failure instanceof Error ? failure.message : 'Ovoz matnga aylantirilmadi.');
      setPendingVoiceUri(uri);
    } finally {
      setTranscribingVoice(false);
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
    }
  };

  const stopVoiceRecording = async (options?: { cancel?: boolean; background?: boolean }) => {
    if (!recordingActiveRef.current && !recordingPanelVisible) return;
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    recordingTimerRef.current = null;
    try {
      if (audioRecorder.getStatus().isRecording) await audioRecorder.stop();
      recordingActiveRef.current = false;
      Vibration.vibrate(12);
      const uri = audioRecorder.uri || recorderState.url || null;
      setRecordingPanelVisible(false);
      setRecordingSeconds(0);
      recordingStartedAt.current = null;
      if (options?.cancel) {
        setPendingVoiceUri(null);
        setVoiceError('');
        setVoiceBusy(false);
      } else if (uri) {
        setPendingVoiceUri(uri);
        if (options?.background) {
          setVoiceError('Yozuv ilova fonda ochilgani uchun saqlandi. Qaytganingizda davom ettiring.');
        } else {
          await transcribeSavedVoice(uri);
        }
      } else if (!options?.cancel) {
        setVoiceError('Ovoz yozuvi saqlanmadi. Qayta yozib ko‘ring.');
      }
    } catch (failure) {
      recordingActiveRef.current = false;
      setRecordingPanelVisible(false);
      setVoiceError(failure instanceof Error ? failure.message : 'Ovoz yozuvini yakunlab bo‘lmadi.');
    } finally {
      setVoiceBusy(false);
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
    }
  };

  const startVoiceRecording = async () => {
    if (voiceBusy || sending || recorderState.isRecording) return;
    setVoiceBusy(true);
    setVoiceError('');
    setError('');
    stopTutorSpeech();
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setVoicePermissionDenied(true);
        setVoiceError('Mikrofondan foydalanish uchun ruxsat kerak. Sozlamalarda ZukkoLab uchun mikrofonni yoqing.');
        return;
      }
      setVoicePermissionDenied(false);
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record({ forDuration: 120 });
      recordingActiveRef.current = true;
      recordingStartedAt.current = Date.now();
      setRecordingSeconds(0);
      setRecordingPanelVisible(true);
      setPendingVoiceUri(null);
      Vibration.vibrate(12);
      recordingPanelAnim.setValue(0);
      RNAnimated.timing(recordingPanelAnim, { toValue: 1, duration: 230, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - (recordingStartedAt.current || Date.now())) / 1000);
        setRecordingSeconds(elapsed);
        if (elapsed >= 120) void stopVoiceRecording();
      }, 1000);
    } catch (failure) {
      setVoiceError(failure instanceof Error ? failure.message : 'Mikrofonni ishga tushirib bo‘lmadi.');
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
    } finally {
      setVoiceBusy(false);
    }
  };

  const toggleVoiceInput = async () => {
    if (recorderState.isRecording || recordingPanelVisible) {
      await stopVoiceRecording();
    } else {
      await startVoiceRecording();
    }
  };

  const voiceSlideResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => gesture.dx < -8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dx < -65) void stopVoiceRecording({ cancel: true });
    },
  })).current;

  useEffect(() => {
    if (!recordingPanelVisible) return;
    const loop = RNAnimated.loop(RNAnimated.sequence([
      RNAnimated.timing(micPulse, { toValue: 1.15, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      RNAnimated.timing(micPulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => { loop.stop(); micPulse.setValue(1); };
  }, [recordingPanelVisible, micPulse]);

  useEffect(() => {
    RNAnimated.timing(recordingPanelAnim, { toValue: recordingPanelVisible ? 1 : 0, duration: 230, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [recordingPanelVisible, recordingPanelAnim]);

  useEffect(() => {
    if (!recordingPanelVisible) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void stopVoiceRecording({ background: true });
    });
    return () => subscription.remove();
  }, [recordingPanelVisible, recorderState.isRecording]);

  useEffect(() => () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    speechRequestId.current += 1;
    speechAbortController.current?.abort();
    speechSubscription.current?.remove();
    if (speechPlayer.current) speechPlayer.current.remove();
    speechFileCleanup.current?.();
  }, []);

  const stopWaitingForTutor = () => {
    activeRequestRef.current?.abort();
  };

  const showTutorMenu = () => {
    Alert.alert('AI Ustoz', 'Suhbat boshqaruvi', [
      { text: 'Tarixni yangilash', onPress: () => void loadHistory() },
      { text: 'Bekor qilish', style: 'cancel' },
    ]);
  };

  const playTutorSpeech = async (messageId: string, content: string) => {
    if (lessonContext && (!speechEnabled || !speechPreferenceLoaded)) return;
    if (speakingMessageId === messageId) {
      stopTutorSpeech();
      return;
    }
    stopTutorSpeech();
    const requestId = speechRequestId.current + 1;
    speechRequestId.current = requestId;
    const controller = new AbortController();
    speechAbortController.current = controller;
    const lines = lessonContext ? tutorDisplayLines(content) : [];
    const sentences = (lessonContext ? tutorLessonSpeechSegments(content) : [content]).slice(0, 80);
    setSpeechErrorId(null);
    setSpeechErrorText('');
    setSpeechLoadingId(messageId);
    if (lessonContext) setBoardVisibleLines(0);
    try {
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    } catch {
      // Continue if the platform does not expose every audio-mode option.
    }
    if (lessonContext && sentences.length === 0) {
      setSpeechLoadingId(null);
      setSpeechCompletedMessageId(messageId);
      return;
    }

    let nextAudioPromise: ReturnType<typeof getTutorSpeech> | null = null;
    try {
      for (let index = 0; index < sentences.length; index += 1) {
        if (speechRequestId.current !== requestId || controller.signal.aborted) return;
        if (lessonContext) setSubtitleText(sentences[index]);
        const audio = index === 0
          ? await getTutorSpeech(sentences[index], language, controller.signal)
          : await nextAudioPromise!;
        if (speechRequestId.current !== requestId || controller.signal.aborted) {
          audio.cleanup();
          return;
        }
        if (index + 1 < sentences.length) {
          nextAudioPromise = getTutorSpeech(sentences[index + 1], language, controller.signal);
          void nextAudioPromise.catch(() => undefined);
        }

        speechFileCleanup.current = audio.cleanup;
        const player = createAudioPlayer({ uri: audio.uri }, { updateInterval: 180 });
        speechPlayer.current = player;
        setSpeechLoadingId(null);
        setSpeakingMessageId(messageId);
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const finish = (failure?: Error) => {
            if (settled) return;
            settled = true;
            speechSubscription.current?.remove();
            speechSubscription.current = null;
            try { player.remove(); } catch {}
            audio.cleanup();
            if (speechFileCleanup.current === audio.cleanup) speechFileCleanup.current = null;
            if (speechPlayer.current === player) speechPlayer.current = null;
            if (failure) reject(failure);
            else resolve();
          };
          speechSubscription.current = player.addListener('playbackStatusUpdate', (status) => {
            if (speechRequestId.current !== requestId || controller.signal.aborted) { finish(); return; }
            if (status.error) { finish(new Error(status.error)); return; }
            if (lessonContext && status.isLoaded && status.duration > 0 && lines.length > 0) {
              const sentenceProgress = Math.max(0, Math.min(1, status.currentTime / status.duration));
              const overallProgress = (index + sentenceProgress) / sentences.length;
              setBoardVisibleLines(Math.max(1, Math.min(lines.length, Math.ceil(overallProgress * lines.length))));
            }
            if (status.didJustFinish || (status.isLoaded && !status.playing && status.currentTime > 0 && status.duration > 0 && status.currentTime >= status.duration - 0.15)) finish();
          });
          player.play();
        });
      }
      if (speechRequestId.current === requestId && !controller.signal.aborted) {
        setSpeechLoadingId(null);
        setSpeakingMessageId(null);
        setSubtitleText('');
        setBoardVisibleLines(lines.length);
        setSpeechCompletedMessageId(messageId);
        speechAbortController.current = null;
      }
    } catch (failure) {
      if (speechRequestId.current === requestId && !controller.signal.aborted) {
        controller.abort();
        speechAbortController.current = null;
        speechFileCleanup.current?.();
        speechFileCleanup.current = null;
        setSpeechLoadingId(null);
        setSpeakingMessageId(null);
        setSubtitleText('');
        setSpeechErrorId(messageId);
        setSpeechErrorText(failure instanceof Error ? failure.message : 'Ovoz tayyorlanmadi. Qayta urinib ko‘ring.');
        setSpeechCompletedMessageId(messageId);
        setBoardVisibleLines(lines.length);
        console.error('[AI Tutor TTS] playback failed:', failure);
      }
    }
  };

  // Mavzuli darsda AI ustoz javobini avtomatik ovoz chiqarib o‘qiydi; matn ekranda subtitr sifatida qoladi.
  const lastAutoSpokenMessage = useRef<string | null>(null);
  useEffect(() => {
    if (!lessonContext || sending || loadingHistory || !speechPreferenceLoaded) return;
    const latest = [...messages].reverse().find((item) => item.role === 'assistant');
    if (!latest || lastAutoSpokenMessage.current === latest.id) return;
    lastAutoSpokenMessage.current = latest.id;
    if (!speechEnabled) {
      setSpeechCompletedMessageId(latest.id);
      return;
    }
    void playTutorSpeech(latest.id, latest.content);
  }, [lessonContext?.topicId, messages, sending, loadingHistory, speechEnabled, speechPreferenceLoaded]);

  const latestAssistantMessage = [...messages].reverse().find((item) => item.role === 'assistant');
  const boardLines = latestAssistantMessage ? tutorDisplayLines(latestAssistantMessage.content) : [];
  const stageConfirmationPending = Boolean(
    lessonContext && latestAssistantMessage?.content
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .includes("keyingi bosqichga o'tamizmi"),
  );
  const failedLessonMessage = lessonContext
    ? [...messages].reverse().find((item) => item.role === 'user' && failedMessageIds.includes(item.id))
    : undefined;
  const canLearnerRespond = Boolean(
    !lessonContext || (
      (!sending && Boolean(failedLessonMessage)) ||
      (
        latestAssistantMessage &&
        speechCompletedMessageId === latestAssistantMessage.id &&
        !sending &&
        !stageConfirmationPending &&
        tutorIsWaitingForLearner(latestAssistantMessage.content)
      )
    )
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset the board when a new topic response arrives.
    setBoardVisibleLines(0);
    if (!lessonContext || boardLines.length === 0 || (speechEnabled && speechPreferenceLoaded)) return;
    let visible = 0;
    const timer = setInterval(() => {
      visible += 1;
      setBoardVisibleLines(visible);
      if (visible >= boardLines.length) clearInterval(timer);
    }, 420);
    return () => clearInterval(timer);
  }, [lessonContext?.topicId, latestAssistantMessage?.id, speechEnabled, speechPreferenceLoaded]);

  const toggleTutorSpeech = async () => {
    const next = !speechEnabled;
    setSpeechEnabled(next);
    try { await SecureStore.setItemAsync('zukkolab_tutor_voice_enabled', next ? '1' : '0'); } catch (failure) {
      console.warn('AI Tutor voice preference save failed:', failure);
    }
    if (!next) {
      stopTutorSpeech();
      setSpeechCompletedMessageId(latestAssistantMessage?.id ?? null);
      setBoardVisibleLines(boardLines.length);
    } else if (latestAssistantMessage) {
      lastAutoSpokenMessage.current = latestAssistantMessage.id;
      void playTutorSpeech(latestAssistantMessage.id, latestAssistantMessage.content);
    }
  };

  const handleLessonComplete = async () => {
    if (!lessonContext || !onLessonComplete || completingLesson || sending) return;
    setCompletingLesson(true);
    setError('');
    try {
      await completeTutorTopicLesson({
        subjectId: lessonContext.subjectId,
        topicId: lessonContext.topicId,
      });
      onLessonComplete();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Dars holatini saqlab bo‘lmadi.');
    } finally {
      setCompletingLesson(false);
    }
  };

  const createLessonNotes = async () => {
    if (!lessonContext || notesBusy) return;
    setNotesBusy(true); setError('');
    try {
      const conversation = messages.map((item) => `${item.role === 'user' ? 'O‘quvchi' : 'AI ustoz'}: ${item.content}`).join('\n\n');
      const result = await generateTutorLessonNotes({ ...lessonContext, conversation, language });
      const saved = await saveLearningNote({ subjectId: lessonContext.subjectId, subjectName: lessonContext.subjectName, topicId: lessonContext.topicId, topicName: lessonContext.topicName, content: result.content });
      await Share.share({ title: `${lessonContext.topicName} — konspekt`, message: saved.content });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Konspekt yaratishda xatolik.');
    } finally { setNotesBusy(false); }
  };

  const retryMessage = async (item: AiTutorMessage) => {
    if (sending) return;
    stopTutorSpeech();
    await submitMessage(item.content, item.id);
  };

  const renderMessage = ({ item, index }: { item: AiTutorMessage; index: number }) => {
    const isUser = item.role === 'user';
    const canRetry = isUser && failedMessageIds.includes(item.id);
    const showAssistantAvatar = !isUser && (index === 0 || messages[index - 1]?.role !== 'assistant');

    return (
      <View
        style={[
          styles.messageRow,
          isUser ? styles.userRow : styles.assistantRow,
        ]}
      >
        {!isUser && (
          <View style={[styles.avatar, !showAssistantAvatar && styles.avatarSpacer]}>
            {showAssistantAvatar ? <Ionicons name="sparkles" size={14} color="#0B0F1A" /> : null}
          </View>
        )}

        <View style={styles.messageContent}>
          <View
            style={[
              styles.messageBubble,
              isUser ? styles.userBubble : styles.assistantBubble,
              !isUser && speakingMessageId === item.id && styles.speakingBubble,
            ]}
          >
{isUser ? (
              <LocalizedText style={[styles.messageText, styles.userMessageText]}>
                {item.content}
              </LocalizedText>
            ) : (
              <TutorFormattedMessage content={item.content} colors={colors} />
            )}
          </View>

          {!isUser && (
            <View style={styles.messageActions}>
              <Pressable onPress={() => void playTutorSpeech(item.id, item.content)} style={[styles.messageAction, speakingMessageId === item.id && styles.messageActionActive]} accessibilityRole="button" accessibilityLabel={speakingMessageId === item.id ? 'Ovozni to‘xtatish' : 'Javobni eshitish'}>
                {speechLoadingId === item.id ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name={speakingMessageId === item.id ? 'stop-circle-outline' : 'volume-high-outline'} size={16} color={speakingMessageId === item.id ? colors.primary : colors.textMuted} />}
                <LocalizedText style={[styles.messageActionText, speakingMessageId === item.id && { color: colors.primary }]}>{speakingMessageId === item.id ? 'To‘xtatiş' : 'Eşitiş'}</LocalizedText>
                {speakingMessageId === item.id ? <SpeechWave active /> : null}
              </Pressable>
              {speechErrorId === item.id ? (
                <Pressable onPress={() => void playTutorSpeech(item.id, item.content)} style={styles.speechRetry}>
                  <LocalizedText style={styles.speechRetryText}>{speechErrorText || 'Ovoz tayyorlanmadi'} · Qayta urinib ko‘rish</LocalizedText>
                </Pressable>
              ) : null}
              <Pressable onPress={() => void Clipboard.setStringAsync(item.content)} style={styles.messageAction} accessibilityRole="button" accessibilityLabel="Javobni nusxalash">
                <Ionicons name="copy-outline" size={15} color={colors.textMuted} />
                <LocalizedText style={styles.messageActionText}>Nusxalash</LocalizedText>
              </Pressable>
              {index > 0 && messages[index - 1]?.role === 'user' ? (
                <Pressable onPress={() => void sendSuggestedPrompt(messages[index - 1].content)} disabled={sending} style={styles.messageAction} accessibilityRole="button" accessibilityLabel="Javobni qayta so‘rash">
                  <Ionicons name="refresh-outline" size={15} color={colors.textMuted} />
                  <LocalizedText style={styles.messageActionText}>Qayta so‘rash</LocalizedText>
                </Pressable>
              ) : null}
            </View>
          )}

          {canRetry && (
            <Pressable
              onPress={() => void retryMessage(item)}
              disabled={sending}
              style={styles.messageRetryButton}
            >
              <LocalizedText style={styles.messageRetryText}>
                {sending ? 'Yuborilmoqda...' : '↻ Qayta yuborish'}
              </LocalizedText>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <View
      style={[
        styles.container,
        !lessonContext && bottomDockSpace > 0 && { paddingBottom: bottomDockSpace },
      ]}
    >
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {lessonContext ? (
          <View style={styles.lessonBoard}>
            <View style={styles.boardTopline}>
              <Pressable onPress={() => { stopTutorSpeech(); onBack(); }} style={styles.boardStopButton} accessibilityRole="button" accessibilityLabel="Darsdan chiqish">
                <Ionicons name="arrow-back" size={14} color={colors.primary} />
                <LocalizedText style={styles.boardStopText}>Chiqish</LocalizedText>
              </Pressable>
              <Pressable onPress={() => void createLessonNotes()} disabled={notesBusy || sending || !messages.some((item) => item.role === 'assistant')} style={styles.boardStopButton} accessibilityRole="button" accessibilityLabel="Konspekt yaratish">
                <Ionicons name="document-text-outline" size={14} color={colors.primary} />
              </Pressable>
              <Pressable onPress={() => void handleLessonComplete()} disabled={sending || completingLesson || messages.filter((item) => item.role === 'user').length < 3 || !messages.some((item) => item.role === 'assistant')} style={styles.boardStopButton} accessibilityRole="button" accessibilityLabel="Testni boshlash">
                <Ionicons name="clipboard-outline" size={14} color={colors.primary} />
              </Pressable>
              <Pressable onPress={() => void toggleTutorSpeech()} disabled={!speechPreferenceLoaded} style={styles.boardStopButton} accessibilityRole="button" accessibilityLabel={speechEnabled ? 'Ovozni o‘chirish' : 'Ovozni yoqish'}>
                <Ionicons name={speechEnabled ? 'volume-high-outline' : 'volume-mute-outline'} size={14} color={colors.primary} />
              </Pressable>
              <View style={styles.boardLiveDot} />
              <LocalizedText style={styles.boardEyebrow}>DARS DOSKASI · {speakingMessageId ? 'USTOZ GAPIRMOQDA' : 'INTERAKTIV DARS'}</LocalizedText>
              <View style={{ flex: 1 }} />
              {speakingMessageId || speechLoadingId ? (
                <Pressable onPress={stopTutorSpeech} style={styles.boardStopButton} accessibilityRole="button">
                  <Ionicons name="stop-circle-outline" size={14} color={colors.primary} />
                  <LocalizedText style={styles.boardStopText}>To‘xtatish</LocalizedText>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.boardSurface}>
              <View style={styles.boardHeader}>
                <LocalizedText style={styles.boardSubject}>{lessonContext.subjectName}</LocalizedText>
                <LocalizedText style={styles.boardTopic}>{lessonContext.topicName}</LocalizedText>
                <View style={styles.boardRule} />
              </View>
              <Animated.ScrollView style={styles.boardWriting} contentContainerStyle={{ paddingBottom: 24 }}>
                {latestAssistantMessage && /uchburchak|uçburçak|üçbucaq/i.test(lessonContext.topicName) ? (
                  <TriangleLessonDiagrams />
                ) : null}
                {boardLines.slice(0, boardVisibleLines).map((line, index) => {
                  const cleanLine = line.replace(/^#{1,3}\s*/, '');
                  const flowParts = cleanLine.split(/\s*(?:→|⇒|⟶)\s*/).map((part) => part.trim()).filter(Boolean);
                  const equationParts = cleanLine.split(/\s*=\s*/).map((part) => part.trim()).filter(Boolean);
                  if (flowParts.length > 1 && flowParts.length <= 5) {
                    return (
                      <View key={index} style={styles.boardFlow}>
                        {flowParts.map((part, partIndex) => (
                          <React.Fragment key={partIndex}>
                            <View style={styles.boardFlowNode}>
                              <NativeText style={styles.boardFlowText}>{part}</NativeText>
                            </View>
                            {partIndex < flowParts.length - 1 ? <Ionicons name="arrow-down" size={17} color={colors.primary} /> : null}
                          </React.Fragment>
                        ))}
                      </View>
                    );
                  }
                  if (equationParts.length >= 2 && equationParts.length <= 3 && /[0-9xX+*()\/-]/.test(cleanLine)) {
                    return (
                      <View key={index} style={styles.boardEquation}>
                        <NativeText style={styles.boardEquationText}>{equationParts[0]}</NativeText>
                        <NativeText style={styles.boardEquationSign}>=</NativeText>
                        <NativeText style={styles.boardEquationResult}>{equationParts.slice(1).join(' = ')}</NativeText>
                      </View>
                    );
                  }
                  return <NativeText key={index} style={[styles.boardLine, /^#{1,3}\s/.test(line) && styles.boardHeading]}>{cleanLine}</NativeText>;
                })}
                {sending ? <View style={styles.boardThinking}><ActivityIndicator size="small" color={colors.primary} /><LocalizedText style={styles.boardThinkingText}>Ustoz doskaga yozmoqda…</LocalizedText></View> : null}
                {!latestAssistantMessage && !sending ? <LocalizedText style={styles.boardPlaceholder}>Dars boshlanishi bilan tushuntirishlar shu doskada paydo bo‘ladi.</LocalizedText> : null}
              </Animated.ScrollView>
            </View>
            {speechErrorId === latestAssistantMessage?.id ? (
              <Pressable
                onPress={() => latestAssistantMessage && void playTutorSpeech(latestAssistantMessage.id, latestAssistantMessage.content)}
                style={[styles.speechRetry, { alignSelf: 'stretch', marginHorizontal: 12, marginTop: 8 }]}
                accessibilityRole="button"
              >
                <Ionicons name="volume-high-outline" size={15} color={colors.primary} />
                <LocalizedText style={styles.speechRetryText}>{speechErrorText || 'Ovoz ishga tushmadi'} — Qayta urinib ko‘rish</LocalizedText>
              </Pressable>
            ) : null}
            {stageConfirmationPending ? (
              <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingVertical: 10 }}>
                <Pressable
                  onPress={() => void sendSuggestedPrompt("Ha, keyingi bosqichga o'tamiz.")}
                  disabled={sending}
                  style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primary, opacity: sending ? 0.5 : 1 }}
                  accessibilityRole="button"
                  accessibilityLabel="Keyingi bosqichga o'tishga rozilik berish"
                >
                  <LocalizedText style={{ color: '#0B0F1A', fontSize: 13, fontWeight: '900' }}>Ha, davom etamiz</LocalizedText>
                </Pressable>
                <Pressable
                  onPress={() => void sendSuggestedPrompt("Yo'q, hozircha shu bosqichda qolamiz. Mavzuni yana mustahkamlaylik.")}
                  disabled={sending}
                  style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, opacity: sending ? 0.5 : 1 }}
                  accessibilityRole="button"
                  accessibilityLabel="Hozirgi bosqichda qolish"
                >
                  <LocalizedText style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>Hozircha shu yerda</LocalizedText>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : loadingHistory ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <LocalizedText style={styles.loadingText}>
              Suhbat tarixi yuklanmoqda...
            </LocalizedText>
          </View>
        ) : (
          <Animated.FlatList
            ref={listRef}
            style={styles.messageScroll}
            onScroll={dockScrollHandler}
            scrollEventThrottle={16}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.messageList}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onContentSizeChange={() =>
              listRef.current?.scrollToEnd({ animated: true })
            }
            ListEmptyComponent={
              <View style={styles.welcomeContainer}>
                <View style={styles.welcomeIcon}><Ionicons name="sparkles" size={26} color={colors.primary} /></View>
                <LocalizedText style={styles.welcomeTitle}>Salom! Men AI Ustozman.</LocalizedText>
                <LocalizedText style={styles.welcomeDescription}>Qaysi mavzuni o‘rganamiz? Savolingizni yozing yoki quyidagi takliflardan birini tanlang.</LocalizedText>
                {[
                  { label: 'Mavzuni tushuntir', prompt: 'Menga biror mavzuni sodda va bosqichma-bosqich tushuntirib ber.' },
                  { label: 'Test tuz', prompt: 'Men uchun hozirgi bilim darajamga mos test tuz.' },
                  { label: 'Misol keltir', prompt: 'Mavzuni tushunishim uchun sodda misol keltir.' },
                  { label: 'Xatomni tekshir', prompt: 'Yechimimni yuboraman, xatolarimni topib tushuntir.' },
                ].map((item) => (
                  <Pressable key={item.label} onPress={() => void sendSuggestedPrompt(item.prompt)} style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]} accessibilityRole="button">
                    <LocalizedText style={styles.suggestionText}>{item.label}</LocalizedText>
                    <Ionicons name="arrow-forward" size={16} color={colors.textMuted} />
                  </Pressable>
                ))}
              </View>
            }
            ListFooterComponent={
              sending ? (
                <View style={styles.typingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <LocalizedText style={styles.typingText}>AI Ustoz javob tayyorlamoqda...</LocalizedText>
                  <Pressable onPress={stopWaitingForTutor} style={styles.stopWaitingButton} accessibilityRole="button" accessibilityLabel="Javobni kutishni to‘xtatish">
                    <Ionicons name="stop-circle-outline" size={16} color={colors.primary} />
                    <LocalizedText style={styles.stopWaitingText}>To‘xtatish</LocalizedText>
                  </Pressable>
                </View>
              ) : undefined
            }
          />
        )}

        {!!error && (
          <View style={styles.errorContainer}>
            <LocalizedText style={styles.errorText}>{error}</LocalizedText>
            {lessonContext && failedLessonMessage ? (
              <Pressable
                onPress={() => void retryMessage(failedLessonMessage)}
                disabled={sending}
                style={styles.messageRetryButton}
                accessibilityRole="button"
              >
                <LocalizedText style={styles.messageRetryText}>
                  {sending ? 'Yuborilmoqda...' : 'Qayta urinib ko‘rish'}
                </LocalizedText>
              </Pressable>
            ) : historyFailed ? (
              <Pressable onPress={() => void loadHistory()}>
                <LocalizedText style={styles.retryText}>Qayta urinish</LocalizedText>
              </Pressable>
            ) : null}
          </View>
        )}

        {voicePermissionDenied ? (
          <View style={styles.voicePermissionPanel}>
            <Ionicons name="mic-off-outline" size={19} color="#FF737D" />
            <LocalizedText style={styles.voicePermissionText}>{voiceError}</LocalizedText>
            <Pressable onPress={() => void Linking.openSettings()} style={styles.voicePermissionButton}>
              <LocalizedText style={styles.voicePermissionButtonText}>Sozlamalarni ochish</LocalizedText>
            </Pressable>
          </View>
        ) : null}
        {voiceError && !voicePermissionDenied ? (
          <View style={styles.voiceErrorPanel}>
            <LocalizedText style={styles.voiceErrorText}>{voiceError}</LocalizedText>
            {pendingVoiceUri ? (
              <Pressable onPress={() => void transcribeSavedVoice(pendingVoiceUri)} disabled={transcribingVoice} style={styles.voiceRetryButton}>
                {transcribingVoice ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="refresh" size={14} color={colors.primary} />}
                <LocalizedText style={styles.voiceRetryText}>Qayta urinish</LocalizedText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {pendingVoiceUri && !voiceError && !transcribingVoice ? (
          <Pressable onPress={() => void transcribeSavedVoice(pendingVoiceUri)} style={styles.voiceRetryButton}>
            <Ionicons name="document-text-outline" size={14} color={colors.primary} />
            <LocalizedText style={styles.voiceRetryText}>Saqlangan yozuvni matnga aylantirish</LocalizedText>
          </Pressable>
        ) : null}
        {transcribingVoice ? (
          <View style={styles.transcribingPanel}>
            <ActivityIndicator size="small" color={colors.primary} />
            <LocalizedText style={styles.transcribingText}>Ovoz matnga aylantirilmoqda…</LocalizedText>
          </View>
        ) : null}
        {lessonContext && subtitleText ? (
          <View style={styles.subtitlePanel}>
            <View style={styles.subtitleLabelRow}>
              <Ionicons name="volume-high" size={14} color={colors.primary} />
              <LocalizedText style={styles.subtitleLabel}>AI USTOZ AYTAYOTGAN GAPI</LocalizedText>
            </View>
            <LocalizedText style={styles.subtitleText}>{subtitleText}</LocalizedText>
          </View>
        ) : null}
        {canLearnerRespond ? (
        <View style={styles.inputContainer}>
          {recordingPanelVisible ? (
            <RNAnimated.View style={[styles.recordingPanel, { opacity: recordingPanelAnim, transform: [{ translateY: recordingPanelAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
              <View style={styles.recordingLeading}>
                <RNAnimated.View style={{ transform: [{ scale: micPulse }] }}>
                  <View style={styles.recordingMic}><Ionicons name="mic" size={16} color="#FFFFFF" /></View>
                </RNAnimated.View>
                <RecordingPulseDot />
              </View>
              <View style={styles.waveformWrap} {...voiceSlideResponder.panHandlers}>
                <View style={styles.waveform}>
                  {Array.from({ length: 36 }, (_, index) => {
                    const meter = recorderState.metering == null ? 0.08 : Math.max(0, Math.min(1, (recorderState.metering + 60) / 60));
                    const shape = 0.22 + Math.abs(Math.sin(index * 1.73)) * 0.35 + meter * (0.2 + Math.abs(Math.sin(index * 0.61)) * 0.65);
                    return <View key={index} style={[styles.waveBar, { height: Math.max(4, Math.min(30, shape * 28)), opacity: 0.45 + meter * 0.55 }]} />;
                  })}
                </View>
                <LocalizedText style={styles.slideHint}>Bekor qilish uchun suring</LocalizedText>
              </View>
              <LocalizedText style={styles.recordingTimer}>{formatVoiceTime(recordingSeconds)}</LocalizedText>
              <Pressable onPress={() => void stopVoiceRecording({ cancel: true })} style={styles.recordingAction} accessibilityRole="button" accessibilityLabel="Yozuvni bekor qilish">
                <Ionicons name="trash-outline" size={15} color="#FF737D" />
                <LocalizedText style={styles.recordingActionLabel}>Bekor qilish</LocalizedText>
              </Pressable>
              <Pressable onPress={() => void stopVoiceRecording()} style={[styles.recordingAction, styles.recordingConfirm]} accessibilityRole="button" accessibilityLabel="Yozuvni yuborish">
                <Ionicons name="checkmark" size={15} color="#0B0F1A" />
                <LocalizedText style={styles.recordingConfirmLabel}>Yuborish</LocalizedText>
              </Pressable>
              {recordingSeconds >= 110 ? <LocalizedText style={styles.recordingWarning}>Yana {Math.max(0, 120 - recordingSeconds)} soniya</LocalizedText> : null}
            </RNAnimated.View>
          ) : (
          <>
          <LocalizedTextInput
            style={styles.input}
            placeholder="Savolingizni yozing..."
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.primary}
            cursorColor={colors.primary}
            value={input}
            onChangeText={setInput}
            multiline
            maxLength={6000}
            editable={!sending}
            blurOnSubmit={false}
            returnKeyType="default"
          />
          <Pressable
            onPress={() => input.trim() ? void handleSend() : void toggleVoiceInput()}
            disabled={sending || voiceBusy}
            style={({ pressed }) => [styles.sendButton, pressed && styles.pressed, !input.trim() && styles.micButton]}
            accessibilityRole="button"
            accessibilityLabel={input.trim() ? 'Xabarni yuborish' : 'Ovozli savol yozish'}
          >
            {sending || voiceBusy ? <ActivityIndicator color="#0B0F1A" size="small" /> : <Ionicons name={input.trim() ? 'arrow-up' : recorderState.isRecording ? 'stop' : 'mic'} size={19} color="#0B0F1A" />}
          </Pressable>
          </>
          )}
        </View>
        ) : lessonContext ? (
          <View style={[styles.inputContainer, { justifyContent: 'center', minHeight: 48 }]}>
            <LocalizedText style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center' }}>
              {sending || speakingMessageId || speechLoadingId ? 'AI Ustoz tushuntiryapti…' : 'AI Ustoz savol berishini kuting…'}
            </LocalizedText>
          </View>
        ) : null}

        {!lessonContext ? (
          <LocalizedText style={styles.footerText}>
            AI javoblarini muhim ma’lumotlar bilan solishtirib tekshiring.
          </LocalizedText>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}


type TutorColors = { [Key in keyof ReturnType<typeof useTheme>['tokens']['colors']]: string };

function normalizeTutorMath(value: string): string {
  return value
    .replace(/\\begin\{(?:aligned|align\*?|array|gathered)\}/g, '')
    .replace(/\\end\{(?:aligned|align\*?|array|gathered)\}/g, '')
    .replace(/\\(?:\[|\]|\(|\))/g, '')
    .replace(/\\\\/g, ' ')
    .replace(/^\s*&\s*/gm, '')
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\(?:displaystyle|textstyle)\b/g, '')
    .replace(/\\(?:,|;|:|!|quad|qquad)/g, " ")
    .replace(/\\cdot\b/g, ' × ')
    .replace(/\\times\b/g, ' × ')
    .replace(/\\div\b/g, ' ÷ ')
    .replace(/\\pm\b/g, ' ± ')
    .replace(/\\leq?\b/g, ' ≤ ')
    .replace(/\\geq?\b/g, ' ≥ ')
    .replace(/\\neq\b/g, ' ≠ ')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, '√($1)')
    .replace(/\\boxed\s*\{([^{}]+)\}/g, '$1')
    .replace(/\\(?:d?frac)\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\text\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\mathrm\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\[{}]/g, (match) => match.endsWith('{') ? '{' : '}')
    .replace(/\$\$?|\\\[|\\\]|\\\(|\\\)/g, '')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[{}]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function tutorIsWaitingForLearner(content: string): boolean {
  const lines = tutorDisplayLines(content).map((line) => line.trim()).filter(Boolean);
  const tail = lines.slice(-6).join(' ').toLowerCase().replace(/[’‘`]/g, "'");
  return /\?|(?:javob(?:ingni|ingizni)?|fikringni|yech(?:ib)?\s+ber|hisobla(?:b)?\s+ko'r|tanla(?:b)?\s+ber|yoz(?:ib)?\s+ber|ayt(?:ib)?\s+ber|mustaqil\s+mashq|mashqni\s+bajar)/i.test(tail);
}

function tutorLessonSpeechSegments(content: string): string[] {
  const ignored = /^(?:#{1,3}\s*)?(?:dars rejasi|bosqichlar rejasi|yo‘l xaritasi|reja:|keyingi bosqichga o‘tamizmi\??|keyingi bosqichga o'tamizmi\??|hozirgi bosqich|mavzu rejasi)\b/i;
  const lines = tutorDisplayLines(content)
    .map((line) => line.replace(/^[-*•]\s*/, '').trim())
    .filter((line) => line.length > 1 && !ignored.test(line))
    .filter((line) => !/^\[.*(?:course control|system|internal).*$\]/i.test(line));
  const narration = lines.join(' ').replace(/\s+/g, ' ').trim();
  return narration
    .split(/(?<=[.!?؟])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 1);
}

function tutorDisplayLines(content: string): string[] {
  const source = content
    .replace(/\r/g, '')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/```/g, '')
    .split('\n');
  const output: string[] = [];

  for (let index = 0; index < source.length; index += 1) {
    const raw = source[index].trim();
    if (!raw) { output.push(''); continue; }

    // Convert Markdown tables into readable mobile-friendly lines.
    if (raw.includes('|') && /^\|?\s*:?-{2,}/.test(source[index + 1]?.trim() ?? '')) {
      const cells = (line: string) => line.replace(/^\s*\|?|\|?\s*$/g, '').split('|').map((cell) => cell.trim()).filter(Boolean);
      const headers = cells(raw);
      index += 2;
      while (index < source.length && source[index].includes('|')) {
        const values = cells(source[index]);
        const parts = headers.map((header, cellIndex) => values[cellIndex] ? `${header}: ${values[cellIndex]}` : '').filter(Boolean);
        if (parts.length) output.push(`• ${parts.join('  ·  ')}`);
        index += 1;
      }
      index -= 1;
      continue;
    }

    const clean = normalizeTutorMath(raw)
      .replace(/^\|+|\|+$/g, '')
      .replace(/\s*\|\s*/g, ' — ')
      .trim();
    if (/^[-*_]{3,}$/.test(clean)) continue;
    if (clean) output.push(clean);
  }
  return output;
}

function splitTutorCodeBlocks(content: string): Array<{ type: 'text' | 'code'; value: string; language?: string }> {
  const segments: Array<{ type: 'text' | 'code'; value: string; language?: string }> = [];
  const pattern = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    if (match.index > cursor) segments.push({ type: 'text', value: content.slice(cursor, match.index) });
    segments.push({ type: 'code', value: match[2].replace(/^\n|\n$/g, ''), language: match[1] || 'CODE' });
    cursor = pattern.lastIndex;
  }
  if (cursor < content.length) segments.push({ type: 'text', value: content.slice(cursor) });
  return segments.length ? segments : [{ type: 'text', value: content }];
}

function TutorFormattedMessage({
  content,
  colors,
}: {
  content: string;
  colors: TutorColors;
}) {
  const segments = splitTutorCodeBlocks(content);
  const inline = (value: string, keyPrefix: string) => {
    const pieces = value.split(/(\*\*[^*]+\*\*)/g);
    return pieces.map((piece, index) =>
      piece.startsWith('**') && piece.endsWith('**') ? (
        <NativeText key={keyPrefix + index} style={{ fontWeight: '800', color: colors.text }}>
          {piece.slice(2, -2)}
        </NativeText>
      ) : (
        <NativeText key={keyPrefix + index}>{piece.replace(/\*([^*]+)\*/g, '$1')}</NativeText>
      ),
    );
  };

  return (
    <View style={{ gap: 7 }}>
      {segments.map((segment, segmentIndex) => segment.type === 'code' ? (
        <View key={`code-${segmentIndex}`} style={{ backgroundColor: '#080D17', borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginVertical: 3 }}>
          <View style={{ minHeight: 31, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.04)' }}>
            <NativeText style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 }}>{segment.language}</NativeText>
            <Pressable onPress={() => void Clipboard.setStringAsync(segment.value)} style={{ minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 5 }} accessibilityRole="button" accessibilityLabel="Kodni nusxalash">
              <Ionicons name="copy-outline" size={13} color={colors.primary} />
              <NativeText style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>Koddan nusxa olish</NativeText>
            </Pressable>
          </View>
          <NativeText selectable style={{ color: '#D9E7FF', fontSize: 12, lineHeight: 19, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', padding: 11 }}>{segment.value}</NativeText>
        </View>
      ) : tutorDisplayLines(segment.value).map((rawLine, index) => {
        const line = rawLine.trim();
        if (!line) return <View key={index} style={{ height: 2 }} />;
        const heading = line.match(/^(#{1,3})\s+(.+)$/);
        if (heading) {
          return (
            <NativeText key={index} style={{ color: colors.text, fontSize: heading[1].length === 1 ? 17 : 15, lineHeight: 22, fontWeight: '900', marginTop: index === 0 ? 0 : 5 }}>
              {inline(heading[2], 'h' + index)}
            </NativeText>
          );
        }
        const bullet = line.match(/^[-•*]\s+(.+)$/);
        if (bullet) {
          return (
            <View key={index} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <NativeText style={{ color: colors.primary, fontSize: 15, lineHeight: 22 }}>•</NativeText>
              <NativeText style={{ color: colors.text, fontSize: 14, lineHeight: 21, flex: 1 }}>{inline(bullet[1], 'b' + index)}</NativeText>
            </View>
          );
        }
        const numbered = line.match(/^(\d+)[.)]\s+(.+)$/);
        if (numbered) {
          return (
            <View key={index} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 7 }}>
              <NativeText style={{ color: colors.primary, fontSize: 14, lineHeight: 21, fontWeight: '800' }}>{numbered[1]}.</NativeText>
              <NativeText style={{ color: colors.text, fontSize: 14, lineHeight: 21, flex: 1 }}>{inline(numbered[2], 'n' + index)}</NativeText>
            </View>
          );
        }
        return <NativeText key={index} style={{ color: colors.text, fontSize: 14, lineHeight: 21 }}>{inline(line, 'p' + index)}</NativeText>;
      }))}
    </View>
  );
}

function formatVoiceTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function RecordingPulseDot() {
  const opacity = useRef(new RNAnimated.Value(0.45)).current;
  useEffect(() => {
    const loop = RNAnimated.loop(RNAnimated.sequence([
      RNAnimated.timing(opacity, { toValue: 1, duration: 550, useNativeDriver: true }),
      RNAnimated.timing(opacity, { toValue: 0.35, duration: 650, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <RNAnimated.View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#FF5966', opacity }} />;
}

function SpeechWave({ active }: { active: boolean }) {
  const values = useRef(Array.from({ length: 4 }, () => new RNAnimated.Value(0.25))).current;
  useEffect(() => {
    if (!active) {
      values.forEach((value) => value.stopAnimation());
      return;
    }
    const loops = values.map((value, index) => {
      const animation = RNAnimated.loop(RNAnimated.sequence([
        RNAnimated.timing(value, { toValue: 1, duration: 180 + index * 45, useNativeDriver: true }),
        RNAnimated.timing(value, { toValue: 0.2, duration: 190 + index * 35, useNativeDriver: true }),
      ]));
      animation.start();
      return animation;
    });
    return () => loops.forEach((loop) => loop.stop());
  }, [active, values]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 18 }}>
      {values.map((value, index) => (
        <RNAnimated.View key={index} style={{ width: 2, height: 13, borderRadius: 2, backgroundColor: '#8CCBFF', transform: [{ scaleY: value }] }} />
      ))}
    </View>
  );
}

function makeStyles(colors: TutorColors) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  keyboardContainer: { flex: 1 },
  lessonBanner: { marginHorizontal: 10, marginBottom: 5, paddingHorizontal: 2, paddingVertical: 7, borderRadius: 0, backgroundColor: 'transparent', borderWidth: 0, flexDirection: 'column', alignItems: 'stretch', gap: 7 },
  lessonBoard: { flex: 1, minHeight: 0, paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  boardTopline: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 4 },
  boardLiveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#42D6A4' },
  boardEyebrow: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  boardStopButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(140,203,255,0.10)' },
  boardStopText: { color: colors.primary, fontSize: 10, fontWeight: '800' },
  boardSurface: { flex: 1, minHeight: 0, width: '100%', borderRadius: 20, padding: 20, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  boardHeader: { paddingBottom: 11 },
  boardSubject: { color: colors.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  boardTopic: { color: colors.text, fontSize: 19, lineHeight: 25, fontWeight: '900', marginTop: 4 },
  boardRule: { height: 1, backgroundColor: colors.border, marginTop: 11 },
  boardWriting: { flex: 1 },
  boardLine: { color: colors.text, fontSize: 15, lineHeight: 24, marginTop: 7, fontWeight: '500' },
  boardFlow: { alignItems: 'center', gap: 5, marginVertical: 12, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.border },
  boardFlowNode: { width: '100%', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  boardFlowText: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  boardEquation: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 9, marginVertical: 10, padding: 14, borderRadius: 13, backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.border },
  boardEquationText: { color: colors.text, fontSize: 18, fontWeight: '800' },
  boardEquationSign: { color: colors.primary, fontSize: 20, fontWeight: '900' },
  boardEquationResult: { color: colors.primary, fontSize: 18, fontWeight: '900' },
  boardHeading: { color: colors.primary, fontSize: 18, lineHeight: 25, fontWeight: '900', marginTop: 13 },
  boardThinking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  boardThinkingText: { color: colors.textMuted, fontSize: 12 },
  boardPlaceholder: { color: colors.textMuted, fontSize: 14, lineHeight: 22, paddingTop: 18 },
  subtitlePanel: { marginHorizontal: 14, marginTop: 5, marginBottom: 2, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 13, backgroundColor: 'rgba(140,203,255,0.12)', borderWidth: 1, borderColor: 'rgba(140,203,255,0.28)' },
  subtitleLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  subtitleLabel: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  subtitleText: { color: colors.text, fontSize: 14, lineHeight: 21, fontWeight: '700' },
  lessonBannerInfo: { width: '100%', minWidth: 0, flexShrink: 1 },
  lessonActions: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 7 },
  lessonBannerEyebrow: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  lessonBannerTitle: { color: colors.text, fontSize: 12, fontWeight: '900', marginTop: 4 },
  lessonBannerHint: { color: colors.textMuted, fontSize: 10, lineHeight: 14, marginTop: 3 },
  lessonCompleteButton: { minHeight: 34, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5, backgroundColor: colors.primaryDark, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5 },
  lessonActionButton: { flex: 1, minWidth: 0 },
  lessonActionLabel: { flexShrink: 1, textAlign: 'center', lineHeight: 12, fontSize: 9 },
  lessonCompleteButtonDisabled: { opacity: 0.42 },
  lessonCompleteText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  header: {
    height: 52,
    minHeight: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceGlass,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    width: 44, height: 44, borderRadius: 999,
    alignItems: 'center', justifyContent: 'center',
  },
  backText: { fontSize: 34, lineHeight: 38, color: colors.text },
  headerAvatarWrap: { width: 28, height: 28, position: 'relative' },
  menuButton: { width: 40, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  headerInfo: { flex: 1, marginLeft: 0, minWidth: 0 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  onlineRow: { flexDirection: 'row', alignItems: 'center', marginTop: 0 },
  onlineDot: {
    position: 'absolute', right: -1, bottom: -1,
    width: 7, height: 7, borderRadius: 4,
    backgroundColor: '#36C98F', borderWidth: 1, borderColor: AI_TUTOR_TOKENS.surface,
  },
  quotaText: { color: colors.primary, fontSize: 10, fontWeight: '700', marginTop: 3 },
  onlineText: { fontSize: 12, lineHeight: 16, color: colors.textMuted },
  headerAvatar: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
  headerAvatarText: { color: colors.textInverse, fontSize: 14, fontWeight: '900' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: colors.textMuted,
    fontSize: 13,
  },
  messageScroll: { flex: 1 },
  messageList: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 22,
    flexGrow: 1,
  },
  messageRow: {
    width: '100%',
    flexDirection: 'row',
    marginBottom: 8,
    alignItems: 'flex-start',
  },
  userRow: { justifyContent: 'flex-end' },
  assistantRow: { justifyContent: 'flex-start' },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  messageContent: {
    maxWidth: '80%',
    minWidth: 0,
    flexShrink: 1,
  },
  messageBubble: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 20,
  },
  userBubble: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 6,
  },
  assistantBubble: {
    backgroundColor: 'transparent',
    borderBottomLeftRadius: 0,
    borderWidth: 0,
    borderColor: 'transparent',
  },
  messageText: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 24,
  },
  userMessageText: { color: colors.textInverse },
  avatarSpacer: { opacity: 0 },
  messageActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
  messageAction: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 6 },
  messageActionText: { color: colors.textMuted, fontSize: 11 },
  messageActionActive: { borderRadius: 9, backgroundColor: 'rgba(140,203,255,0.10)' },
  speakingBubble: { borderWidth: 1, borderColor: 'rgba(140,203,255,0.35)', borderRadius: 16, backgroundColor: 'rgba(140,203,255,0.055)' },
  speechRetry: { alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 3 },
  speechRetryText: { color: '#FF929A', fontSize: 10 },
  voicePermissionPanel: { marginHorizontal: 16, marginTop: 7, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,115,125,0.08)', borderWidth: 1, borderColor: 'rgba(255,115,125,0.22)', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  voicePermissionText: { color: colors.text, fontSize: 12, flex: 1, minWidth: 150, lineHeight: 17 },
  voicePermissionButton: { marginLeft: 27, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: 'rgba(255,115,125,0.13)' },
  voicePermissionButtonText: { color: '#FF929A', fontSize: 11, fontWeight: '800' },
  voiceErrorPanel: { marginHorizontal: 16, marginTop: 6, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(255,115,125,0.08)' },
  voiceErrorText: { color: '#FF929A', fontSize: 11, lineHeight: 16 },
  voiceRetryButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7 },
  voiceRetryText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  transcribingPanel: { marginHorizontal: 16, marginTop: 6, minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  transcribingText: { color: colors.textMuted, fontSize: 12 },
  recordingPanel: { width: '100%', minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 8, paddingVertical: 7, backgroundColor: colors.surface, borderRadius: 20 },
  recordingLeading: { width: 34, alignItems: 'center', justifyContent: 'center', gap: 3 },
  recordingMic: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E94B58' },
  recordingDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#FF5966' },
  waveformWrap: { flex: 1, minWidth: 60, alignItems: 'center', justifyContent: 'center' },
  waveform: { width: '100%', height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, overflow: 'hidden' },
  waveBar: { width: 2, minHeight: 4, borderRadius: 2, backgroundColor: '#8CCBFF' },
  slideHint: { color: colors.textMuted, fontSize: 8, marginTop: 1 },
  recordingTimer: { color: colors.text, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  recordingAction: { minWidth: 34, height: 34, paddingHorizontal: 6, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: 'rgba(255,115,125,0.10)' },
  recordingActionLabel: { color: '#FF929A', fontSize: 8, fontWeight: '800' },
  recordingConfirm: { backgroundColor: colors.primary },
  recordingConfirmLabel: { color: '#0B0F1A', fontSize: 9, fontWeight: '900' },
  slideGestureArea: { paddingHorizontal: 4, paddingVertical: 2 },
  recordingWarning: { position: 'absolute', right: 46, top: -17, color: '#FF929A', fontSize: 9, fontWeight: '700' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  assistantMessageText: { color: colors.text },
  messageRetryButton: {
    alignSelf: 'flex-end',
    paddingVertical: 6,
    paddingHorizontal: 9,
  },
  messageRetryText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  welcomeContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 35,
  },
  welcomeIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: colors.primary + '22',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  welcomeIconText: {
    fontSize: 34,
    color: colors.primary,
  },
  welcomeTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  welcomeDescription: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 22,
  },
  suggestion: {
    width: '100%',
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row', alignItems: 'center',
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 8,
  },
  suggestionText: {
    color: colors.primary,
    fontSize: 13,
    textAlign: 'center',
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 9,
  },
  typingText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  stopWaitingButton: { minHeight: 32, marginLeft: 'auto', paddingHorizontal: 9, borderRadius: 9, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 5 },
  stopWaitingText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  errorContainer: {
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.dangerSurface,
  },
  errorText: {
    color: colors.danger,
    fontSize: 12,
  },
  retryText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5,
  },
  inputContainer: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    paddingHorizontal: 8,
    paddingVertical: 8,
    color: colors.text,
    fontSize: 16,
    lineHeight: 22,
    backgroundColor: 'transparent',
    textAlignVertical: 'center',
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 999,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  sendButtonDisabled: { opacity: 0.45 },
  micButton: { backgroundColor: colors.primary },
  sendButtonText: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '700',
  },
  footerText: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 6,
    paddingHorizontal: 16,
  },
  });
}