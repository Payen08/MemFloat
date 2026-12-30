import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FolderUp,
  Headphones,
  Keyboard,
  Library,
  Lightbulb,
  Loader2,
  RefreshCw,
  Search,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Volume2,
} from 'lucide-react';
import {
  AppSettings,
  EcdictStatus,
  VocabBookInfo,
  VocabBookTag,
  VocabEntry,
  VocabProgress,
  VocabState,
} from '../types';
import { ECDICT_STARTER_ENTRIES } from '../data/ecdictStarter';
import {
  buildEbbinghausSummary,
  computeRetentionPercent,
  EBBINGHAUS_STAGES,
  formatTimeUntil,
  parseExchange,
  previewNextStage,
  rateVocabWord,
  TAG_LABEL_MAP,
} from '../services/ebbinghaus';
import { ttsService } from '../services/ttsService';
import { EbbinghausChart } from './EbbinghausChart';

interface VocabStageProps {
  vocab: VocabState;
  settings: AppSettings;
  fontSize: number;
  onUpdateVocab: (updater: (prev: VocabState) => VocabState) => void;
  onToast: (msg: string) => void;
}

type VocabSubTab = 'study' | 'library' | 'curve' | 'dict';
type StudySubMode = 'flashcard' | 'spell';
type SpellStyle = 'follow' | 'blind' | 'dictation';
type WordSortMode = 'default' | 'az' | 'za' | 'unlearned' | 'random';

interface SessionSummaryState {
  targetCount: number;
  completedCount: number;
  knownCount: number;
  fuzzyCount: number;
  forgotWords: VocabEntry[];
  startedAt: number;
  finished: boolean;
}

const DIFFICULTY_LABEL: Record<VocabBookInfo['difficulty'], { text: string; cls: string }> = {
  beginner: { text: '基础', cls: 'easy' },
  intermediate: { text: '中级', cls: 'mid' },
  advanced: { text: '进阶', cls: 'adv' },
  expert: { text: '专家', cls: 'exp' },
};

function getTodayStr(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function getStarterBooks(): VocabBookInfo[] {
  return [
    {
      id: 'essential-advanced',
      name: '必学进阶词',
      description: '考研高频核心词，含词根助记、历年真题例句与派生词',
      category: '核心词书',
      difficulty: 'advanced',
      total: 2331,
      sizeLabel: '需重启加载',
      source: 'essential',
      available: true,
      installed: false,
    },
    {
      id: 'kaoyan',
      name: '考研核心词汇',
      description: '考研大纲核心词，含真题例句、词根助记与派生词',
      category: '考试词汇',
      difficulty: 'advanced',
      total: 3728,
      sizeLabel: '按需下载 (~1MB)',
      source: 'dict-master',
      available: true,
      installed: false,
    },
    {
      id: 'cet4',
      name: '大学四级 CET-4',
      description: '大学英语四级核心词汇与高频例句',
      category: '考试词汇',
      difficulty: 'intermediate',
      total: 3739,
      sizeLabel: '按需下载 (~1MB)',
      source: 'dict-master',
      available: true,
      installed: false,
    },
    {
      id: 'cet6',
      name: '大学六级 CET-6',
      description: '大学英语六级核心词汇与真题搭配',
      category: '考试词汇',
      difficulty: 'advanced',
      total: 2078,
      sizeLabel: '按需下载 (~0.7MB)',
      source: 'dict-master',
      available: true,
      installed: false,
    },
    {
      id: 'ielts',
      name: '雅思 IELTS 词汇',
      description: '雅思阅读、写作与听力核心学术词汇',
      category: '考试词汇',
      difficulty: 'advanced',
      total: 3427,
      sizeLabel: '按需下载 (~1MB)',
      source: 'dict-master',
      available: true,
      installed: false,
    },
    {
      id: 'toefl',
      name: '托福 TOEFL 词汇',
      description: '托福高频学科与核心词汇',
      category: '考试词汇',
      difficulty: 'advanced',
      total: 4264,
      sizeLabel: '按需下载 (~1.2MB)',
      source: 'dict-master',
      available: true,
      installed: false,
    },
    {
      id: 'gre',
      name: 'GRE 核心词汇',
      description: 'GRE 进阶学术与填空高频词',
      category: '考试词汇',
      difficulty: 'expert',
      total: 7199,
      sizeLabel: '按需下载 (~1.8MB)',
      source: 'dict-master',
      available: true,
      installed: false,
    },
    {
      id: 'gaozhong',
      name: '高中核心词汇',
      description: '高考英语必考大纲核心词',
      category: '基础教材',
      difficulty: 'intermediate',
      total: 3695,
      sizeLabel: '按需下载 (~1MB)',
      source: 'dict-master',
      available: true,
      installed: false,
    },
    {
      id: 'chuzhong',
      name: '初中核心词汇',
      description: '中考英语基础核心词汇',
      category: '基础教材',
      difficulty: 'beginner',
      total: 1420,
      sizeLabel: '按需下载 (~0.4MB)',
      source: 'dict-master',
      available: true,
      installed: false,
    },
    {
      id: 'starred',
      name: '我的生词本',
      description: '手动星标收藏的重点生词',
      category: '自定义',
      difficulty: 'intermediate',
      total: 0,
      source: 'starred',
      available: true,
      installed: true,
    },
  ];
}

export const VocabStage: React.FC<VocabStageProps> = ({
  vocab,
  settings,
  fontSize,
  onUpdateVocab,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<VocabSubTab>('study');
  const [studyMode, setStudyMode] = useState<StudySubMode>('flashcard');
  const [ecdictStatus, setEcdictStatus] = useState<EcdictStatus>({
    loaded: false,
    source: 'starter',
    totalWords: ECDICT_STARTER_ENTRIES.length,
    tagCounts: {},
    books: getStarterBooks(),
  });
  const [bookEntries, setBookEntries] = useState<VocabEntry[]>(ECDICT_STARTER_ENTRIES);
  const [loadingBook, setLoadingBook] = useState(false);
  const [syncingDict, setSyncingDict] = useState(false);
  const [importingDict, setImportingDict] = useState(false);
  const [installingBookId, setInstallingBookId] = useState<string | null>(null);
  const [needsMainRestart, setNeedsMainRestart] = useState(false);

  // Study card state
  const [forcedWord, setForcedWord] = useState<VocabEntry | null>(null);
  const [sessionRetryWords, setSessionRetryWords] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  // TypeWords-style direct letter-by-letter typing state
  const [typedPrefix, setTypedPrefix] = useState('');
  const [wrongChar, setWrongChar] = useState<string | null>(null);
  const [wrongCountInWord, setWrongCountInWord] = useState(0);
  const [spellStyle, setSpellStyle] = useState<SpellStyle>('follow');
  const [peekSpell, setPeekSpell] = useState(false);
  const [spellCompleted, setSpellCompleted] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);
  const [shuffleSeed, setShuffleSeed] = useState<number>(() => Date.now());
  const wrongTimerRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Chapter / Session Settlement state (default 20 words, or custom selected count)
  const [sessionState, setSessionState] = useState<SessionSummaryState>(() => ({
    targetCount: Math.max(5, vocab.dailyGoal || 20),
    completedCount: 0,
    knownCount: 0,
    fuzzyCount: 0,
    forgotWords: [],
    startedAt: Date.now(),
    finished: false,
  }));
  const [pickerBatchSize, setPickerBatchSize] = useState<number>(vocab.dailyGoal || 20);
  const [pickerRandomSeed, setPickerRandomSeed] = useState<number>(() => Date.now());

  // Library & Manual Word Selection state (Learn-More inspired dual view)
  const [inspectBookId, setInspectBookId] = useState<VocabBookTag | null>(null);
  const [inspectEntries, setInspectEntries] = useState<VocabEntry[]>([]);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerSort, setPickerSort] = useState<WordSortMode>('default');
  const [collapsedLetters, setCollapsedLetters] = useState<Record<string, boolean>>({});
  const [draftSelected, setDraftSelected] = useState<string[]>([]);
  const lastClickedWordRef = useRef<string | null>(null);

  // Dictionary search state
  const [dictQuery, setDictQuery] = useState('');
  const [dictResults, setDictResults] = useState<VocabEntry[]>([]);
  const [selectedDictEntry, setSelectedDictEntry] = useState<VocabEntry | null>(null);
  const [searchingDict, setSearchingDict] = useState(false);

  const playTypingTone = useCallback(
    (kind: 'key' | 'wrong' | 'success') => {
      if (!soundEnabled) return;
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});

        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (kind === 'key') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(180, now + 0.032);
          gain.gain.setValueAtTime(0.06, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
          osc.start(now);
          osc.stop(now + 0.04);
        } else if (kind === 'wrong') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(175, now);
          osc.frequency.linearRampToValueAtTime(135, now + 0.09);
          gain.gain.setValueAtTime(0.055, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
          osc.start(now);
          osc.stop(now + 0.11);
        } else {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(660, now);
          osc.frequency.setValueAtTime(880, now + 0.06);
          gain.gain.setValueAtTime(0.065, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          osc.start(now);
          osc.stop(now + 0.17);
        }
      } catch {
        // ignore audio errors
      }
    },
    [soundEnabled]
  );

  const resetTypingState = useCallback(() => {
    if (wrongTimerRef.current) window.clearTimeout(wrongTimerRef.current);
    if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
    setTypedPrefix('');
    setWrongChar(null);
    setWrongCountInWord(0);
    setPeekSpell(false);
    setSpellCompleted(false);
  }, []);

  const todayStr = getTodayStr();
  const todaySelectedWords = useMemo(() => {
    if (vocab.selectedDate === todayStr && Array.isArray(vocab.selectedWords)) {
      return vocab.selectedWords;
    }
    return [];
  }, [vocab.selectedDate, vocab.selectedWords, todayStr]);

  // Sync draftSelected when opening a book's word list
  useEffect(() => {
    if (inspectBookId) {
      setDraftSelected(todaySelectedWords);
    }
  }, [inspectBookId, todaySelectedWords]);

  // Keep batch target in sync when user changes dailyGoal before starting a batch
  useEffect(() => {
    setSessionState((prev) =>
      prev.completedCount === 0 && todaySelectedWords.length === 0
        ? { ...prev, targetCount: Math.max(5, vocab.dailyGoal || 20) }
        : prev
    );
  }, [vocab.dailyGoal, todaySelectedWords.length]);

  const loadEntriesForBook = useCallback(
    async (book: VocabBookTag): Promise<VocabEntry[]> => {
      if (book === 'starred') {
        const starredWords = Object.values(vocab.progress)
          .filter((p) => p.starred)
          .map((p) => p.word);
        if (starredWords.length === 0) return [];
        if (window.electronAPI?.vocabLookupWords) {
          const found = await window.electronAPI.vocabLookupWords(starredWords);
          if (found.length > 0) return found;
        }
        const set = new Set(starredWords.map((w) => w.toLowerCase()));
        return ECDICT_STARTER_ENTRIES.filter((e) => set.has(e.word.toLowerCase()));
      }

      if (window.electronAPI?.vocabQueryBook) {
        const res = await window.electronAPI.vocabQueryBook({ book, limit: 10000, offset: 0 });
        if (res && Array.isArray(res.entries) && res.entries.length > 0) {
          return res.entries;
        }
      }
      return ECDICT_STARTER_ENTRIES;
    },
    [vocab.progress]
  );

  // Load status + active book
  const refreshStatusAndBook = useCallback(
    async (book: VocabBookTag) => {
      setLoadingBook(true);
      try {
        if (window.electronAPI?.vocabGetStatus) {
          const status = await window.electronAPI.vocabGetStatus();
          if (status) {
            const hasNewCatalog = Array.isArray(status.books) && status.books.length > 0;
            setNeedsMainRestart(!hasNewCatalog);
            setEcdictStatus({
              ...status,
              books: hasNewCatalog ? status.books : getStarterBooks(),
            });
          }
        }
        const entries = await loadEntriesForBook(book);
        setBookEntries(entries);
      } catch (err) {
        console.warn('[Vocab] Load book failed:', err);
        setBookEntries(ECDICT_STARTER_ENTRIES);
      } finally {
        setLoadingBook(false);
      }
    },
    [loadEntriesForBook]
  );

  useEffect(() => {
    setForcedWord(null);
    setSessionRetryWords([]);
    setRevealed(false);
    resetTypingState();
    refreshStatusAndBook(vocab.activeBook);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vocab.activeBook]);

  // Open a book inside Library view for browsing / manual selection
  const handleOpenBookDetail = useCallback(
    async (bookId: VocabBookTag) => {
      setInspectBookId(bookId);
      setPickerSearch('');
      setCollapsedLetters({});
      setLoadingInspect(true);
      try {
        if (bookId === vocab.activeBook && bookEntries.length > 0) {
          setInspectEntries(bookEntries);
        } else {
          const entries = await loadEntriesForBook(bookId);
          setInspectEntries(entries);
        }
      } finally {
        setLoadingInspect(false);
      }
    },
    [vocab.activeBook, bookEntries, loadEntriesForBook]
  );

  // Dictionary global search
  useEffect(() => {
    if (subTab !== 'dict') return;
    const q = dictQuery.trim();
    if (!q) {
      setDictResults([]);
      setSelectedDictEntry(null);
      setSearchingDict(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingDict(true);
      try {
        if (window.electronAPI?.vocabSearch) {
          const hits = await window.electronAPI.vocabSearch({ query: q, limit: 40 });
          if (!cancelled && hits.length > 0) {
            setDictResults(hits);
            if (hits[0].word.toLowerCase() === q.toLowerCase()) {
              setSelectedDictEntry(hits[0]);
            }
            return;
          }
        }
        const lower = q.toLowerCase();
        const pool = bookEntries.length > 0 ? bookEntries : ECDICT_STARTER_ENTRIES;
        const hits = pool.filter(
          (e) =>
            e.word.toLowerCase().includes(lower) ||
            e.translation.toLowerCase().includes(lower)
        );
        if (!cancelled) {
          const sliced = hits.slice(0, 40);
          setDictResults(sliced);
          if (sliced[0]?.word.toLowerCase() === lower) {
            setSelectedDictEntry(sliced[0]);
          }
        }
      } finally {
        if (!cancelled) setSearchingDict(false);
      }
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [dictQuery, subTab, bookEntries]);

  const isShuffled = Boolean(vocab.shuffleOrder);

  // Build study queue:
  // 1. Ebbinghaus due review words
  // 2. Session retry words (words marked "forgot" in this session)
  // 3. Today's manually/auto selected words (not yet learned today)
  // 4. Remaining new words in current book (sequential or shuffled)
  const studyQueue = useMemo(() => {
    const now = Date.now();
    const entryMap = new Map<string, VocabEntry>();
    for (const e of bookEntries) entryMap.set(e.word.toLowerCase(), e);

    const due: Array<{ entry: VocabEntry; prog: VocabProgress }> = [];
    const selectedNew: VocabEntry[] = [];
    const fresh: VocabEntry[] = [];
    const upcoming: Array<{ entry: VocabEntry; prog: VocabProgress }> = [];
    const selectedSet = new Set(todaySelectedWords.map((w) => w.toLowerCase()));

    for (const entry of bookEntries) {
      const key = entry.word.toLowerCase();
      const prog = vocab.progress[key];
      if (!prog) {
        if (!selectedSet.has(key)) fresh.push(entry);
      } else if (prog.nextReviewAt <= now) {
        due.push({ entry, prog });
      } else {
        upcoming.push({ entry, prog });
      }
    }

    // Preserve exact manual / randomized order of todaySelectedWords
    for (const w of todaySelectedWords) {
      const key = w.toLowerCase();
      const entry = entryMap.get(key);
      if (entry && !vocab.progress[key]) {
        selectedNew.push(entry);
      }
    }

    const hashWord = (w: string) => {
      let h = shuffleSeed ^ 0x811c9dc5;
      for (let i = 0; i < w.length; i++) {
        h ^= w.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
      return h >>> 0;
    };

    if (isShuffled) {
      due.sort((a, b) => hashWord(a.entry.word) - hashWord(b.entry.word));
      selectedNew.sort((a, b) => hashWord(a.word) - hashWord(b.word));
      fresh.sort((a, b) => hashWord(a.word) - hashWord(b.word));
      upcoming.sort((a, b) => hashWord(a.entry.word) - hashWord(b.entry.word));
    } else {
      due.sort((a, b) => a.prog.nextReviewAt - b.prog.nextReviewAt);
      upcoming.sort((a, b) => a.prog.nextReviewAt - b.prog.nextReviewAt);
    }

    // If user explicitly picked a batch (e.g. 随机选 -> 开始记忆), start with that batch right away
    const ordered: VocabEntry[] =
      selectedNew.length > 0
        ? [
            ...selectedNew,
            ...due.map((x) => x.entry),
            ...fresh,
            ...upcoming.map((x) => x.entry),
          ]
        : [
            ...due.map((x) => x.entry),
            ...fresh,
            ...upcoming.map((x) => x.entry),
          ];

    if (sessionRetryWords.length > 0) {
      const firstRetryKey = sessionRetryWords[0].toLowerCase();
      const retryEntry = entryMap.get(firstRetryKey);
      if (retryEntry && ordered.length > 1 && ordered[0].word.toLowerCase() !== firstRetryKey) {
        const filtered = ordered.filter((e) => e.word.toLowerCase() !== firstRetryKey);
        filtered.splice(Math.min(2, filtered.length), 0, retryEntry);
        return {
          dueCount: due.length,
          newCount: selectedNew.length + fresh.length,
          selectedRemaining: selectedNew.length,
          ordered: filtered,
        };
      }
    }

    return {
      dueCount: due.length,
      newCount: selectedNew.length + fresh.length,
      selectedRemaining: selectedNew.length,
      ordered,
    };
  }, [bookEntries, vocab.progress, isShuffled, shuffleSeed, todaySelectedWords, sessionRetryWords]);

  const currentEntry: VocabEntry | null = forcedWord || studyQueue.ordered[0] || null;
  const currentProg: VocabProgress | undefined = currentEntry
    ? vocab.progress[currentEntry.word.toLowerCase()]
    : undefined;

  const summary = useMemo(() => buildEbbinghausSummary(vocab.progress), [vocab.progress]);
  const todayLog = vocab.dailyLogs.find((l) => l.date === todayStr);
  const todayDone = (todayLog?.learned || 0) + (todayLog?.reviewed || 0);

  const speakWord = useCallback(
    async (word: string) => {
      if (!word) return;
      ttsService.stop();
      setSpeakingWord(word);
      try {
        await ttsService.speak(
          word,
          {
            ...settings,
            ttsNeuralVoice: 'en-US-AriaNeural',
            ttsRate: Math.min(1.15, Math.max(0.85, settings.ttsRate || 1)),
          },
          () => setSpeakingWord((cur) => (cur === word ? null : cur))
        );
      } catch {
        setSpeakingWord(null);
      }
    },
    [settings]
  );

  // Auto-speak when word changes if autoSpeak is enabled OR in pure dictation mode
  useEffect(() => {
    if (
      subTab === 'study' &&
      !sessionState.finished &&
      currentEntry?.word &&
      (vocab.autoSpeak || (studyMode === 'spell' && spellStyle === 'dictation'))
    ) {
      speakWord(currentEntry.word);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentEntry?.word, subTab, vocab.autoSpeak, studyMode, spellStyle, sessionState.finished]);

  const handleRate = useCallback(
    (rating: 'forgot' | 'fuzzy' | 'known') => {
      if (!currentEntry) return;
      const key = currentEntry.word.toLowerCase();
      const now = Date.now();
      const isNew = !vocab.progress[key];

      onUpdateVocab((prev) => {
        const nextProg = rateVocabWord(prev.progress[key], currentEntry.word, rating, now);
        const logs = [...prev.dailyLogs];
        const idx = logs.findIndex((l) => l.date === todayStr);
        if (idx >= 0) {
          logs[idx] = {
            ...logs[idx],
            learned: logs[idx].learned + (isNew ? 1 : 0),
            reviewed: logs[idx].reviewed + (isNew ? 0 : 1),
          };
        } else {
          logs.push({
            date: todayStr,
            learned: isNew ? 1 : 0,
            reviewed: isNew ? 0 : 1,
          });
        }
        return {
          ...prev,
          progress: {
            ...prev.progress,
            [key]: nextProg,
          },
          dailyLogs: logs.slice(-60),
        };
      });

      // Re-queue forgotten words in this session; clear if known
      setSessionRetryWords((prev) => {
        const rest = prev.filter((w) => w.toLowerCase() !== key);
        return rating === 'forgot' ? [...rest, currentEntry.word] : rest;
      });

      // Update current chapter/batch session progress for settlement card
      setSessionState((prev) => {
        const nextCompleted = prev.completedCount + 1;
        const alreadyForgot = prev.forgotWords.some((w) => w.word.toLowerCase() === key);
        const nextForgot =
          rating === 'forgot' && !alreadyForgot
            ? [...prev.forgotWords, currentEntry]
            : prev.forgotWords;
        return {
          ...prev,
          completedCount: nextCompleted,
          knownCount: prev.knownCount + (rating === 'known' ? 1 : 0),
          fuzzyCount: prev.fuzzyCount + (rating === 'fuzzy' ? 1 : 0),
          forgotWords: nextForgot,
          finished: nextCompleted >= prev.targetCount,
        };
      });

      setForcedWord(null);
      setRevealed(false);
      resetTypingState();
    },
    [currentEntry, onUpdateVocab, resetTypingState, todayStr, vocab.progress]
  );

  const handleMarkTooEasy = useCallback(() => {
    if (!currentEntry) return;
    const key = currentEntry.word.toLowerCase();
    const now = Date.now();
    const maxStage = EBBINGHAUS_STAGES[EBBINGHAUS_STAGES.length - 1];
    onUpdateVocab((prev) => ({
      ...prev,
      progress: {
        ...prev.progress,
        [key]: {
          word: currentEntry.word,
          stage: maxStage.stage,
          stabilityHours: maxStage.stabilityHours,
          reviewCount: (prev.progress[key]?.reviewCount || 0) + 1,
          lapseCount: prev.progress[key]?.lapseCount || 0,
          starred: prev.progress[key]?.starred || false,
          lastReviewedAt: now,
          nextReviewAt: now + maxStage.intervalMs,
          history: [
            ...(prev.progress[key]?.history || []).slice(-19),
            { timestamp: now, rating: 'known', stageAfter: maxStage.stage },
          ],
        },
      },
    }));
    setSessionRetryWords((prev) => prev.filter((w) => w.toLowerCase() !== key));
    setForcedWord(null);
    setRevealed(false);
    resetTypingState();
    onToast(`已将「${currentEntry.word}」标为熟词（30天后再复习）`);
  }, [currentEntry, onToast, onUpdateVocab, resetTypingState]);

  const handleToggleStar = useCallback(
    (entry: VocabEntry) => {
      const key = entry.word.toLowerCase();
      const now = Date.now();
      onUpdateVocab((prev) => {
        const existing = prev.progress[key];
        const nextStarred = !(existing?.starred ?? false);
        const updated: VocabProgress = existing
          ? { ...existing, starred: nextStarred }
          : {
              word: entry.word,
              stage: 0,
              stabilityHours: EBBINGHAUS_STAGES[0].stabilityHours,
              reviewCount: 0,
              lapseCount: 0,
              starred: nextStarred,
              lastReviewedAt: now,
              nextReviewAt: now,
              history: [],
            };
        return {
          ...prev,
          progress: {
            ...prev.progress,
            [key]: updated,
          },
        };
      });
    },
    [onUpdateVocab]
  );

  // TypeWords-style direct global keyboard typing in Spell mode (no input box needed!)
  useEffect(() => {
    if (subTab !== 'study' || studyMode !== 'spell' || !currentEntry || sessionState.finished) return;
    const target = currentEntry.word;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r') {
          e.preventDefault();
          speakWord(target);
        }
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        setPeekSpell((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        resetTypingState();
        return;
      }
      if (spellCompleted) return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        setWrongChar(null);
        setTypedPrefix((prev) => prev.slice(0, -1));
        return;
      }

      if (e.key.length === 1 && /^[a-zA-Z'\- ]$/.test(e.key)) {
        e.preventDefault();
        const expectedChar = target[typedPrefix.length];
        if (!expectedChar) return;

        if (e.key.toLowerCase() === expectedChar.toLowerCase()) {
          const nextPrefix = typedPrefix + expectedChar;
          setTypedPrefix(nextPrefix);
          setWrongChar(null);

          if (nextPrefix.length === target.length) {
            playTypingTone('success');
            setSpellCompleted(true);
            speakWord(target);
            const hadMistake = wrongCountInWord > 0 || peekSpell;
            autoAdvanceTimerRef.current = window.setTimeout(() => {
              handleRate(hadMistake ? 'fuzzy' : 'known');
            }, 520);
          } else {
            playTypingTone('key');
          }
        } else {
          playTypingTone('wrong');
          setWrongChar(e.key);
          setWrongCountInWord((c) => c + 1);
          if (wrongTimerRef.current) window.clearTimeout(wrongTimerRef.current);
          wrongTimerRef.current = window.setTimeout(() => {
            setWrongChar(null);
          }, 360);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    subTab,
    studyMode,
    currentEntry,
    typedPrefix,
    spellCompleted,
    wrongCountInWord,
    peekSpell,
    handleRate,
    playTypingTone,
    speakWord,
    resetTypingState,
    sessionState.finished,
  ]);

  // Keyboard shortcuts in study flashcard mode
  useEffect(() => {
    if (subTab !== 'study' || studyMode !== 'flashcard' || !currentEntry) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setRevealed((v) => !v);
      } else if (e.key === '1' && revealed) {
        e.preventDefault();
        handleRate('forgot');
      } else if (e.key === '2' && revealed) {
        e.preventDefault();
        handleRate('fuzzy');
      } else if (e.key === '3' && revealed) {
        e.preventDefault();
        handleRate('known');
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        speakWord(currentEntry.word);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [subTab, studyMode, currentEntry, revealed, handleRate, speakWord]);

  const handleDownloadEcdict = async () => {
    if (!window.electronAPI?.vocabDownloadEcdict) {
      onToast('请在 Electron 桌面端中使用一键同步 ECDICT');
      return;
    }
    setSyncingDict(true);
    try {
      const res = await window.electronAPI.vocabDownloadEcdict();
      onToast(res.message);
      if (res.ok && res.status) {
        setEcdictStatus(res.status);
        await refreshStatusAndBook(vocab.activeBook);
      }
    } finally {
      setSyncingDict(false);
    }
  };

  const handleImportEcdictCsv = async () => {
    if (!window.electronAPI?.vocabImportCsv) {
      onToast('请在 Electron 桌面端中导入本地 ECDICT CSV');
      return;
    }
    setImportingDict(true);
    try {
      const res = await window.electronAPI.vocabImportCsv();
      onToast(res.message);
      if (res.ok && res.status) {
        setEcdictStatus(res.status);
        await refreshStatusAndBook(vocab.activeBook);
      }
    } finally {
      setImportingDict(false);
    }
  };

  const handleInstallBook = async (book: VocabBookInfo) => {
    if (!window.electronAPI?.vocabInstallBook) {
      onToast('请先在终端 Ctrl+C 后重新运行 npm run dev 启用按需下载词书');
      return;
    }
    setInstallingBookId(book.id);
    try {
      const res = await window.electronAPI.vocabInstallBook(book.id);
      onToast(res.message);
      if (res.ok && res.status) {
        setEcdictStatus(res.status);
        if (book.id === vocab.activeBook) {
          await refreshStatusAndBook(vocab.activeBook);
        }
      }
    } finally {
      setInstallingBookId(null);
    }
  };

  const handleUninstallBook = async (book: VocabBookInfo) => {
    if (!window.electronAPI?.vocabUninstallBook) return;
    const res = await window.electronAPI.vocabUninstallBook(book.id);
    onToast(res.message);
    if (res.ok && res.status) {
      setEcdictStatus(res.status);
      if (book.id === vocab.activeBook) {
        await refreshStatusAndBook(vocab.activeBook);
      }
    }
  };

  // Library list sorted with active book pinned on top
  const sortedBooks = useMemo(() => {
    const list = ecdictStatus.books && ecdictStatus.books.length > 0 ? ecdictStatus.books : getStarterBooks();
    const starredCount = Object.values(vocab.progress).filter((p) => p.starred).length;
    return list
      .map((b) => (b.id === 'starred' ? { ...b, total: starredCount } : b))
      .sort((a, b) => {
        if (a.id === vocab.activeBook) return -1;
        if (b.id === vocab.activeBook) return 1;
        return 0;
      });
  }, [ecdictStatus.books, vocab.activeBook, vocab.progress]);

  // A-Z grouped word list for Library Detail / Manual Word Selection
  const inspectStats = useMemo(() => {
    let learned = 0;
    for (const e of inspectEntries) {
      if (vocab.progress[e.word.toLowerCase()]) learned++;
    }
    return {
      total: inspectEntries.length,
      learned,
      unlearned: inspectEntries.length - learned,
    };
  }, [inspectEntries, vocab.progress]);

  const groupedInspectEntries = useMemo(() => {
    if (!inspectBookId) return [];
    const q = pickerSearch.trim().toLowerCase();
    let list = q
      ? inspectEntries.filter(
          (e) =>
            e.word.toLowerCase().includes(q) ||
            e.translation.toLowerCase().includes(q)
        )
      : [...inspectEntries];

    if (pickerSort === 'az') {
      list.sort((a, b) => a.word.localeCompare(b.word));
    } else if (pickerSort === 'za') {
      list.sort((a, b) => b.word.localeCompare(a.word));
    } else if (pickerSort === 'unlearned') {
      list.sort((a, b) => {
        const la = vocab.progress[a.word.toLowerCase()] ? 1 : 0;
        const lb = vocab.progress[b.word.toLowerCase()] ? 1 : 0;
        if (la !== lb) return la - lb;
        return a.word.localeCompare(b.word);
      });
    } else if (pickerSort === 'random') {
      const hashPicker = (w: string) => {
        let h = pickerRandomSeed ^ 0x811c9dc5;
        for (let i = 0; i < w.length; i++) {
          h ^= w.charCodeAt(i);
          h = Math.imul(h, 0x01000193);
        }
        return h >>> 0;
      };
      list.sort((a, b) => hashPicker(a.word) - hashPicker(b.word));
    }

    // In random mode, show a single flat group so random order stays truly shuffled
    if (pickerSort === 'random') {
      return [{ letter: '随机', items: list.slice(0, q ? 120 : 200) }];
    }

    // Group by first letter (A-Z) for Learn-More style collapsible sections
    const groups = new Map<string, VocabEntry[]>();
    const cap = q ? 120 : 600;
    for (const entry of list.slice(0, cap)) {
      const ch = (entry.word[0] || '#').toUpperCase();
      const letter = /[A-Z]/.test(ch) ? ch : '#';
      const arr = groups.get(letter) || [];
      arr.push(entry);
      groups.set(letter, arr);
    }

    const keys = Array.from(groups.keys());
    if (pickerSort === 'az') keys.sort();
    else if (pickerSort === 'za') keys.sort((a, b) => b.localeCompare(a));
    return keys.map((letter) => ({ letter, items: groups.get(letter) || [] }));
  }, [inspectBookId, inspectEntries, pickerSearch, pickerSort, pickerRandomSeed, vocab.progress]);

  const draftSet = useMemo(
    () => new Set(draftSelected.map((w) => w.toLowerCase())),
    [draftSelected]
  );

  const flatVisibleInspectWords = useMemo(() => {
    const out: string[] = [];
    for (const g of groupedInspectEntries) {
      if (collapsedLetters[g.letter]) continue;
      for (const item of g.items) out.push(item.word);
    }
    return out;
  }, [groupedInspectEntries, collapsedLetters]);

  const toggleDraftWord = (word: string, shiftKey = false) => {
    const key = word.toLowerCase();

    // Shift + Click continuous range selection
    if (shiftKey && lastClickedWordRef.current) {
      const startIdx = flatVisibleInspectWords.findIndex(
        (w) => w.toLowerCase() === lastClickedWordRef.current?.toLowerCase()
      );
      const endIdx = flatVisibleInspectWords.findIndex((w) => w.toLowerCase() === key);
      if (startIdx !== -1 && endIdx !== -1) {
        const [lo, hi] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
        const rangeWords = flatVisibleInspectWords.slice(lo, hi + 1);
        setDraftSelected((prev) => {
          const map = new Map<string, string>();
          for (const w of prev) map.set(w.toLowerCase(), w);
          for (const w of rangeWords) {
            if (map.size >= 200) break;
            map.set(w.toLowerCase(), w);
          }
          return Array.from(map.values());
        });
        lastClickedWordRef.current = word;
        return;
      }
    }

    lastClickedWordRef.current = word;
    if (draftSet.has(key)) {
      setDraftSelected((prev) => prev.filter((w) => w.toLowerCase() !== key));
    } else {
      if (draftSelected.length >= 200) {
        onToast('单次最多多选 200 个单词');
        return;
      }
      setDraftSelected((prev) => [...prev, word]);
    }
  };

  const toggleSelectGroup = (items: VocabEntry[]) => {
    const allChecked = items.length > 0 && items.every((it) => draftSet.has(it.word.toLowerCase()));
    if (allChecked) {
      const removeSet = new Set(items.map((it) => it.word.toLowerCase()));
      setDraftSelected((prev) => prev.filter((w) => !removeSet.has(w.toLowerCase())));
    } else {
      setDraftSelected((prev) => {
        const map = new Map<string, string>();
        for (const w of prev) map.set(w.toLowerCase(), w);
        for (const it of items) {
          if (map.size >= 200) break;
          map.set(it.word.toLowerCase(), it.word);
        }
        return Array.from(map.values());
      });
    }
  };

  const handleAutoSelectWords = (mode: 'sequential' | 'random') => {
    const unlearned = inspectEntries.filter((e) => !vocab.progress[e.word.toLowerCase()]);
    if (unlearned.length === 0) {
      onToast('当前词书已全部学完！');
      return;
    }
    const count = Math.max(1, pickerBatchSize);
    let picked: VocabEntry[];
    if (mode === 'sequential') {
      picked = unlearned.slice(0, count);
    } else {
      const copy = [...unlearned];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      picked = copy.slice(0, count);
    }
    setDraftSelected(picked.map((e) => e.word));
    onToast(mode === 'sequential' ? `已顺选 ${picked.length} 个未学词` : `已随机挑选 ${picked.length} 个未学词`);
  };

  const handleConfirmSelectedWords = () => {
    if (!inspectBookId) return;
    const batchTarget = draftSelected.length > 0 ? draftSelected.length : Math.max(5, vocab.dailyGoal || 20);
    onUpdateVocab((prev) => ({
      ...prev,
      activeBook: inspectBookId,
      selectedDate: todayStr,
      selectedWords: draftSelected,
    }));
    setSessionState({
      targetCount: batchTarget,
      completedCount: 0,
      knownCount: 0,
      fuzzyCount: 0,
      forgotWords: [],
      startedAt: Date.now(),
      finished: false,
    });
    setInspectBookId(null);
    setSubTab('study');
    onToast(
      draftSelected.length > 0
        ? `已开启 ${draftSelected.length} 词本组练习（完成后自动结算）`
        : '已切换词书，开始背诵'
    );
  };

  const handleStartNextSession = (retryWrongOnly = false) => {
    if (retryWrongOnly && sessionState.forgotWords.length > 0) {
      const wrongList = sessionState.forgotWords;
      onUpdateVocab((prev) => ({
        ...prev,
        selectedDate: todayStr,
        selectedWords: wrongList.map((w) => w.word),
      }));
      setForcedWord(wrongList[0]);
      setSessionState({
        targetCount: wrongList.length,
        completedCount: 0,
        knownCount: 0,
        fuzzyCount: 0,
        forgotWords: [],
        startedAt: Date.now(),
        finished: false,
      });
      setRevealed(false);
      resetTypingState();
      return;
    }

    setSessionState({
      targetCount: Math.max(5, vocab.dailyGoal || 20),
      completedCount: 0,
      knownCount: 0,
      fuzzyCount: 0,
      forgotWords: [],
      startedAt: Date.now(),
      finished: false,
    });
    setForcedWord(null);
    setRevealed(false);
    resetTypingState();
  };

  const forgotNext = previewNextStage(currentProg, 'forgot');
  const fuzzyNext = previewNextStage(currentProg, 'fuzzy');
  const knownNext = previewNextStage(currentProg, 'known');
  const currentRetention = currentProg ? computeRetentionPercent(currentProg) : null;
  const exchanges = currentEntry ? parseExchange(currentEntry.exchange) : [];

  return (
    <div className="vocab-stage">
      {/* Single Clean Toolbar Row */}
      <div className="vocab-toolbar">
        <div className="vocab-seg">
          <button
            type="button"
            className={`vocab-seg-btn ${subTab === 'study' ? 'active' : ''}`}
            onClick={() => setSubTab('study')}
          >
            <BookOpen size={12} /> 背单词
            {summary.dueCount > 0 && <span className="vocab-due-dot">{summary.dueCount}</span>}
          </button>
          <button
            type="button"
            className={`vocab-seg-btn ${subTab === 'library' ? 'active' : ''}`}
            onClick={() => {
              setSubTab('library');
              setInspectBookId(null);
            }}
          >
            <Library size={12} /> 词库
          </button>
          <button
            type="button"
            className={`vocab-seg-btn ${subTab === 'curve' ? 'active' : ''}`}
            onClick={() => setSubTab('curve')}
          >
            <TrendingUp size={12} /> 曲线
          </button>
          <button
            type="button"
            className={`vocab-seg-btn ${subTab === 'dict' ? 'active' : ''}`}
            onClick={() => setSubTab('dict')}
          >
            <Search size={12} /> 查词
          </button>
        </div>

        {subTab === 'study' && (
          <div className="vocab-toolbar-actions">
            <button
              type="button"
              className={`ai-pill-btn ${studyMode === 'spell' ? 'active' : ''}`}
              onClick={() => {
                const next = studyMode === 'flashcard' ? 'spell' : 'flashcard';
                setStudyMode(next);
                setRevealed(false);
                resetTypingState();
              }}
              title={studyMode === 'spell' ? '当前拼写模式，点击切回识记' : '切换为 TypeWords 跟写/默写模式'}
            >
              {studyMode === 'spell' ? <Keyboard size={12} /> : <Sparkles size={12} />}
              {studyMode === 'spell' ? '拼写' : '识记'}
            </button>
            <button
              type="button"
              className={`vocab-tool-icon ${isShuffled ? 'active' : ''}`}
              onClick={() => {
                const next = !isShuffled;
                setShuffleSeed(Date.now());
                setForcedWord(null);
                setRevealed(false);
                onUpdateVocab((prev) => ({ ...prev, shuffleOrder: next }));
                onToast(next ? '已切换为乱序背词' : '已切换为顺序背词');
              }}
              title={isShuffled ? '当前乱序（点击切回顺序）' : '点击打乱背词顺序'}
            >
              <Shuffle size={13} />
            </button>
            {isShuffled && (
              <button
                type="button"
                className="vocab-tool-icon"
                onClick={() => {
                  setShuffleSeed(Date.now());
                  setForcedWord(null);
                  setRevealed(false);
                }}
                title="随机换一词"
              >
                <RefreshCw size={12} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: STUDY VIEW */}
      {subTab === 'study' && (
        <div className="vocab-study-body">
          {sessionState.finished ? (
            /* Chapter / Batch Settlement Summary Card */
            <div className="vocab-summary-card">
              <div className="vocab-summary-head">
                <span className="vocab-summary-title">本组小节完成</span>
                <span className="vocab-summary-badge">
                  共 {sessionState.completedCount} 词
                </span>
              </div>

              <div className="ebb-kpi-grid">
                <div className="ebb-kpi-card">
                  <span className="ebb-kpi-val green">
                    {sessionState.completedCount > 0
                      ? Math.round((sessionState.knownCount / sessionState.completedCount) * 100)
                      : 100}
                    %
                  </span>
                  <span className="ebb-kpi-label">一次记住率</span>
                </div>
                <div className="ebb-kpi-card">
                  <span className="ebb-kpi-val accent">{sessionState.knownCount}</span>
                  <span className="ebb-kpi-label">认识</span>
                </div>
                <div className="ebb-kpi-card">
                  <span className="ebb-kpi-val amber">{sessionState.fuzzyCount}</span>
                  <span className="ebb-kpi-label">模糊</span>
                </div>
                <div className="ebb-kpi-card">
                  <span className="ebb-kpi-val">
                    {Math.max(1, Math.round((Date.now() - sessionState.startedAt) / 1000))}s
                  </span>
                  <span className="ebb-kpi-label">本组用时</span>
                </div>
              </div>

              {sessionState.forgotWords.length > 0 && (
                <div className="vocab-summary-wrong-box">
                  <div className="vocab-dict-section-label">
                    本组未掌握词（点击发音 · 共 {sessionState.forgotWords.length} 个）
                  </div>
                  <div className="vocab-exchange-row">
                    {sessionState.forgotWords.map((w) => (
                      <button
                        key={w.word}
                        type="button"
                        className="vocab-summary-wrong-chip"
                        onClick={() => speakWord(w.word)}
                      >
                        <Volume2 size={11} />
                        <strong>{w.word}</strong>
                        <span>{w.translation.split('\n')[0]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="vocab-summary-actions">
                {sessionState.forgotWords.length > 0 && (
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() => handleStartNextSession(true)}
                  >
                    <RefreshCw size={12} /> 重练错词 ({sessionState.forgotWords.length})
                  </button>
                )}
                <button
                  type="button"
                  className="btn-primary-sm"
                  onClick={() => handleStartNextSession(false)}
                >
                  继续下一组 ({Math.max(5, vocab.dailyGoal || 20)} 词)
                </button>
              </div>
            </div>
          ) : loadingBook ? (
            <div className="vocab-empty-card">
              <Loader2 size={20} className="spin" />
              <span>正在加载词书...</span>
            </div>
          ) : !currentEntry ? (
            <div className="vocab-empty-card">
              <span>
                {vocab.activeBook === 'starred'
                  ? '生词本还没有收藏单词，可在背单词或查词时点击 ★ 加入。'
                  : '当前词书暂无词条，可在「词库」页切换词书。'}
              </span>
              <button type="button" className="btn-primary-sm" onClick={() => setSubTab('library')}>
                去词库选书
              </button>
            </div>
          ) : (
            <div className="vocab-card">
              {/* Word Header */}
              <div className="vocab-word-head">
                <div className="vocab-word-main">
                  {studyMode === 'spell' ? (
                    <div
                      className={`tw-word-stage ${wrongChar ? 'shake' : ''} ${spellCompleted ? 'done' : ''}`}
                      style={{ fontSize: fontSize + 13 }}
                      title="直接敲击键盘拼写（Tab 偷看 · Esc 清空）"
                    >
                      {Array.from(currentEntry.word).map((ch, idx) => {
                        const isTyped = idx < typedPrefix.length;
                        const isCursor = idx === typedPrefix.length && !spellCompleted;
                        const isWrongHere = isCursor && wrongChar !== null;
                        const hideLetter =
                          spellStyle !== 'follow' && !peekSpell && !isTyped && !spellCompleted;
                        return (
                          <span
                            key={idx}
                            className={`tw-char ${
                              isTyped
                                ? 'typed'
                                : isWrongHere
                                ? 'wrong'
                                : isCursor
                                ? 'cursor'
                                : hideLetter
                                ? 'hidden'
                                : 'pending'
                            }`}
                          >
                            {isWrongHere ? wrongChar : hideLetter ? '_' : ch}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="vocab-word-text" style={{ fontSize: fontSize + 11 }}>
                      {currentEntry.word}
                    </div>
                  )}

                  <div className="vocab-phonetic-row">
                    {currentEntry.phonetic && !(studyMode === 'spell' && spellStyle === 'dictation' && !peekSpell && !spellCompleted) && (
                      <span className="vocab-phonetic">/{currentEntry.phonetic}/</span>
                    )}
                    <button
                      type="button"
                      className={`vocab-speak-btn ${speakingWord === currentEntry.word ? 'active' : ''}`}
                      onClick={() => speakWord(currentEntry.word)}
                      title={studyMode === 'spell' ? '朗读发音 (Cmd/Ctrl+R)' : '朗读发音 (快捷键 R)'}
                    >
                      <Volume2 size={14} />
                    </button>
                    {studyMode === 'spell' && (
                      <>
                        <button
                          type="button"
                          className={`vocab-subtle-pill ${spellStyle !== 'follow' ? 'active' : ''}`}
                          onClick={() => {
                            const next: SpellStyle =
                              spellStyle === 'follow'
                                ? 'blind'
                                : spellStyle === 'blind'
                                ? 'dictation'
                                : 'follow';
                            setSpellStyle(next);
                            setPeekSpell(false);
                            if (next === 'dictation' && currentEntry) {
                              speakWord(currentEntry.word);
                            }
                          }}
                          title="点击循环切换：跟写（浅灰提示）→ 默写（看释义盲拼）→ 听写（仅听发音盲拼）"
                        >
                          {spellStyle === 'dictation' ? (
                            <Headphones size={11} />
                          ) : spellStyle === 'blind' ? (
                            <EyeOff size={11} />
                          ) : (
                            <Eye size={11} />
                          )}
                          {spellStyle === 'dictation'
                            ? '听写'
                            : spellStyle === 'blind'
                            ? '默写'
                            : '跟写'}
                        </button>
                        <button
                          type="button"
                          className={`vocab-subtle-pill ${soundEnabled ? 'active' : ''}`}
                          onClick={() => setSoundEnabled((v) => !v)}
                          title="开关打字按键音效"
                        >
                          {soundEnabled ? '音效: 开' : '音效: 关'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="vocab-word-head-right">
                  <button
                    type="button"
                    className="vocab-card-stats"
                    onClick={handleMarkTooEasy}
                    title="熟词一键标熟，直接进入 30 天长期记忆"
                  >
                    标熟跳过
                  </button>
                  <button
                    type="button"
                    className="vocab-card-stats"
                    onClick={() => {
                      setSubTab('library');
                      handleOpenBookDetail(vocab.activeBook);
                    }}
                    title={`本组小节 ${sessionState.completedCount}/${sessionState.targetCount} · 今日 ${todayDone}/${vocab.dailyGoal}（点击选词）`}
                  >
                    本组 {sessionState.completedCount}/{sessionState.targetCount}
                  </button>
                  <button
                    type="button"
                    className={`star-btn vocab-star-btn ${currentProg?.starred ? 'starred' : ''}`}
                    onClick={() => handleToggleStar(currentEntry)}
                    title={currentProg?.starred ? '移出生词本' : '加入生词本'}
                  >
                    <Star size={16} fill={currentProg?.starred ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>

              {/* Exam tags + Ebbinghaus mini status */}
              <div className="vocab-badges-row">
                {currentEntry.oxford && <span className="vocab-tag oxford">牛津3000</span>}
                {currentEntry.collins > 0 && (
                  <span className="vocab-tag collins">柯林斯 {currentEntry.collins}★</span>
                )}
                {currentEntry.tags
                  .filter((t) => t !== 'essential')
                  .slice(0, 4)
                  .map((t) => (
                    <span key={t} className="vocab-tag">
                      {TAG_LABEL_MAP[t] || t.toUpperCase()}
                    </span>
                  ))}
                {currentProg && currentRetention !== null && (
                  <button
                    type="button"
                    className="vocab-ebb-chip"
                    onClick={() => setSubTab('curve')}
                    title="点击查看艾宾浩斯记忆曲线"
                  >
                    阶段 {currentProg.stage + 1}/9 · 留存 {currentRetention}% ·{' '}
                    {formatTimeUntil(currentProg.nextReviewAt)}
                  </button>
                )}
              </div>

              {/* Study Body: Flashcard or TypeWords-style Direct Typing */}
              {studyMode === 'spell' ? (
                <div className="vocab-spell-zone">
                  {spellStyle === 'dictation' && !peekSpell && !spellCompleted ? (
                    <button
                      type="button"
                      className="vocab-dictation-prompt"
                      onClick={() => speakWord(currentEntry.word)}
                    >
                      <Headphones size={16} />
                      <span>纯听写模式：点击重听发音，直接敲键盘盲拼（Tab 偷看释义与原词）</span>
                    </button>
                  ) : (
                    <>
                      <div className="vocab-trans-box pre-wrap" style={{ fontSize: Math.max(13, fontSize - 1) }}>
                        {currentEntry.translation}
                      </div>
                      {currentEntry.memory && (
                        <div className="vocab-memory-box">
                          <Lightbulb size={13} className="vocab-memory-icon" />
                          <span>{currentEntry.memory}</span>
                        </div>
                      )}
                    </>
                  )}
                  <div className="tw-hint-bar">
                    {spellCompleted ? (
                      <span className="tw-hint-good">
                        拼写完成！正在自动进入下一词...
                      </span>
                    ) : (
                      <span>
                        直接敲击键盘拼写 · <strong>Tab</strong> {peekSpell ? '隐藏提示' : '偷看'} ·{' '}
                        <strong>Esc</strong> 重拼 · <strong>Cmd/Ctrl+R</strong> 重听
                        {wrongCountInWord > 0 ? ` · 拼错 ${wrongCountInWord} 次` : ''}
                      </span>
                    )}
                  </div>
                </div>
              ) : revealed ? (
                <div className="vocab-meaning-panel">
                  <div className="vocab-trans-box pre-wrap" style={{ fontSize: Math.max(13, fontSize - 1) }}>
                    {currentEntry.translation}
                  </div>
                  {currentEntry.memory && (
                    <div className="vocab-memory-box">
                      <Lightbulb size={13} className="vocab-memory-icon" />
                      <span>{currentEntry.memory}</span>
                    </div>
                  )}
                  {currentEntry.example && (
                    <div className="vocab-example-box pre-wrap">{currentEntry.example}</div>
                  )}
                  {currentEntry.definition && !currentEntry.example && (
                    <div className="vocab-def-box pre-wrap">{currentEntry.definition}</div>
                  )}
                  {currentEntry.phrases && currentEntry.phrases.length > 0 && (
                    <div className="vocab-exchange-row">
                      {currentEntry.phrases.slice(0, 3).map((p, i) => (
                        <span key={i} className="vocab-exchange-chip">
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                  {currentEntry.derivedWords && currentEntry.derivedWords.length > 0 && (
                    <div className="vocab-exchange-row">
                      {currentEntry.derivedWords.slice(0, 4).map((dw, i) => (
                        <span key={i} className="vocab-exchange-chip">
                          {dw}
                        </span>
                      ))}
                    </div>
                  )}
                  {exchanges.length > 0 && (
                    <div className="vocab-exchange-row">
                      {exchanges.map((ex, i) => (
                        <span key={i} className="vocab-exchange-chip">
                          {ex.label}: {ex.value}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="vocab-reveal-btn"
                  onClick={() => setRevealed(true)}
                >
                  <span>点击或按 Space 查看释义与助记</span>
                </button>
              )}

              {/* Ebbinghaus 3-level feedback footer */}
              <div className="vocab-rating-row">
                <button
                  type="button"
                  className="vocab-rate-btn forgot"
                  onClick={() => handleRate('forgot')}
                >
                  <span className="vocab-rate-title">不认识</span>
                  <span className="vocab-rate-sub">{forgotNext.label}后 · 本轮复现</span>
                </button>
                <button
                  type="button"
                  className="vocab-rate-btn fuzzy"
                  onClick={() => handleRate('fuzzy')}
                >
                  <span className="vocab-rate-title">模糊</span>
                  <span className="vocab-rate-sub">{fuzzyNext.label}后</span>
                </button>
                <button
                  type="button"
                  className="vocab-rate-btn known"
                  onClick={() => handleRate('known')}
                >
                  <span className="vocab-rate-title">认识</span>
                  <span className="vocab-rate-sub">{knownNext.label}后</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIBRARY & MANUAL WORD SELECTION (Learn-More Dual-View UX) */}
      {subTab === 'library' && !inspectBookId && (
        <div className="vocab-lib-body">
          {needsMainRestart && (
            <div className="vocab-picker-sync-tip">
              <span>
                检测到桌面主进程尚未重启：请在终端 <strong>Ctrl+C</strong> 后重新运行{' '}
                <strong>npm run dev</strong>，即可自动加载本地全套数千词词书并启用按需下载安装。
              </span>
            </div>
          )}

          {/* Compact Minimalist Study Settings Strip */}
          <div className="vocab-lib-settings">
            <label className="vocab-setting-item">
              <span>每日目标</span>
              <select
                className="vocab-mini-select"
                value={vocab.dailyGoal}
                onChange={(e) =>
                  onUpdateVocab((prev) => ({ ...prev, dailyGoal: Number(e.target.value) || 20 }))
                }
              >
                {[10, 20, 30, 50, 80].map((n) => (
                  <option key={n} value={n}>
                    {n} 词
                  </option>
                ))}
              </select>
            </label>

            <div className="vocab-lib-settings-right">
              <button
                type="button"
                className={`vocab-subtle-pill ${isShuffled ? 'active' : ''}`}
                onClick={() =>
                  onUpdateVocab((prev) => ({ ...prev, shuffleOrder: !prev.shuffleOrder }))
                }
              >
                <Shuffle size={11} /> {isShuffled ? '乱序' : '顺序'}
              </button>
              <button
                type="button"
                className={`vocab-subtle-pill ${vocab.autoSpeak ? 'active' : ''}`}
                onClick={() =>
                  onUpdateVocab((prev) => ({ ...prev, autoSpeak: !prev.autoSpeak }))
                }
              >
                <Volume2 size={11} /> 自动发音
              </button>
            </div>
          </div>

          {/* Clean Borderless Grouped Wordbook List */}
          <div className="vocab-book-list">
            {sortedBooks.map((book) => {
              const isActive = book.id === vocab.activeBook;
              const learnedInActive = isActive
                ? bookEntries.filter((e) => Boolean(vocab.progress[e.word.toLowerCase()])).length
                : 0;
              const pct =
                isActive && book.total > 0
                  ? Math.min(100, Math.round((learnedInActive / book.total) * 100))
                  : 0;

              return (
                <div
                  key={book.id}
                  className={`vocab-book-row ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    if (!book.installed) return;
                    if (isActive) {
                      setSubTab('study');
                    } else {
                      onUpdateVocab((prev) => ({
                        ...prev,
                        activeBook: book.id,
                        selectedWords: [],
                      }));
                      onToast(`已切换词书：${book.name}`);
                    }
                  }}
                >
                  <div className="vocab-book-row-main">
                    <div className="vocab-book-title-row">
                      <span className="vocab-book-name">{book.name}</span>
                      <span className="vocab-book-count">{book.total.toLocaleString()} 词</span>
                      {isActive && <span className="vocab-book-active-tag">当前</span>}
                    </div>

                    {isActive && book.installed && book.total > 0 ? (
                      <div className="vocab-book-progress-row">
                        <div className="vocab-book-progress-track">
                          <div className="vocab-book-progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="vocab-book-progress-text">
                          {learnedInActive}/{book.total}
                        </span>
                      </div>
                    ) : (
                      <div className="vocab-book-desc">{book.description}</div>
                    )}
                  </div>

                  <div
                    className="vocab-book-row-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!book.installed ? (
                      <button
                        type="button"
                        className="vocab-row-btn"
                        disabled={installingBookId === book.id}
                        onClick={() => handleInstallBook(book)}
                      >
                        {installingBookId === book.id ? (
                          <Loader2 size={12} className="spin" />
                        ) : (
                          <Download size={12} />
                        )}
                        <span>{installingBookId === book.id ? '安装中' : '安装'}</span>
                      </button>
                    ) : (
                      <>
                        {!isActive && (
                          <button
                            type="button"
                            className="vocab-row-btn"
                            onClick={() => {
                              onUpdateVocab((prev) => ({
                                ...prev,
                                activeBook: book.id,
                                selectedWords: [],
                              }));
                              onToast(`已切换词书：${book.name}`);
                            }}
                          >
                            使用
                          </button>
                        )}
                        <button
                          type="button"
                          className={`vocab-row-btn ${isActive ? 'primary' : 'ghost'}`}
                          onClick={() => handleOpenBookDetail(book.id)}
                        >
                          选词
                        </button>
                        {book.removable && (
                          <button
                            type="button"
                            className="icon-btn-sm danger"
                            title="卸载该词书"
                            onClick={() => handleUninstallBook(book)}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Subtle ECDICT Extension Footer inside Library */}
          <div className="vocab-lib-ext-foot">
            <span className="vocab-lib-ext-text">
              共 {ecdictStatus.totalWords.toLocaleString()} 词 · 支持扩展 ECDICT
            </span>
            <div className="vocab-lib-ext-actions">
              <button
                type="button"
                className="composer-link"
                onClick={handleDownloadEcdict}
                disabled={syncingDict || importingDict}
              >
                {syncingDict ? <Loader2 size={11} className="spin" /> : <Download size={11} />}
                {syncingDict ? '同步中...' : '同步 ECDICT'}
              </button>
              <button
                type="button"
                className="composer-link"
                onClick={handleImportEcdictCsv}
                disabled={syncingDict || importingDict}
              >
                {importingDict ? <Loader2 size={11} className="spin" /> : <FolderUp size={11} />}
                导入 CSV
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2B: BOOK WORD LIST & MOMO-STYLE MANUAL WORD SELECTION */}
      {subTab === 'library' && inspectBookId && (
        <div className="vocab-picker-panel">
          {/* Header */}
          <div className="vocab-picker-top">
            <button
              type="button"
              className="composer-link"
              onClick={() => setInspectBookId(null)}
            >
              <ArrowLeft size={13} /> 词库
            </button>
            <span className="vocab-picker-book-name">
              {sortedBooks.find((b) => b.id === inspectBookId)?.name || inspectBookId}
            </span>
            <span className="vocab-picker-mini-stat">
              未学 {inspectStats.unlearned} · 已学 {inspectStats.learned} · 共 {inspectStats.total}
            </span>
          </div>

          {/* Search + Clean Sort Dropdown */}
          <div className="vocab-picker-head">
            <div className="jump-search-box vocab-picker-search">
              <Search size={12} />
              <input
                type="text"
                placeholder={`搜索 ${inspectStats.total} 个单词（中/英文）...`}
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
              />
              {pickerSearch && (
                <button
                  type="button"
                  className="composer-link"
                  onClick={() => setPickerSearch('')}
                >
                  清除
                </button>
              )}
            </div>
            <select
              className="vocab-mini-select vocab-sort-select"
              value={pickerSort}
              onChange={(e) => {
                const next = e.target.value as WordSortMode;
                setPickerSort(next);
                if (next === 'random') setPickerRandomSeed(Date.now());
              }}
              title="切换词表排序方式"
            >
              <option value="default">默认排序</option>
              <option value="az">A → Z</option>
              <option value="za">Z → A</option>
              <option value="unlearned">未学优先</option>
              <option value="random">随机打乱</option>
            </select>
          </div>

          {/* A-Z Grouped Collapsible Word List */}
          {loadingInspect ? (
            <div className="vocab-empty-card">
              <Loader2 size={18} className="spin" />
              <span>正在展开词表...</span>
            </div>
          ) : (
            <div className="vocab-picker-list">
              {groupedInspectEntries.length === 0 ? (
                <div className="jump-empty">暂无匹配的单词</div>
              ) : (
                groupedInspectEntries.map((group) => {
                  const isCollapsed = Boolean(collapsedLetters[group.letter]);
                  const allGroupChecked =
                    group.items.length > 0 &&
                    group.items.every((it) => draftSet.has(it.word.toLowerCase()));
                  return (
                    <div key={group.letter} className="vocab-az-group">
                      <div className="vocab-az-header-row">
                        <button
                          type="button"
                          className="vocab-az-header"
                          onClick={() =>
                            setCollapsedLetters((prev) => ({
                              ...prev,
                              [group.letter]: !prev[group.letter],
                            }))
                          }
                        >
                          {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                          <span className="vocab-az-letter">{group.letter}</span>
                          <span className="vocab-az-count">{group.items.length}</span>
                        </button>
                        <button
                          type="button"
                          className="composer-link vocab-az-select-all"
                          onClick={() => toggleSelectGroup(group.items)}
                        >
                          {allGroupChecked ? '取消本组' : '全选本组'}
                        </button>
                      </div>

                      {!isCollapsed &&
                        group.items.map((entry) => {
                          const key = entry.word.toLowerCase();
                          const prog = vocab.progress[key];
                          const checked = draftSet.has(key);
                          return (
                            <div
                              key={entry.word}
                              className={`vocab-picker-row ${checked ? 'active' : ''}`}
                              onClick={(e) => toggleDraftWord(entry.word, e.shiftKey)}
                            >
                              <input
                                type="checkbox"
                                className="vocab-picker-check"
                                checked={checked}
                                onChange={() => {}}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleDraftWord(entry.word, e.shiftKey);
                                }}
                              />
                              <div className="vocab-picker-row-main">
                                <span className="vocab-picker-word">{entry.word}</span>
                                {entry.phonetic && (
                                  <span className="vocab-picker-phonetic">/{entry.phonetic}/</span>
                                )}
                                <span className="vocab-picker-trans">
                                  {entry.translation.replace(/\n/g, '；')}
                                </span>
                              </div>
                              <div className="vocab-picker-row-right">
                                {prog && (
                                  <span className="vocab-picker-stage">阶{prog.stage + 1}</span>
                                )}
                                <button
                                  type="button"
                                  className="composer-link accent vocab-picker-go"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onUpdateVocab((prev) => ({
                                      ...prev,
                                      activeBook: inspectBookId,
                                    }));
                                    setForcedWord(entry);
                                    setRevealed(false);
                                    resetTypingState();
                                    setInspectBookId(null);
                                    setSubTab('study');
                                  }}
                                >
                                  背诵
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Fixed Bottom Action Bar (Always pinned inside panel) */}
          <div className="vocab-picker-footer">
            <select
              className="vocab-mini-select"
              value={pickerBatchSize}
              onChange={(e) => setPickerBatchSize(Number(e.target.value) || 20)}
              title="设置本次顺选/随机选词数量（也是本组结算词数）"
            >
              {[10, 15, 20, 30, 50].map((n) => (
                <option key={n} value={n}>
                  {n} 词/组
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => handleAutoSelectWords('sequential')}
            >
              顺选
            </button>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => handleAutoSelectWords('random')}
            >
              <Shuffle size={11} /> 随机选
            </button>
            {draftSelected.length > 0 && (
              <button
                type="button"
                className="composer-link"
                onClick={() => setDraftSelected([])}
              >
                清空
              </button>
            )}
            <button
              type="button"
              className="btn-primary-sm vocab-picker-confirm"
              onClick={handleConfirmSelectedWords}
            >
              {draftSelected.length > 0 ? `开始背这 ${draftSelected.length} 词` : '开始记忆'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: EBBINGHAUS MEMORY CURVE */}
      {subTab === 'curve' && (
        <EbbinghausChart
          progressMap={vocab.progress}
          currentWord={currentEntry?.word}
          onStartDueReview={() => {
            setForcedWord(null);
            setSubTab('study');
          }}
        />
      )}

      {/* TAB 4: CLEAN DICTIONARY SEARCH WITH DIRECT WORD DETAIL */}
      {subTab === 'dict' && (() => {
        const activeDetail =
          selectedDictEntry ||
          (dictQuery.trim() && dictResults.length > 0 ? dictResults[0] : null);
        const detailProg = activeDetail
          ? vocab.progress[activeDetail.word.toLowerCase()]
          : undefined;
        const detailExchanges = activeDetail ? parseExchange(activeDetail.exchange) : [];
        const otherResults = activeDetail
          ? dictResults.filter((e) => e.word.toLowerCase() !== activeDetail.word.toLowerCase())
          : dictResults;

        return (
          <div className="vocab-dict-body">
            <div className="jump-search-box vocab-search-box">
              <Search size={13} />
              <input
                type="text"
                placeholder="输入英文单词或中文释义即时查词..."
                value={dictQuery}
                onChange={(e) => {
                  setDictQuery(e.target.value);
                  setSelectedDictEntry(null);
                }}
                autoFocus
              />
              {searchingDict && <Loader2 size={13} className="spin" />}
              {dictQuery && !searchingDict && (
                <button
                  type="button"
                  className="composer-link"
                  onClick={() => {
                    setDictQuery('');
                    setSelectedDictEntry(null);
                  }}
                >
                  清除
                </button>
              )}
            </div>

            {activeDetail ? (
              <div className="vocab-detail-card">
                <div className="vocab-word-head">
                  <div className="vocab-word-main">
                    <div className="vocab-word-text" style={{ fontSize: fontSize + 9 }}>
                      {activeDetail.word}
                    </div>
                    <div className="vocab-phonetic-row">
                      {activeDetail.phonetic && (
                        <span className="vocab-phonetic">/{activeDetail.phonetic}/</span>
                      )}
                      <button
                        type="button"
                        className={`vocab-speak-btn ${speakingWord === activeDetail.word ? 'active' : ''}`}
                        onClick={() => speakWord(activeDetail.word)}
                        title="朗读发音"
                      >
                        <Volume2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="vocab-word-head-right">
                    <button
                      type="button"
                      className={`star-btn vocab-star-btn ${detailProg?.starred ? 'starred' : ''}`}
                      onClick={() => handleToggleStar(activeDetail)}
                      title={detailProg?.starred ? '移出生词本' : '加入生词本'}
                    >
                      <Star size={15} fill={detailProg?.starred ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      className="vocab-row-btn primary"
                      onClick={() => {
                        setForcedWord(activeDetail);
                        setRevealed(false);
                        setSubTab('study');
                      }}
                    >
                      去背诵
                    </button>
                  </div>
                </div>

                <div className="vocab-trans-box pre-wrap" style={{ fontSize: Math.max(13, fontSize - 1) }}>
                  {activeDetail.translation}
                </div>

                {activeDetail.definition && (
                  <div className="vocab-def-box pre-wrap">{activeDetail.definition}</div>
                )}

                {activeDetail.memory && (
                  <div className="vocab-memory-box">
                    <Lightbulb size={13} className="vocab-memory-icon" />
                    <span>{activeDetail.memory}</span>
                  </div>
                )}

                {activeDetail.example && (
                  <div className="vocab-example-box pre-wrap">{activeDetail.example}</div>
                )}

                {activeDetail.phrases && activeDetail.phrases.length > 0 && (
                  <div className="vocab-exchange-row">
                    {activeDetail.phrases.slice(0, 4).map((p, i) => (
                      <span key={i} className="vocab-exchange-chip">
                        {p}
                      </span>
                    ))}
                  </div>
                )}

                {activeDetail.derivedWords && activeDetail.derivedWords.length > 0 && (
                  <div className="vocab-exchange-row">
                    {activeDetail.derivedWords.slice(0, 5).map((dw, i) => (
                      <span key={i} className="vocab-exchange-chip">
                        {dw}
                      </span>
                    ))}
                  </div>
                )}

                {detailExchanges.length > 0 && (
                  <div className="vocab-exchange-row">
                    {detailExchanges.map((ex, i) => (
                      <span key={i} className="vocab-exchange-chip">
                        {ex.label}: {ex.value}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : dictQuery.trim() && !searchingDict ? (
              <div className="jump-empty">未找到匹配词条</div>
            ) : !dictQuery.trim() ? (
              <div className="vocab-dict-empty">
                <Search size={20} style={{ opacity: 0.35 }} />
                <span>输入英文单词或中文释义即时查词</span>
              </div>
            ) : null}

            {otherResults.length > 0 && (
              <div className="vocab-dict-list">
                {activeDetail && <div className="vocab-dict-section-label">相关词条</div>}
                {otherResults.slice(0, 20).map((entry) => {
                  const prog = vocab.progress[entry.word.toLowerCase()];
                  return (
                    <div
                      key={entry.word}
                      className="vocab-dict-item clickable"
                      onClick={() => setSelectedDictEntry(entry)}
                    >
                      <div className="vocab-dict-left">
                        <div className="vocab-dict-word-line">
                          <span className="vocab-dict-word">{entry.word}</span>
                          {entry.phonetic && (
                            <span className="vocab-dict-phonetic">/{entry.phonetic}/</span>
                          )}
                        </div>
                        <div className="vocab-dict-trans">
                          {entry.translation.replace(/\n/g, '；')}
                        </div>
                      </div>
                      <div className="vocab-dict-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="icon-btn-sm"
                          onClick={() => speakWord(entry.word)}
                          title="朗读发音"
                        >
                          <Volume2 size={13} />
                        </button>
                        <button
                          type="button"
                          className={`star-btn ${prog?.starred ? 'starred' : ''}`}
                          onClick={() => handleToggleStar(entry)}
                          title={prog?.starred ? '移出生词本' : '加入生词本'}
                        >
                          <Star size={13} fill={prog?.starred ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
