import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FolderUp,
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
type WordSortMode = 'default' | 'az' | 'za' | 'unlearned';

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
  const [spellInput, setSpellInput] = useState('');
  const [spellChecked, setSpellChecked] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);
  const [shuffleSeed, setShuffleSeed] = useState<number>(() => Date.now());

  // Library & Manual Word Selection state (Learn-More inspired dual view)
  const [inspectBookId, setInspectBookId] = useState<VocabBookTag | null>(null);
  const [inspectEntries, setInspectEntries] = useState<VocabEntry[]>([]);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerSort, setPickerSort] = useState<WordSortMode>('default');
  const [collapsedLetters, setCollapsedLetters] = useState<Record<string, boolean>>({});
  const [draftSelected, setDraftSelected] = useState<string[]>([]);

  // Dictionary search state
  const [dictQuery, setDictQuery] = useState('');
  const [dictResults, setDictResults] = useState<VocabEntry[]>([]);
  const [selectedDictEntry, setSelectedDictEntry] = useState<VocabEntry | null>(null);
  const [searchingDict, setSearchingDict] = useState(false);
  const spellInputRef = useRef<HTMLInputElement | null>(null);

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
    setSpellInput('');
    setSpellChecked('idle');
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
        if (selectedSet.has(key)) selectedNew.push(entry);
        else fresh.push(entry);
      } else if (prog.nextReviewAt <= now) {
        due.push({ entry, prog });
      } else {
        upcoming.push({ entry, prog });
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
      fresh.sort((a, b) => hashWord(a.word) - hashWord(b.word));
      upcoming.sort((a, b) => hashWord(a.entry.word) - hashWord(b.entry.word));
    } else {
      due.sort((a, b) => a.prog.nextReviewAt - b.prog.nextReviewAt);
      upcoming.sort((a, b) => a.prog.nextReviewAt - b.prog.nextReviewAt);
    }

    // Interleave session retry words so forgotten words reappear soon
    const ordered: VocabEntry[] = [
      ...due.map((x) => x.entry),
      ...selectedNew,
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

  // Auto-speak when word changes if enabled
  useEffect(() => {
    if (subTab === 'study' && vocab.autoSpeak && currentEntry?.word) {
      speakWord(currentEntry.word);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentEntry?.word, subTab, vocab.autoSpeak]);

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

      setForcedWord(null);
      setRevealed(false);
      setSpellInput('');
      setSpellChecked('idle');
    },
    [currentEntry, onUpdateVocab, todayStr, vocab.progress]
  );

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

  const handleCheckSpell = useCallback(() => {
    if (!currentEntry || !spellInput.trim()) return;
    const ok = spellInput.trim().toLowerCase() === currentEntry.word.trim().toLowerCase();
    setSpellChecked(ok ? 'correct' : 'wrong');
    setRevealed(true);
    if (ok) speakWord(currentEntry.word);
  }, [currentEntry, spellInput, speakWord]);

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
  }, [inspectBookId, inspectEntries, pickerSearch, pickerSort, vocab.progress]);

  const draftSet = useMemo(
    () => new Set(draftSelected.map((w) => w.toLowerCase())),
    [draftSelected]
  );

  const toggleDraftWord = (word: string) => {
    const key = word.toLowerCase();
    if (draftSet.has(key)) {
      setDraftSelected((prev) => prev.filter((w) => w.toLowerCase() !== key));
    } else {
      if (draftSelected.length >= vocab.dailyGoal) {
        onToast(`已达到今日新词目标（${vocab.dailyGoal} 词），可在词库页调整每日新词量`);
        return;
      }
      setDraftSelected((prev) => [...prev, word]);
    }
  };

  const handleAutoSelectWords = (mode: 'sequential' | 'random') => {
    const unlearned = inspectEntries.filter((e) => !vocab.progress[e.word.toLowerCase()]);
    if (unlearned.length === 0) {
      onToast('当前词书已全部学完！');
      return;
    }
    let picked: VocabEntry[];
    if (mode === 'sequential') {
      picked = unlearned.slice(0, vocab.dailyGoal);
    } else {
      const copy = [...unlearned];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      picked = copy.slice(0, vocab.dailyGoal);
    }
    setDraftSelected(picked.map((e) => e.word));
    onToast(mode === 'sequential' ? `已顺选 ${picked.length} 个未学词` : `已随机挑选 ${picked.length} 个未学词`);
  };

  const handleConfirmSelectedWords = () => {
    if (!inspectBookId) return;
    onUpdateVocab((prev) => ({
      ...prev,
      activeBook: inspectBookId,
      selectedDate: todayStr,
      selectedWords: draftSelected,
    }));
    setInspectBookId(null);
    setSubTab('study');
    onToast(
      draftSelected.length > 0
        ? `已将 ${draftSelected.length} 个词加入今日记忆计划`
        : '已切换词书，开始背诵'
    );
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
                setSpellInput('');
                setSpellChecked('idle');
                if (next === 'spell') window.setTimeout(() => spellInputRef.current?.focus(), 60);
              }}
              title={studyMode === 'spell' ? '当前拼写模式，点击切回识记' : '切换拼写模式'}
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
          {loadingBook ? (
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
                  {studyMode === 'spell' && !revealed ? (
                    <div className="vocab-word-masked" style={{ fontSize: fontSize + 10 }}>
                      {currentEntry.word[0]}
                      {' _ '.repeat(Math.max(1, currentEntry.word.length - 1))}
                    </div>
                  ) : (
                    <div className="vocab-word-text" style={{ fontSize: fontSize + 11 }}>
                      {currentEntry.word}
                    </div>
                  )}

                  <div className="vocab-phonetic-row">
                    {currentEntry.phonetic && (
                      <span className="vocab-phonetic">/{currentEntry.phonetic}/</span>
                    )}
                    <button
                      type="button"
                      className={`vocab-speak-btn ${speakingWord === currentEntry.word ? 'active' : ''}`}
                      onClick={() => speakWord(currentEntry.word)}
                      title="朗读发音 (快捷键 R)"
                    >
                      <Volume2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="vocab-word-head-right">
                  <button
                    type="button"
                    className="vocab-card-stats"
                    onClick={() => {
                      setSubTab('library');
                      handleOpenBookDetail(vocab.activeBook);
                    }}
                    title="点击进入当前词书手动选词"
                  >
                    {studyQueue.dueCount > 0 ? `复习 ${studyQueue.dueCount} · ` : ''}
                    今日 {todayDone}/{vocab.dailyGoal}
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

              {/* Study Body: Flashcard or Spelling */}
              {studyMode === 'spell' ? (
                <div className="vocab-spell-zone">
                  <div className="vocab-trans-box pre-wrap" style={{ fontSize: Math.max(13, fontSize - 1) }}>
                    {currentEntry.translation}
                  </div>
                  <div className="vocab-spell-input-row">
                    <input
                      ref={spellInputRef}
                      type="text"
                      className={`vocab-spell-input ${spellChecked}`}
                      placeholder="根据中文释义拼写英文单词，按 Enter 核对..."
                      value={spellInput}
                      onChange={(e) => {
                        setSpellInput(e.target.value);
                        if (spellChecked !== 'idle') setSpellChecked('idle');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (spellChecked === 'correct') handleRate('known');
                          else handleCheckSpell();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn-primary-sm"
                      onClick={handleCheckSpell}
                      disabled={!spellInput.trim()}
                    >
                      <CheckCircle2 size={12} /> 核对
                    </button>
                  </div>
                  {spellChecked === 'correct' && (
                    <div className="vocab-spell-feedback good">
                      拼写完全正确！再按 Enter 或点「认识」推进艾宾浩斯阶段
                    </div>
                  )}
                  {spellChecked === 'wrong' && (
                    <div className="vocab-spell-feedback wrong">
                      正确拼写：<strong>{currentEntry.word}</strong>
                    </div>
                  )}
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

          {/* Search + Sort Bar */}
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
            <div className="vocab-sort-pills">
              {(
                [
                  { id: 'default', label: '默认' },
                  { id: 'az', label: 'A→Z' },
                  { id: 'za', label: 'Z→A' },
                  { id: 'unlearned', label: '未学' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`scope-pill-btn ${pickerSort === s.id ? 'active' : ''}`}
                  onClick={() => setPickerSort(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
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
                  return (
                    <div key={group.letter} className="vocab-az-group">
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

                      {!isCollapsed &&
                        group.items.map((entry) => {
                          const key = entry.word.toLowerCase();
                          const prog = vocab.progress[key];
                          const checked = draftSet.has(key);
                          return (
                            <div
                              key={entry.word}
                              className={`vocab-picker-row ${checked ? 'active' : ''}`}
                              onClick={() => toggleDraftWord(entry.word)}
                            >
                              <input
                                type="checkbox"
                                className="vocab-picker-check"
                                checked={checked}
                                onChange={() => toggleDraftWord(entry.word)}
                                onClick={(e) => e.stopPropagation()}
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
                                {prog ? (
                                  <span className="vocab-picker-stage">阶段{prog.stage + 1}</span>
                                ) : (
                                  <span className="vocab-picker-stage muted">未学</span>
                                )}
                                <button
                                  type="button"
                                  className="composer-link accent"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onUpdateVocab((prev) => ({
                                      ...prev,
                                      activeBook: inspectBookId,
                                    }));
                                    setForcedWord(entry);
                                    setRevealed(false);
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

          {/* Fixed Bottom Action Bar (Momo-style: 顺选 / 随机 / 加入记忆) */}
          <div className="vocab-picker-footer">
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => handleAutoSelectWords('sequential')}
            >
              顺选 {vocab.dailyGoal} 词
            </button>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => handleAutoSelectWords('random')}
            >
              <Shuffle size={11} /> 随机选词
            </button>
            <button
              type="button"
              className="btn-primary-sm vocab-picker-confirm"
              onClick={handleConfirmSelectedWords}
            >
              开始记忆 ({draftSelected.length}/{vocab.dailyGoal})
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
