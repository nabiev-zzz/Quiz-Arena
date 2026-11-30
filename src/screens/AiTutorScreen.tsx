import { LocalizedText, LocalizedTextInput, LocalizedText as NativeText } from '../i18n/LocalizedText';
import { Ionicons } from '@expo/vector-icons';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput as NativeTextInput,
  View,
  Share,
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

const CONNECTION_ERROR =
  'Serverga ulanib bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.';

export default function AiTutorScreen({
  onBack,
  lessonContext,
  language = 'uz',
  onLessonComplete,
  bottomDockSpace = 0,
  dockStretch,
}: AiTutorScreenProps) {
  const { tokens } = useTheme();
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
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);
  const speechPlayer = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [notesBusy, setNotesBusy] = useState(false);
  const [completingLesson, setCompletingLesson] = useState(false);

  const listRef = useRef<FlatList<AiTutorMessage>>(null);

  const loadHistory = useCallback(async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    setLoadingHistory(true);
    setHistoryFailed(false);
    setError('');

    try {
      const history = await getTutorHistory(
        controller.signal,
        lessonContext ? { subjectId: lessonContext.subjectId, topicId: lessonContext.topicId } : undefined,
      );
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Async history hydration is intentionally triggered on screen entry.
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!lessonContext || loadingHistory || historyFailed || lessonIntroStarted.current || messages.length > 0) return;
    lessonIntroStarted.current = true;
    const prompt = [
      'LESSON_MODE: STRUCTURED_TOPIC_COURSE',
      `Sen ZELQEN CORE ilovasidagi shaxsiy AI ustozsan. O‘quvchi ${lessonContext.subjectName} fanidan “${lessonContext.topicName}” mavzusini to‘liq o‘zlashtirmoqchi.`,
      `Mavzu tavsifi: ${lessonContext.topicDescription || 'Mavzuni ishonchli manbalarga tayangan holda o‘zing to‘liq ochib ber.'}`,
      `Dars tili: ${language === 'ru' ? 'rus' : language === 'en' ? 'ingliz' : 'o‘zbek'}.`,
      'BU ODDIY SAVOL-JAVOB EMAS, TO‘LIQ KURS. Birinchi javobdayoq dars xaritasini tuz: mavzuni mantiqiy ketma-ketlikdagi 5–8 ta kichik bosqichga ajrat (mavzu sodda bo‘lsa 3–5 ta). Har bir bosqich nomini va unda nimalar o‘rganilishini ko‘rsat. O‘quvchiga butun yo‘l xaritasini ko‘rsatib, qaysi bosqichda ekanini bildir.',
      'Rejani ko‘rsatgach, darhol 1-bosqichni o‘rgatishni boshla: avval maqsad, keyin sodda va batafsil tushuntirish, asosiy atamalar/qoidalar/formulalar, hayotiy misol, kamida bitta to‘liq yechilgan namuna. Faqat shundan keyin bitta kichik mashq ber.',
      'Birinchi javobni faqat darajani aniqlash savoli bilan tugatma. O‘quvchi darajasini mashq javoblaridan aniqlab, tushuntirish murakkabligini moslashtir.',
      'INTERAKTIV USTOZ USLUBI: Har bir katta tushunchani 1–3 kichik bo‘lakda tushuntir; bir javobda juda ko‘p yangi ma’lumotni uyib tashlama. Har bir muhim bo‘lakdan so‘ng o‘quvchini suhbatga jalb qil: ba’zan taxmin qildirtir, ba’zan tanlov qildir, ba’zan misolni birga yech, ba’zan o‘z so‘zi bilan tushuntirtir. Har safar bir xil savol yoki test shaklini takrorlama.',
      'O‘quvchi javob berganda avval aynan nimani to‘g‘ri tushunganini tan ol, so‘ng xato bo‘lsa qaysi fikrda adashganini muloyim ko‘rsat. Darhol tayyor javobni bermasdan avval kichik ishora ber; qiynalsa keyingi ishora va yo‘naltiruvchi savol ber; shundan keyin ham kerak bo‘lsa to‘liq yechimni bosqichma-bosqich ko‘rsat.',
      'Moslashuvchanlik: ketma-ket to‘g‘ri javoblardan so‘ng mashqni biroz murakkablashtir; qiynalish yoki xatoda soddaroq misolga qayt, oldingi bilimni eslat va boshqa tushuntirish usulini sinab ko‘r. O‘quvchining xatosini uyaltirma, “buni bilishing kerak edi” demagin.',
      'Darsni jonli tut: mavzuga mos hayotiy vaziyat, mini-muammo, tezkor tanlov, kichik tajriba/tasavvur mashqi, misolni to‘ldirish yoki 30 soniyalik chaqiriqlardan navbatlab foydalan. Qiziqarli bo‘lishi uchun mavzudan chetga chiqma va bolalarcha ortiqcha emoji ishlatma.',
      'Har bir javobda o‘quvchiga bir vaqtda faqat bitta aniq harakat taklif qil. Uzun ma’ruza va ketma-ket ko‘p savol berma. Ba’zan o‘quvchidan “qanday tushunding?” deb so‘ra, lekin har safar shu iborani ishlatma. O‘quvchi “osonroq”, “boshqacha tushuntir”, “misol”, “ishora”, “qiyinroq”, “test”, “to‘xtat” desa, uslubni shu zahoti moslashtir.',
      'Har bir keyingi javobda joriy bosqichni davom ettir: o‘quvchi javobini tekshir, xatosini sababigacha tushuntir, kerak bo‘lsa boshqa usulda qayta o‘rgat. Tushunganidan keyingina keyingi bosqichga o‘t. O‘quvchi “davom et”, “keyingi bosqich” desa, navbatdagi rejadagi bosqichni boshlagin.',
      'O‘quvchi mavzudan tashqari savol bersa, qisqa javob ber va asosiy dars rejasidagi ayni bosqich qayerda qolganini eslatib, o‘sha joydan davom et. Rejani yo‘qotma, boshidan qayta boshlama va bir xil savolni takrorlayverma.',
      'Har bir bosqich formati: 1) Bosqich va maqsad; 2) tushuntirish; 3) misol/yechim; 4) keng tarqalgan xato; 5) bitta mustaqil mashq. Javobni telefonda o‘qishga qulay, tushunarli bo‘limlarda yoz.',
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

      setFailedMessageIds((previous) =>
        previous.includes(temporaryId)
          ? previous
          : [...previous, temporaryId],
      );

      setError(err instanceof Error && err.message ? err.message : CONNECTION_ERROR);
    } finally {
      clearTimeout(timeout);
      setSending(false);
    }
  };

  const handleSend = async () => {
    const message = input.trim();

    if (!message || sending) return;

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

    await submitMessage(message, temporaryId);
  };

  const toggleVoiceInput = async () => {
    if (voiceBusy || sending) return;
    setVoiceBusy(true); setError('');
    try {
      if (!recorderState.isRecording) {
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted) throw new Error('Ovozli savol uchun mikrofon ruxsatini yoqing.');
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
      } else {
        await audioRecorder.stop();
        const uri = audioRecorder.uri;
        if (!uri) throw new Error('Ovoz yozuvi saqlanmadi.');
        const transcript = await transcribeTutorAudio(uri, language);
        setInput((current) => current ? `${current} ${transcript}` : transcript);
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Ovozli savolni qayta ishlashda xatolik.');
    } finally { setVoiceBusy(false); }
  };

  const playTutorSpeech = async (content: string) => {
    try {
      if (speechPlayer.current) { speechPlayer.current.remove(); speechPlayer.current = null; }
      const uri = await getTutorSpeech(content);
      const player = createAudioPlayer({ uri }); speechPlayer.current = player; player.play();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Ovozli javobni ijro etib bo‘lmadi.');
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
    await submitMessage(item.content, item.id);
  };

  const renderMessage = ({ item }: { item: AiTutorMessage }) => {
    const isUser = item.role === 'user';
    const canRetry = isUser && failedMessageIds.includes(item.id);

    return (
      <View
        style={[
          styles.messageRow,
          isUser ? styles.userRow : styles.assistantRow,
        ]}
      >
        {!isUser && (
          <View style={styles.avatar}>
            <LocalizedText style={styles.avatarText}>AI</LocalizedText>
          </View>
        )}

        <View style={styles.messageContent}>
          <View
            style={[
              styles.messageBubble,
              isUser ? styles.userBubble : styles.assistantBubble,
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
            <Pressable onPress={() => void playTutorSpeech(item.content)} style={styles.messageRetryButton} accessibilityRole="button">
              <LocalizedText style={styles.messageRetryText}>🔊 Javobni eshitish</LocalizedText>
            </Pressable>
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
        bottomDockSpace > 0 && { paddingBottom: bottomDockSpace },
      ]}
    >
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.header}>
          <Pressable onPress={onBack} style={styles.backButton}>
            <LocalizedText style={styles.backText}>‹</LocalizedText>
          </Pressable>

          <View style={styles.headerInfo}>
            <LocalizedText style={styles.headerTitle}>{lessonContext ? 'Mavzuli AI Ustoz' : 'Asosiy AI Ustoz'}</LocalizedText>
            <View style={styles.onlineRow}>
              <View style={styles.onlineDot} />
              <LocalizedText style={styles.onlineText}>O‘qishga tayyor</LocalizedText>
            </View>
            {quotaInfo ? (
              <LocalizedText style={styles.quotaText}>
                {quotaInfo.limit === null ? 'AI Ustoz: cheksiz' : `Bugun ${quotaInfo.remaining ?? 0}/${quotaInfo.limit} ta xabar qoldi`}
              </LocalizedText>
            ) : null}
          </View>

          <View style={styles.headerAvatar}>
            <LocalizedText style={styles.headerAvatarText}>AI</LocalizedText>
          </View>
        </View>

        {lessonContext ? (
          <View style={styles.lessonBanner}>
            <View style={styles.lessonBannerInfo}>
              <LocalizedText style={styles.lessonBannerEyebrow}>INTERAKTIV AI DARSI</LocalizedText>
              <LocalizedText style={styles.lessonBannerTitle} numberOfLines={2}>{lessonContext.subjectName} · {lessonContext.topicName}</LocalizedText>
              <LocalizedText style={styles.lessonBannerHint}>Avval dars rejasini ko‘ring, keyin har bir bosqichni ketma-ket o‘zlashtiring.</LocalizedText>
            </View>
            <View style={styles.lessonActions}>
              <Pressable onPress={() => void createLessonNotes()} disabled={notesBusy || sending || !messages.some((item) => item.role === 'assistant')} style={[styles.lessonCompleteButton, styles.lessonActionButton, { backgroundColor: colors.primary + '22' }]} accessibilityRole="button">
                <Ionicons name="document-text-outline" size={15} color={colors.primary} />
                <LocalizedText style={[styles.lessonCompleteText, styles.lessonActionLabel, { color: colors.primary }]}>{notesBusy ? 'Tayyorlanmoqda…' : 'Konspekt'}</LocalizedText>
              </Pressable>
              <Pressable onPress={() => void handleLessonComplete()} disabled={sending || completingLesson || messages.filter((item) => item.role === 'user').length < 3 || !messages.some((item) => item.role === 'assistant')} style={[styles.lessonCompleteButton, styles.lessonActionButton, (sending || completingLesson || messages.filter((item) => item.role === 'user').length < 3 || !messages.some((item) => item.role === 'assistant')) && styles.lessonCompleteButtonDisabled]} accessibilityRole="button">
                <Ionicons name="clipboard-outline" size={16} color="#FFFFFF" />
                <LocalizedText style={[styles.lessonCompleteText, styles.lessonActionLabel]}>{completingLesson ? 'Saqlanmoqda…' : 'Darsni yakunlab testni boshlash'}</LocalizedText>
              </Pressable>
            </View>
          </View>
        ) : null}

        {loadingHistory ? (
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
                <View style={styles.welcomeIcon}>
                  <LocalizedText style={styles.welcomeIconText}>✦</LocalizedText>
                </View>

                <LocalizedText style={styles.welcomeTitle}>
                  Salom! Men sizning AI Ustozingizman.
                </LocalizedText>

                <LocalizedText style={styles.welcomeDescription}>
                  Istalgan fan yoki mavzu bo‘yicha savol bering.
                  Men tushuntiraman, misollar keltiraman va
                  bilimlaringizni mustahkamlashga yordam beraman.
                </LocalizedText>

                <View style={styles.suggestion}>
                  <LocalizedText style={styles.suggestionText}>
                    Matematikada kasrlarni tushuntirib ber
                  </LocalizedText>
                </View>

                <View style={styles.suggestion}>
                  <LocalizedText style={styles.suggestionText}>
                    Ingliz tilini qanday o‘rgansam bo‘ladi?
                  </LocalizedText>
                </View>
              </View>
            }
            ListFooterComponent={
              sending ? (
                <View style={styles.typingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <LocalizedText style={styles.typingText}>
                    AI Ustoz javob tayyorlamoqda...
                  </LocalizedText>
                </View>
              ) : undefined
            }
          />
        )}

        {!!error && (
          <View style={styles.errorContainer}>
            <LocalizedText style={styles.errorText}>{error}</LocalizedText>
            {historyFailed && (
              <Pressable onPress={() => void loadHistory()}>
                <LocalizedText style={styles.retryText}>Qayta urinish</LocalizedText>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.inputContainer}>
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

          <Pressable onPress={() => void toggleVoiceInput()} disabled={voiceBusy || sending} style={[styles.sendButton, { backgroundColor: recorderState.isRecording ? '#D9485F' : colors.primary + '22' }]} accessibilityRole="button" accessibilityLabel={recorderState.isRecording ? 'Ovoz yozishni tugatish' : 'Ovozli savol yozish'}>
            {voiceBusy ? <ActivityIndicator color={colors.primary} size="small" /> : <Ionicons name={recorderState.isRecording ? 'stop' : 'mic'} size={19} color={recorderState.isRecording ? '#FFFFFF' : colors.primary} />}
          </Pressable>
          <Pressable
            onPress={() => void handleSend()}
            disabled={!input.trim() || sending}
            style={[
              styles.sendButton,
              (!input.trim() || sending) && styles.sendButtonDisabled,
            ]}
          >
            {sending ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <LocalizedText style={styles.sendButtonText}>↑</LocalizedText>
            )}
          </Pressable>
        </View>

        <LocalizedText style={styles.footerText}>
          AI javoblarini muhim ma’lumotlar bilan solishtirib tekshiring.
        </LocalizedText>
      </KeyboardAvoidingView>
    </View>
  );
}


type TutorColors = ReturnType<typeof useTheme>['tokens']['colors'];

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

function TutorFormattedMessage({
  content,
  colors,
}: {
  content: string;
  colors: TutorColors;
}) {
  const lines = tutorDisplayLines(content);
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
      {lines.map((rawLine, index) => {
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
      })}
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>['tokens']['colors']) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  keyboardContainer: { flex: 1 },
  lessonBanner: { marginHorizontal: 14, marginBottom: 8, padding: 12, borderRadius: 16, backgroundColor: colors.primary + '12', borderWidth: 1, borderColor: colors.primary + '35', flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  lessonBannerInfo: { width: '100%', minWidth: 0, flexShrink: 1 },
  lessonActions: { width: '100%', flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  lessonBannerEyebrow: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  lessonBannerTitle: { color: colors.text, fontSize: 12, fontWeight: '900', marginTop: 4 },
  lessonBannerHint: { color: colors.textMuted, fontSize: 10, lineHeight: 14, marginTop: 3 },
  lessonCompleteButton: { minHeight: 46, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: colors.primaryDark, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  lessonActionButton: { flex: 1, minWidth: 0 },
  lessonActionLabel: { flexShrink: 1, textAlign: 'center', lineHeight: 14 },
  lessonCompleteButtonDisabled: { opacity: 0.42 },
  lessonCompleteText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  header: {
    minHeight: 74,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceGlass,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: colors.primary + '22',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: {
    fontSize: 34,
    lineHeight: 38,
    color: colors.primary,
  },
  headerInfo: {
    flex: 1,
    marginLeft: 12,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  onlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#25B879',
    marginRight: 6,
  },
  quotaText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '700',
    marginTop: 3,
  },
  onlineText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  headerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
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
    padding: 16,
    paddingBottom: 22,
    flexGrow: 1,
  },
  messageRow: {
    width: '100%',
    flexDirection: 'row',
    marginBottom: 10,
    alignItems: 'flex-end',
  },
  userRow: { justifyContent: 'flex-end' },
  assistantRow: { justifyContent: 'flex-start' },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 11,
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
    maxWidth: '84%',
    minWidth: 0,
    flexShrink: 1,
  },
  messageBubble: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 21,
  },
  userBubble: {
    backgroundColor: colors.primaryDark,
    borderBottomRightRadius: 5,
  },
  assistantBubble: {
    backgroundColor: colors.surface,
    borderBottomLeftRadius: 5,
    borderWidth: 1,
    borderColor: colors.border,
  },
  messageText: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 21,
  },
  userMessageText: { color: '#FFFFFF' },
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
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 9,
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
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginHorizontal: 12,
    marginTop: 8,
    padding: 7,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 112,
    paddingHorizontal: 11,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
    backgroundColor: 'transparent',
    textAlignVertical: 'center',
  },
  sendButton: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },
  sendButtonDisabled: { opacity: 0.45 },
  sendButtonText: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '700',
  },
  footerText: {
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  });
}