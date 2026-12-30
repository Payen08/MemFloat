import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pin,
  Minimize2,
  X,
  Plus,
  SlidersHorizontal,
  FolderOpen,
  Settings,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Bot,
  FileUp,
  Sun,
  Moon,
  Captions,
  MoreHorizontal,
  ChevronDown,
  Volume2,
  Square,
  Minus,
  Trash2,
  Check,
  Star,
  Search,
  Repeat,
  BookA,
  CalendarCheck2,
  ExternalLink,
} from 'lucide-react';
import {
  AiEvaluationResult,
  AppSettings,
  AppState,
  DiffResult,
  MasteryLevel,
  MaterialDocument,
  MaterialUnit,
  ReciteMode,
  ReciteScope,
  SourceType,
  StudyRecord,
  StudyTask,
  VocabBookTag,
  VocabState,
} from './types';
import { createInitialAppState, DEFAULT_SETTINGS } from './data/demoData';
import { createDocumentFromText, generateId, mergeUpdatedDocument } from './services/contentParser';
import { scheduleNextReview } from './services/spacedRepetition';
import { VOCAB_BOOK_META } from './services/ebbinghaus';
import { ttsService } from './services/ttsService';
import { CollapsedBar } from './components/CollapsedBar';
import { LyricOverlay } from './components/LyricOverlay';
import { ReciteStage } from './components/ReciteStage';
import { AiTutorView } from './components/AiTutorView';
import { VocabStage } from './components/VocabStage';
import { DisplayPopover } from './components/DisplayPopover';
import { QuickImportModal } from './components/QuickImportModal';
import { ManagerCenter } from './components/ManagerCenter';
import { SettingsModal } from './components/SettingsModal';
import { StudyPlanModal } from './components/StudyPlanModal';
import { StudyPlanView } from './components/StudyPlanView';

const LOCAL_STORAGE_KEY = 'memfloat_app_state_v1';

const DEFAULT_VOCAB_STATE: VocabState = {
  activeBook: 'essential-advanced',
  dailyGoal: 20,
  shuffleOrder: false,
  autoSpeak: false,
  progress: {},
  dailyLogs: [],
};

const ALL_MODES: Array<{ id: ReciteMode; label: string; short: string; desc: string }> = [
  { id: 'original', label: '原文背诵', short: '原文', desc: '完整展示原文，自主阅读记忆' },
  { id: 'keyword', label: '关键词背诵', short: '关键词', desc: '遮挡关键词，点击逐步提示' },
  { id: 'typing', label: '打字复述', short: '打字', desc: '逐字对比，标记错漏多字' },
  { id: 'ai', label: 'AI 智能带背', short: 'AI带背', desc: '理解、提问、分级提示与评估' },
  { id: 'vocab', label: '英语单词', short: '单词', desc: 'ECDICT 词库与艾宾浩斯记忆曲线' },
  { id: 'sentence', label: '逐句背诵', short: '逐句', desc: '拆分为独立句子逐个攻克' },
  { id: 'paragraph', label: '整段背诵', short: '整段', desc: '按自然段与核心词记忆' },
  { id: 'outline', label: '提纲背诵', short: '提纲', desc: '仅看标题与逻辑框架回忆' },
  { id: 'blind', label: '全文默背', short: '默背', desc: '隐藏正文，按需核对原文' },
];

export default function App() {
  const [state, setState] = useState<AppState>(() => createInitialAppState());
  const [hydrated, setHydrated] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isLyricMode, setIsLyricMode] = useState(false);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showDisplayPopover, setShowDisplayPopover] = useState(false);
  const [showDocMenu, setShowDocMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [showJumpPopover, setShowJumpPopover] = useState(false);
  const [jumpSearch, setJumpSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState<'all' | 'due' | 'starred' | 'unlearned' | 'unfamiliar'>('all');
  const [collapsedChapters, setCollapsedChapters] = useState<Record<string, boolean>>({});
  const [showQuickImport, setShowQuickImport] = useState(false);
  const [showManager, setShowManager] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showStudyPlan, setShowStudyPlan] = useState(false);
  const [showStudyPlanView, setShowStudyPlanView] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [answerRevealSignal, setAnswerRevealSignal] = useState(0);

  const sessionStartRef = useRef<number>(Date.now());
  const saveTimerRef = useRef<number | null>(null);
  const ttsLoopTimerRef = useRef<number | null>(null);
  const ttsActiveRef = useRef<boolean>(false);
  const ttsAutoContinueRef = useRef<boolean>(false);
  const activeJumpItemRef = useRef<HTMLDivElement | null>(null);
  const latestStateRef = useRef<AppState>(state);
  latestStateRef.current = state;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const handleUpdateVocab = useCallback((updater: (prev: VocabState) => VocabState) => {
    setState((prev) => ({
      ...prev,
      vocab: updater(prev.vocab || DEFAULT_VOCAB_STATE),
    }));
  }, []);

  // Load persisted data from Electron or localStorage
  useEffect(() => {
    async function hydrate() {
      try {
        let loaded: Partial<AppState> | null = null;
        if (window.electronAPI) {
          const winState = await window.electronAPI.getWindowState();
          setIsCollapsed(Boolean(winState.collapsed));
          const raw = await window.electronAPI.loadData();
          if (raw) loaded = raw as Partial<AppState>;
        } else {
          const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
          if (raw) loaded = JSON.parse(raw) as Partial<AppState>;
        }

        if (loaded && Array.isArray(loaded.documents) && loaded.documents.length > 0) {
          const mergedSettings: AppSettings = {
            ...DEFAULT_SETTINGS,
            ...(loaded.settings || {}),
            ttsProvider:
              loaded.settings?.ttsProvider === 'api' ||
              loaded.settings?.ttsProvider === 'system' ||
              loaded.settings?.ttsProvider === 'neural'
                ? loaded.settings.ttsProvider
                : 'neural',
            shortcuts: {
              ...DEFAULT_SETTINGS.shortcuts,
              ...(loaded.settings?.shortcuts || {}),
            },
          };
          setState((prev) => ({
            ...prev,
            ...loaded,
            settings: mergedSettings,
            activeDocumentId: mergedSettings.restoreLastSession
              ? loaded?.activeDocumentId || loaded?.documents?.[0]?.id || prev.activeDocumentId
              : loaded?.documents?.[0]?.id || prev.activeDocumentId,
            activeUnitIndex: mergedSettings.restoreLastSession ? loaded?.activeUnitIndex || 0 : 0,
            activeSentenceIndex: mergedSettings.restoreLastSession
              ? loaded?.activeSentenceIndex || 0
              : 0,
          }));
          if (window.electronAPI) {
            window.electronAPI.registerShortcuts(mergedSettings.shortcuts);
          }
        }
      } catch (err) {
        console.error('Hydrate error:', err);
      } finally {
        setHydrated(true);
      }
    }
    hydrate();
  }, []);

  // Auto-persist state changes
  useEffect(() => {
    if (!hydrated) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      if (window.electronAPI) {
        window.electronAPI.saveData(state as unknown as Record<string, unknown>);
      } else {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
      }
    }, 300);
  }, [state, hydrated]);

  // Flush latest position immediately before window closes
  useEffect(() => {
    if (!hydrated) return;
    const flushSave = () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (window.electronAPI) {
        window.electronAPI.saveData(latestStateRef.current as unknown as Record<string, unknown>);
      } else {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(latestStateRef.current));
      }
    };
    window.addEventListener('beforeunload', flushSave);
    return () => window.removeEventListener('beforeunload', flushSave);
  }, [hydrated]);

  // Auto-scroll jump popover list to the current unit when opened
  useEffect(() => {
    if (!showJumpPopover || jumpSearch.trim()) return;
    const raf = window.requestAnimationFrame(() => {
      activeJumpItemRef.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [showJumpPopover, unitFilter, jumpSearch]);

  // Expand window nicely when Manager Center, Settings, or Embedded StudyPlan opens
  useEffect(() => {
    if (!hydrated || !window.electronAPI) return;
    window.electronAPI.setModalMode(showManager || showSettings || showStudyPlanView);
  }, [showManager, showSettings, showStudyPlanView, hydrated]);

  // Sync native macOS Vibrancy & native window shadow
  useEffect(() => {
    if (!hydrated || !window.electronAPI?.setVibrancy) return;
    if (isLyricMode) {
      window.electronAPI.setVibrancy('none');
      window.electronAPI.setHasShadow?.(false);
      return;
    }
    const isPureTransparent = state.settings.opacity <= 0.12;
    window.electronAPI.setHasShadow?.(!isPureTransparent);

    const useNativeGlass =
      (state.settings.bgPreset === 'transparent' || state.settings.uiStyle === 'swiftui') &&
      state.settings.opacity > 0.05 &&
      state.settings.opacity < 0.92;
    if (useNativeGlass) {
      window.electronAPI.setVibrancy(state.settings.theme === 'dark' ? 'hud' : 'under-window');
    } else {
      window.electronAPI.setVibrancy('none');
    }
  }, [
    hydrated,
    isLyricMode,
    state.settings.bgPreset,
    state.settings.uiStyle,
    state.settings.opacity,
    state.settings.theme,
  ]);

  const activeDoc = useMemo<MaterialDocument>(() => {
    return (
      state.documents.find((d) => d.id === state.activeDocumentId) ||
      state.documents[0]
    );
  }, [state.documents, state.activeDocumentId]);

  const safeUnitIndex = Math.min(state.activeUnitIndex, Math.max(0, activeDoc.units.length - 1));
  const activeUnit: MaterialUnit = activeDoc.units[safeUnitIndex] || activeDoc.units[0];
  const sentences = activeUnit.sentences.length > 0 ? activeUnit.sentences : [activeUnit.text];
  const safeSentenceIndex = Math.min(state.activeSentenceIndex, Math.max(0, sentences.length - 1));

  const isUnitDue = useCallback((u: MaterialUnit, nowTs: number) => {
    if (u.nextReviewAt && u.nextReviewAt <= nowTs) return true;
    if (u.errorCount >= 2 && u.mastery !== 'mastered') return true;
    return false;
  }, []);

  // Indices of units matching the active filter queue (全部 / 待复习 / 重点 / 不会背 / 不熟悉)
  const filteredUnitIndices = useMemo(() => {
    const nowTs = Date.now();
    const indices: number[] = [];
    activeDoc.units.forEach((u, idx) => {
      if (unitFilter === 'all') indices.push(idx);
      else if (unitFilter === 'due' && isUnitDue(u, nowTs)) indices.push(idx);
      else if (unitFilter === 'starred' && u.starred) indices.push(idx);
      else if (unitFilter === 'unlearned' && u.mastery === 'unlearned') indices.push(idx);
      else if (unitFilter === 'unfamiliar' && u.mastery === 'unfamiliar') indices.push(idx);
    });
    return indices.length > 0 ? indices : activeDoc.units.map((_, idx) => idx);
  }, [activeDoc.units, unitFilter, isUnitDue]);

  const dueCount = useMemo(() => {
    const nowTs = Date.now();
    return activeDoc.units.filter((u) => isUnitDue(u, nowTs)).length;
  }, [activeDoc.units, isUnitDue]);

  const starredCount = useMemo(
    () => activeDoc.units.filter((u) => u.starred).length,
    [activeDoc.units]
  );

  // Reset filter when switching documents
  useEffect(() => {
    setUnitFilter('all');
    setJumpSearch('');
    setCollapsedChapters({});
  }, [activeDoc.id]);

  // Navigation (prev / next) — respects active filter queue!
  const handleNext = useCallback(() => {
    setState((prev) => {
      const doc = prev.documents.find((d) => d.id === prev.activeDocumentId) || prev.documents[0];
      const uIdx = Math.min(prev.activeUnitIndex, doc.units.length - 1);
      const unit = doc.units[uIdx];
      const sLen = Math.max(1, unit.sentences.length);

      const getNextUnitIdx = () => {
        const pos = filteredUnitIndices.indexOf(uIdx);
        if (pos !== -1) {
          return filteredUnitIndices[(pos + 1) % filteredUnitIndices.length];
        }
        return filteredUnitIndices[0] ?? (uIdx + 1) % doc.units.length;
      };

      if (
        prev.activeMode === 'sentence' ||
        prev.activeScope === 'sentence' ||
        (isLyricMode && prev.settings.lyricUnitMode === 'sentence')
      ) {
        if (prev.activeSentenceIndex + 1 < sLen) {
          return { ...prev, activeSentenceIndex: prev.activeSentenceIndex + 1 };
        }
        return { ...prev, activeUnitIndex: getNextUnitIdx(), activeSentenceIndex: 0 };
      }

      return { ...prev, activeUnitIndex: getNextUnitIdx(), activeSentenceIndex: 0 };
    });
  }, [isLyricMode, filteredUnitIndices]);

  const handlePrev = useCallback(() => {
    setState((prev) => {
      const doc = prev.documents.find((d) => d.id === prev.activeDocumentId) || prev.documents[0];
      const uIdx = Math.min(prev.activeUnitIndex, doc.units.length - 1);

      const getPrevUnitIdx = () => {
        const pos = filteredUnitIndices.indexOf(uIdx);
        if (pos !== -1) {
          return filteredUnitIndices[
            (pos - 1 + filteredUnitIndices.length) % filteredUnitIndices.length
          ];
        }
        return filteredUnitIndices[0] ?? (uIdx - 1 + doc.units.length) % doc.units.length;
      };

      if (
        prev.activeMode === 'sentence' ||
        prev.activeScope === 'sentence' ||
        (isLyricMode && prev.settings.lyricUnitMode === 'sentence')
      ) {
        if (prev.activeSentenceIndex > 0) {
          return { ...prev, activeSentenceIndex: prev.activeSentenceIndex - 1 };
        }
        const prevUnit = getPrevUnitIdx();
        const prevLen = Math.max(1, doc.units[prevUnit].sentences.length);
        return { ...prev, activeUnitIndex: prevUnit, activeSentenceIndex: prevLen - 1 };
      }

      return { ...prev, activeUnitIndex: getPrevUnitIdx(), activeSentenceIndex: 0 };
    });
  }, [isLyricMode, filteredUnitIndices]);

  // Auto-carousel timer
  useEffect(() => {
    if (!isAutoPlaying) return;
    const intervalMs = Math.max(3, state.settings.autoPlayInterval) * 1000;
    const id = window.setInterval(handleNext, intervalMs);
    return () => window.clearInterval(id);
  }, [isAutoPlaying, state.settings.autoPlayInterval, handleNext]);

  // Stop TTS on unmount
  useEffect(() => {
    return () => {
      ttsActiveRef.current = false;
      if (ttsLoopTimerRef.current) window.clearTimeout(ttsLoopTimerRef.current);
      ttsService.stop();
    };
  }, []);

  const currentSpeakText = useMemo(() => {
    if (
      state.activeMode === 'sentence' ||
      state.activeScope === 'sentence' ||
      (isLyricMode && state.settings.lyricUnitMode === 'sentence')
    ) {
      return sentences[safeSentenceIndex] || activeUnit.text;
    }
    if (state.activeScope === 'document') {
      return activeDoc.units.map((u) => u.text).join('。');
    }
    if (state.activeScope === 'custom' && state.customUnitRange) {
      const [s, e] = state.customUnitRange;
      return activeDoc.units
        .slice(s, e + 1)
        .map((u) => u.text)
        .join('。');
    }
    return activeUnit.text;
  }, [
    state.activeMode,
    state.activeScope,
    state.customUnitRange,
    state.settings.lyricUnitMode,
    isLyricMode,
    sentences,
    safeSentenceIndex,
    activeUnit.text,
    activeDoc.units,
  ]);

  const stopSpeaking = useCallback(() => {
    ttsActiveRef.current = false;
    ttsAutoContinueRef.current = false;
    if (ttsLoopTimerRef.current) {
      window.clearTimeout(ttsLoopTimerRef.current);
      ttsLoopTimerRef.current = null;
    }
    ttsService.stop();
    setIsSpeaking(false);
  }, []);

  const startSpeakingOnce = useCallback(
    (textToSpeak: string, headingToSpeak?: string) => {
      ttsActiveRef.current = true;
      const pauseSeconds = Math.max(0, state.settings.ttsRecallPauseSeconds || 0);
      const cleanHeading = (headingToSpeak || '')
        .replace(/[`*_#]/g, '')
        .replace(/[★☆]+/g, '')
        .trim();
      const shouldRecallPause =
        pauseSeconds > 0 &&
        Boolean(cleanHeading) &&
        cleanHeading !== textToSpeak.trim() &&
        state.activeMode !== 'sentence' &&
        state.activeScope !== 'sentence';

      const speakBody = () => {
        if (!ttsActiveRef.current) return;
        ttsService.speak(textToSpeak, state.settings, {
          onStart: () => setIsSpeaking(true),
          onEnd: () => {
            if (!ttsActiveRef.current) {
              setIsSpeaking(false);
              return;
            }
            if (state.settings.ttsLoop) {
              ttsLoopTimerRef.current = window.setTimeout(() => {
                if (ttsActiveRef.current) {
                  startSpeakingOnce(textToSpeak, headingToSpeak);
                }
              }, 600);
            } else if (state.settings.ttsAutoNext) {
              ttsAutoContinueRef.current = true;
              handleNext();
            } else {
              ttsActiveRef.current = false;
              setIsSpeaking(false);
            }
          },
          onError: (msg) => {
            ttsActiveRef.current = false;
            ttsAutoContinueRef.current = false;
            setIsSpeaking(false);
            showToast(msg);
          },
        });
      };

      if (shouldRecallPause) {
        ttsService.speak(cleanHeading, state.settings, {
          onStart: () => setIsSpeaking(true),
          onEnd: () => {
            if (!ttsActiveRef.current) {
              setIsSpeaking(false);
              return;
            }
            setIsSpeaking(true);
            showToast(`回忆思考 ${pauseSeconds} 秒后播报正文...`);
            ttsLoopTimerRef.current = window.setTimeout(() => {
              if (ttsActiveRef.current) {
                speakBody();
              }
            }, pauseSeconds * 1000);
          },
          onError: (msg) => {
            ttsActiveRef.current = false;
            ttsAutoContinueRef.current = false;
            setIsSpeaking(false);
            showToast(msg);
          },
        });
      } else {
        speakBody();
      }
    },
    [state.settings, state.activeMode, state.activeScope, handleNext, showToast]
  );

  const handleToggleSpeak = useCallback(() => {
    if (isSpeaking || ttsActiveRef.current) {
      stopSpeaking();
      return;
    }
    startSpeakingOnce(currentSpeakText, activeUnit.heading);
  }, [isSpeaking, stopSpeaking, startSpeakingOnce, currentSpeakText, activeUnit.heading]);

  // Stop loop cleanly when switching paragraph/sentence (or auto-continue when ttsAutoNext triggered)
  useEffect(() => {
    if (ttsAutoContinueRef.current) {
      ttsAutoContinueRef.current = false;
      if (ttsLoopTimerRef.current) {
        window.clearTimeout(ttsLoopTimerRef.current);
      }
      ttsLoopTimerRef.current = window.setTimeout(() => {
        startSpeakingOnce(currentSpeakText, activeUnit.heading);
      }, 450);
      return;
    }
    if (ttsActiveRef.current) {
      stopSpeaking();
    }
  }, [activeDoc.id, safeUnitIndex, safeSentenceIndex, stopSpeaking, startSpeakingOnce, currentSpeakText, activeUnit.heading]);

  // Watch linked source files for automatic live sync
  useEffect(() => {
    if (!hydrated || !window.electronAPI?.watchFiles) return;
    const paths = state.documents
      .map((d) => d.sourceFilePath)
      .filter((p): p is string => Boolean(p));
    window.electronAPI.watchFiles(paths);
  }, [hydrated, state.documents]);

  useEffect(() => {
    if (!window.electronAPI?.onFileChanged) return;
    return window.electronAPI.onFileChanged((payload) => {
      let syncedTitle: string | null = null;
      setState((prev) => {
        let changed = false;
        const nextDocs = prev.documents.map((d) => {
          if (d.sourceFilePath === payload.filePath && d.rawContent !== payload.content) {
            changed = true;
            syncedTitle = d.title;
            return mergeUpdatedDocument(d, payload.content);
          }
          return d;
        });
        return changed ? { ...prev, documents: nextDocs } : prev;
      });
      if (syncedTitle) {
        showToast(`《${syncedTitle}》已自动同步最新修改`);
      }
    });
  }, [showToast]);

  // Listen to Electron global shortcuts & tray pin changes
  useEffect(() => {
    if (!window.electronAPI) return;
    const unsubShortcut = window.electronAPI.onShortcut((action) => {
      if (action === 'nextItem') handleNext();
      else if (action === 'prevItem') handlePrev();
      else if (action === 'toggleAnswer') setAnswerRevealSignal((n) => n + 1);
    });
    const unsubPin = window.electronAPI.onAlwaysOnTopChanged((flag) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, alwaysOnTop: flag },
      }));
    });
    return () => {
      unsubShortcut();
      unsubPin();
    };
  }, [handleNext, handlePrev]);

  // Helper: record study activity
  const appendStudyRecord = useCallback(
    (extra: { userInput?: string; accuracy?: number; aiFeedback?: string }) => {
      const now = Date.now();
      const elapsedSec = Math.min(600, Math.max(5, Math.round((now - sessionStartRef.current) / 1000)));
      sessionStartRef.current = now;

      const rec: StudyRecord = {
        id: generateId('rec'),
        date: new Date(now).toISOString().slice(0, 10),
        durationSeconds: elapsedSec,
        reciteCount: 1,
        documentId: activeDoc.id,
        documentTitle: activeDoc.title,
        unitId: activeUnit.id,
        unitHeading: activeUnit.heading,
        mode: state.activeMode,
        ...extra,
        timestamp: now,
      };
      setState((prev) => ({ ...prev, records: [rec, ...prev.records].slice(0, 300) }));
    },
    [activeDoc.id, activeDoc.title, activeUnit.id, activeUnit.heading, state.activeMode]
  );

  // Update active unit
  const handleUpdateActiveUnit = useCallback(
    (updated: MaterialUnit) => {
      setState((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                units: d.units.map((u) => (u.id === updated.id ? updated : u)),
                updatedAt: Date.now(),
              }
            : d
        ),
      }));
    },
    [activeDoc.id]
  );

  // Toggle star (重点挑选) on any unit of active doc
  const handleToggleUnitStar = useCallback(
    (unitId: string) => {
      setState((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                units: d.units.map((u) =>
                  u.id === unitId ? { ...u, starred: !u.starred } : u
                ),
                updatedAt: Date.now(),
              }
            : d
        ),
      }));
    },
    [activeDoc.id]
  );

  // Batch star/unstar a chapter's units
  const handleBatchStarUnits = useCallback(
    (unitIds: string[], starred: boolean) => {
      const idSet = new Set(unitIds);
      setState((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                units: d.units.map((u) => (idSet.has(u.id) ? { ...u, starred } : u)),
                updatedAt: Date.now(),
              }
            : d
        ),
      }));
      showToast(starred ? `已将本组 ${unitIds.length} 段加入 ★ 重点` : `已取消本组重点标记`);
    },
    [activeDoc.id, showToast]
  );

  // Set mastery level & schedule adaptive review (per-sentence when in sentence mode/scope)
  const isSentenceLevel = state.activeMode === 'sentence' || state.activeScope === 'sentence';
  const currentDisplayedMastery: MasteryLevel | undefined = isSentenceLevel
    ? activeUnit.sentenceMastery?.[safeSentenceIndex]
    : activeUnit.mastery;

  const handleSetMastery = useCallback(
    (mastery: MasteryLevel) => {
      if (isSentenceLevel) {
        const nextMap: Record<number, MasteryLevel> = {
          ...(activeUnit.sentenceMastery || {}),
          [safeSentenceIndex]: mastery,
        };
        const allMastered =
          sentences.length > 0 && sentences.every((_, idx) => nextMap[idx] === 'mastered');
        const unitMastery: MasteryLevel = allMastered
          ? 'mastered'
          : Object.values(nextMap).includes('unlearned')
          ? 'unlearned'
          : 'unfamiliar';
        const scheduled = scheduleNextReview(
          { ...activeUnit, sentenceMastery: nextMap },
          unitMastery,
          mastery === 'unlearned'
        );
        handleUpdateActiveUnit(scheduled);
      } else {
        const scheduled = scheduleNextReview(activeUnit, mastery, mastery === 'unlearned');
        handleUpdateActiveUnit(scheduled);
      }
      appendStudyRecord({});
      const labels: Record<MasteryLevel, string> = {
        unlearned: '已标记「不会背」，将高频强化复习',
        unfamiliar: '已标记「不熟悉」，已加入复习队列',
        mastered: '已标记「已掌握」',
      };
      showToast(labels[mastery]);
    },
    [
      isSentenceLevel,
      safeSentenceIndex,
      sentences,
      activeUnit,
      handleUpdateActiveUnit,
      appendStudyRecord,
      showToast,
    ]
  );

  // Quick Import text
  const handleImportText = useCallback(
    (
      title: string,
      content: string,
      category: string,
      sourceType: SourceType,
      sourceFilePath?: string
    ) => {
      const newDoc = createDocumentFromText(title, content, category, sourceType, sourceFilePath);
      setState((prev) => ({
        ...prev,
        documents: [newDoc, ...prev.documents],
        activeDocumentId: newDoc.id,
        activeUnitIndex: 0,
        activeSentenceIndex: 0,
      }));
      showToast(
        sourceFilePath
          ? `已导入并关联原文件《${newDoc.title}》（共 ${newDoc.units.length} 段）`
          : `已导入《${newDoc.title}》（共 ${newDoc.units.length} 段）`
      );
    },
    [showToast]
  );

  // Manual 1-click sync from linked source file
  const handleSyncDocument = useCallback(
    async (docId: string) => {
      const target = state.documents.find((d) => d.id === docId);
      if (!target?.sourceFilePath || !window.electronAPI?.parseFilePath) {
        showToast('该资料未关联本地文件路径');
        return;
      }
      try {
        const parsed = await window.electronAPI.parseFilePath(target.sourceFilePath);
        setState((prev) => ({
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === docId ? mergeUpdatedDocument(d, parsed.content) : d
          ),
        }));
        showToast(`《${target.title}》已同步最新内容`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '同步失败，请检查原文件是否存在');
      }
    },
    [state.documents, showToast]
  );

  // In-window keyboard shortcuts (non-intrusive, skips when typing in inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showManager || showSettings || showQuickImport) return;
      const target = e.target as HTMLElement | null;
      const isEditing = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
      );

      if (e.metaKey || e.ctrlKey) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              fontSize: Math.min(28, prev.settings.fontSize + 1),
            },
          }));
        } else if (e.key === '-') {
          e.preventDefault();
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              fontSize: Math.max(12, prev.settings.fontSize - 1),
            },
          }));
        } else if (!isEditing && e.key === 'ArrowLeft') {
          e.preventDefault();
          handlePrev();
        } else if (!isEditing && e.key === 'ArrowRight') {
          e.preventDefault();
          handleNext();
        } else if (!isEditing && e.key.toLowerCase() === 'l') {
          e.preventDefault();
          handleToggleSpeak();
        }
        return;
      }

      if (isEditing || e.altKey || showJumpPopover) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setAnswerRevealSignal((s) => s + 1);
      } else if (e.key === '1') {
        e.preventDefault();
        handleSetMastery('unlearned');
      } else if (e.key === '2') {
        e.preventDefault();
        handleSetMastery('unfamiliar');
      } else if (e.key === '3') {
        e.preventDefault();
        handleSetMastery('mastered');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showManager,
    showSettings,
    showQuickImport,
    showJumpPopover,
    handlePrev,
    handleNext,
    handleToggleSpeak,
    handleSetMastery,
  ]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (showManager || showSettings || showQuickImport) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const text = e.clipboardData?.getData('text/plain')?.trim();
      if (text && text.length >= 4) {
        const autoTitle = text.split('\n')[0].replace(/^#+\s*/, '').slice(0, 18);
        handleImportText(autoTitle, text, '默认分类', 'text');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [showManager, showSettings, showQuickImport, handleImportText]);

  // Import files via Electron native dialog
  const handleImportFiles = useCallback(async () => {
    if (window.electronAPI) {
      try {
        const files = await window.electronAPI.importFileDialog();
        if (!files || files.length === 0) return;
        const created = files.map((f) =>
          createDocumentFromText(f.title, f.content, '默认分类', f.sourceType, f.filePath)
        );
        setState((prev) => ({
          ...prev,
          documents: [...created, ...prev.documents],
          activeDocumentId: created[0].id,
          activeUnitIndex: 0,
          activeSentenceIndex: 0,
        }));
        showToast(`成功导入 ${created.length} 份资料`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '导入文件失败');
      }
      return;
    }

    // Browser preview fallback for TXT/MD
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.md,.markdown';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      const title = file.name.replace(/\.[^.]+$/, '');
      handleImportText(title, text, '默认分类', file.name.endsWith('.md') ? 'md' : 'txt');
    };
    input.click();
  }, [handleImportText, showToast]);

  // Drag & drop file onto floating window
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) {
      const plain = e.dataTransfer.getData('text/plain');
      if (plain.trim()) {
        handleImportText(plain.trim().slice(0, 18), plain, '默认分类', 'text');
      }
      return;
    }

    for (const file of files) {
      const electronFile = file as File & { path?: string };
      if (window.electronAPI && electronFile.path) {
        try {
          const parsed = await window.electronAPI.parseFilePath(electronFile.path);
          handleImportText(parsed.title, parsed.content, '默认分类', parsed.sourceType, parsed.filePath);
        } catch (err) {
          showToast(err instanceof Error ? err.message : '文件解析失败');
        }
      } else {
        const text = await file.text();
        handleImportText(file.name.replace(/\.[^.]+$/, ''), text, '默认分类', 'txt');
      }
    }
  };

  // Display settings update
  const handleDisplayChange = (partial: Partial<AppSettings>) => {
    if (typeof partial.opacity === 'number' && window.electronAPI) {
      window.electronAPI.setOpacity(partial.opacity);
    }
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...partial },
    }));
  };

  // Full Settings save (persist immediately to avoid losing settings on quick quit)
  const handleSaveSettings = (next: AppSettings) => {
    if (window.electronAPI) {
      window.electronAPI.setAutoLaunch(next.autoLaunch);
      window.electronAPI.registerShortcuts(next.shortcuts);
      window.electronAPI.setOpacity(next.opacity);
    }
    setState((prev) => {
      const nextState: AppState = { ...prev, settings: next };
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (window.electronAPI) {
        window.electronAPI.saveData(nextState as unknown as Record<string, unknown>);
      } else {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextState));
      }
      return nextState;
    });
    showToast('系统设置已保存');
  };

  // Window controls
  const handleTogglePin = async () => {
    const next = !state.settings.alwaysOnTop;
    if (window.electronAPI) {
      await window.electronAPI.setAlwaysOnTop(next);
    }
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, alwaysOnTop: next },
    }));
  };

  const handleToggleCollapse = async () => {
    const next = !isCollapsed;
    if (isLyricMode && next) {
      await window.electronAPI?.setLyricMode(false);
      setIsLyricMode(false);
    }
    if (window.electronAPI) {
      await window.electronAPI.setCollapsed(next);
    }
    setIsCollapsed(next);
  };

  const handleToggleLyricMode = async () => {
    const next = !isLyricMode;
    if (isCollapsed && next) {
      await window.electronAPI?.setCollapsed(false);
      setIsCollapsed(false);
    }
    if (window.electronAPI) {
      await window.electronAPI.setLyricMode(next);
    }
    setIsLyricMode(next);
  };

  const handleQuickToggleTheme = () => {
    setState((prev) => {
      const nextTheme = prev.settings.theme === 'dark' ? 'light' : 'dark';
      const nextPreset =
        prev.settings.bgPreset === 'transparent'
          ? 'transparent'
          : nextTheme === 'dark'
          ? 'dark'
          : 'light';
      return {
        ...prev,
        settings: { ...prev.settings, theme: nextTheme, bgPreset: nextPreset },
      };
    });
  };

  // Backup export / import
  const handleExportBackup = async () => {
    const payload = JSON.stringify(state, null, 2);
    if (window.electronAPI) {
      const res = await window.electronAPI.exportBackup(payload);
      if (res.ok) showToast('备份导出成功');
      return;
    }
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `memfloat-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('备份已下载');
  };

  const handleImportBackup = async () => {
    try {
      let raw: string | null = null;
      if (window.electronAPI) {
        raw = await window.electronAPI.importBackup();
      }
      if (!raw) return;
      const parsed = JSON.parse(raw) as AppState;
      if (!Array.isArray(parsed.documents) || parsed.documents.length === 0) {
        showToast('备份文件格式无效');
        return;
      }
      setState(parsed);
      showToast('备份恢复成功');
    } catch {
      showToast('备份恢复失败，请检查文件格式');
    }
  };

  const handleSwitchDocument = useCallback((targetDocId: string) => {
    setState((prev) => {
      if (targetDocId === prev.activeDocumentId) return prev;
      const updatedDocs = prev.documents.map((d) =>
        d.id === prev.activeDocumentId
          ? {
              ...d,
              lastUnitIndex: prev.activeUnitIndex,
              lastSentenceIndex: prev.activeSentenceIndex,
            }
          : d
      );
      const target = updatedDocs.find((d) => d.id === targetDocId);
      const restoredUnit = target
        ? Math.min(target.lastUnitIndex || 0, Math.max(0, target.units.length - 1))
        : 0;
      const restoredSentence = target
        ? Math.min(
            target.lastSentenceIndex || 0,
            Math.max(0, (target.units[restoredUnit]?.sentences.length || 1) - 1)
          )
        : 0;
      return {
        ...prev,
        documents: updatedDocs,
        activeDocumentId: targetDocId,
        activeUnitIndex: restoredUnit,
        activeSentenceIndex: restoredSentence,
      };
    });
  }, []);

  const handleDeleteDocument = useCallback(
    (docId: string) => {
      setState((prev) => {
        const remaining = prev.documents.filter((d) => d.id !== docId);
        if (remaining.length === 0) return prev;
        return {
          ...prev,
          documents: remaining,
          activeDocumentId:
            prev.activeDocumentId === docId ? remaining[0].id : prev.activeDocumentId,
          activeUnitIndex: 0,
          activeSentenceIndex: 0,
        };
      });
      showToast('已删除该资料');
    },
    [showToast]
  );

  const currentUiStyle = state.settings.uiStyle || 'heroui';
  const effectiveAlpha =
    state.settings.bgPreset === 'transparent'
      ? Math.min(0.45, state.settings.opacity)
      : state.settings.opacity;
  const isUltraTransparent = effectiveAlpha <= 0.12;
  const themeClass = `app-root style-${currentUiStyle} theme-${state.settings.theme} bg-${state.settings.bgPreset} ${
    isUltraTransparent ? 'ultra-transparent' : ''
  }`;
  const rootStyle = {
    '--bg-alpha': effectiveAlpha,
    '--surface-alpha': Math.min(0.82, Math.max(0, effectiveAlpha * 0.78)),
  } as React.CSSProperties;

  // Desktop Lyric Mode (只显示一句话或一段话在屏幕上，无底框无描边)
  if (isLyricMode) {
    const lyricText =
      state.settings.lyricUnitMode === 'sentence'
        ? sentences[safeSentenceIndex]
        : activeUnit.text;
    const progressLabel =
      state.settings.lyricUnitMode === 'sentence'
        ? `${safeUnitIndex + 1}/${activeDoc.units.length} · 句${safeSentenceIndex + 1}/${sentences.length}`
        : `${safeUnitIndex + 1}/${activeDoc.units.length}`;

    return (
      <LyricOverlay
        text={lyricText}
        heading={activeUnit.heading}
        progressLabel={progressLabel}
        fontSize={state.settings.lyricFontSize || 15}
        theme={state.settings.theme}
        lyricUnitMode={state.settings.lyricUnitMode}
        isAutoPlaying={isAutoPlaying}
        isSpeaking={isSpeaking}
        onPrev={handlePrev}
        onNext={handleNext}
        onToggleAutoPlay={() => setIsAutoPlaying((v) => !v)}
        onToggleSpeak={handleToggleSpeak}
        onToggleTheme={handleQuickToggleTheme}
        onToggleUnitMode={() =>
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              lyricUnitMode:
                prev.settings.lyricUnitMode === 'sentence' ? 'paragraph' : 'sentence',
            },
          }))
        }
        onChangeFontSize={(delta) =>
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              lyricFontSize: Math.min(32, Math.max(12, (prev.settings.lyricFontSize || 15) + delta)),
            },
          }))
        }
        onExit={handleToggleLyricMode}
      />
    );
  }

  // Collapsed ultra-compact pill view
  if (isCollapsed) {
    const currentSnippet =
      state.activeMode === 'sentence' || state.activeScope === 'sentence'
        ? sentences[safeSentenceIndex]
        : activeUnit.text;
    return (
      <div className="window-stage is-collapsed">
        <div className={themeClass} style={rootStyle}>
          <CollapsedBar
            snippet={currentSnippet}
            progressLabel={`${safeUnitIndex + 1}/${activeDoc.units.length}`}
            alwaysOnTop={state.settings.alwaysOnTop}
            isAutoPlaying={isAutoPlaying}
            onPrev={handlePrev}
            onNext={handleNext}
            onExpand={handleToggleCollapse}
            onTogglePin={handleTogglePin}
            onToggleAutoPlay={() => setIsAutoPlaying((v) => !v)}
          />
        </div>
      </div>
    );
  }

  const currentModeMeta = ALL_MODES.find((m) => m.id === state.activeMode) || ALL_MODES[0];
  const scopeLabelMap: Record<ReciteScope, string> = {
    sentence: '整句',
    paragraph: '整段',
    document: '整篇',
    custom: '自定义',
  };

  const effectiveScope: ReciteScope =
    state.activeMode === 'sentence' ? 'sentence' : state.activeScope;

  const handleChangeScope = useCallback(
    (nextScope: ReciteScope) => {
      setState((prev) => ({
        ...prev,
        activeScope: nextScope,
        activeSentenceIndex: 0,
        activeMode:
          nextScope !== 'sentence' && prev.activeMode === 'sentence'
            ? 'original'
            : prev.activeMode,
      }));
    },
    []
  );

  return (
    <div className="window-stage">
      <div
        className={themeClass}
        style={rootStyle}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={handleDrop}
      >
      {/* Single Clean Draggable Topbar — No Secondary Tab Row */}
      <header
        className="floating-topbar drag-region"
        onDoubleClick={handleToggleCollapse}
        title="双击可快速收起为悬浮条"
      >
        <div className="topbar-left no-drag">
          {state.activeMode === 'vocab' ? (
            <button
              type="button"
              className={`doc-switcher-btn ${showDocMenu ? 'active' : ''}`}
              onClick={() => {
                setShowDocMenu((v) => !v);
                setShowModeMenu(false);
                setShowMoreMenu(false);
                setShowJumpPopover(false);
              }}
              title="切换英语词书"
            >
              <span className="doc-switcher-text">
                {VOCAB_BOOK_META.find(
                  (b) => b.id === (state.vocab?.activeBook || 'essential-advanced')
                )?.label || '必学进阶词'}
              </span>
              <ChevronDown size={13} className="doc-switcher-caret" />
            </button>
          ) : (
            <button
              type="button"
              className={`doc-switcher-btn ${showDocMenu ? 'active' : ''}`}
              onClick={() => {
                setShowDocMenu((v) => !v);
                setShowModeMenu(false);
                setShowMoreMenu(false);
                setShowJumpPopover(false);
              }}
              title={activeDoc.title}
            >
              <span className="doc-switcher-text">{activeDoc.title}</span>
              <ChevronDown size={13} className="doc-switcher-caret" />
            </button>
          )}

          <button
            className={`mode-trigger-pill ${showModeMenu ? 'active' : ''}`}
            onClick={() => {
              setShowModeMenu((v) => !v);
              setShowDocMenu(false);
              setShowMoreMenu(false);
              setShowJumpPopover(false);
            }}
            title="切换背诵模式"
          >
            {state.activeMode === 'ai' && <Bot size={13} />}
            {state.activeMode === 'vocab' && <BookA size={13} />}
            <span>{currentModeMeta.short}</span>
            <ChevronDown size={12} />
          </button>
        </div>

        <div className="topbar-actions no-drag">
          <button
            className={`icon-btn ${showStudyPlanView ? 'active' : ''}`}
            onClick={() => {
              setShowStudyPlanView(true);
              setShowMoreMenu(false);
              setShowModeMenu(false);
              setShowDocMenu(false);
            }}
            title="打开冲刺计划 Pro"
          >
            <CalendarCheck2 size={14} />
          </button>
          {state.activeMode !== 'vocab' && (
            <>
              <button
                className={`icon-btn ${isSpeaking ? 'active speaking-pulse' : ''}`}
                onClick={handleToggleSpeak}
                title={isSpeaking ? '停止朗读' : '朗读当前内容'}
              >
                {isSpeaking ? <Square size={12} /> : <Volume2 size={15} />}
              </button>
              <button
                className="icon-btn"
                onClick={handleToggleLyricMode}
                title="桌面歌词模式（屏幕只显示一句/一段）"
              >
                <Captions size={15} />
              </button>
            </>
          )}
          <button
            className={`icon-btn ${state.settings.alwaysOnTop ? 'active' : ''}`}
            onClick={handleTogglePin}
            title={state.settings.alwaysOnTop ? '已置顶（点击取消）' : '窗口置顶'}
          >
            <Pin size={14} />
          </button>
          <button
            className={`icon-btn ${showMoreMenu ? 'active' : ''}`}
            onClick={() => {
              setShowMoreMenu((v) => !v);
              setShowModeMenu(false);
              setShowJumpPopover(false);
            }}
            title="更多功能与设置"
          >
            <MoreHorizontal size={16} />
          </button>
          <button
            className="icon-btn"
            onClick={() => window.electronAPI?.minimizeWindow()}
            title="最小化窗口"
          >
            <Minus size={15} />
          </button>
          <button
            className="icon-btn"
            onClick={() => window.electronAPI?.hideWindow()}
            title="隐藏窗口"
          >
            <X size={14} />
          </button>
        </div>
      </header>

      {/* Ultra-Thin Reading / Vocab Progress Bar */}
      {(() => {
        if (state.activeMode === 'vocab') {
          const vocabState = state.vocab || DEFAULT_VOCAB_STATE;
          const d = new Date();
          const todayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
            d.getDate()
          ).padStart(2, '0')}`;
          const log = vocabState.dailyLogs.find((l) => l.date === todayKey);
          const done = (log?.learned || 0) + (log?.reviewed || 0);
          const pct = Math.min(100, Math.round((done / Math.max(1, vocabState.dailyGoal)) * 100));
          return (
            <div
              className="top-progress-track"
              title={`今日单词进度：${done} / ${vocabState.dailyGoal} 词（${pct}%）`}
            >
              <div className="top-progress-fill" style={{ width: `${pct}%` }} />
            </div>
          );
        }
        const pct = Math.round(((safeUnitIndex + 1) / Math.max(1, activeDoc.units.length)) * 100);
        return (
          <div
            className="top-progress-track"
            title={`当前进度：第 ${safeUnitIndex + 1} / ${activeDoc.units.length} 段（${pct}%）`}
          >
            <div className="top-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        );
      })()}

      {/* Main Recitation Workspace */}
      <main className="floating-main no-drag">
        {state.activeMode === 'vocab' ? (
          <VocabStage
            vocab={state.vocab || DEFAULT_VOCAB_STATE}
            settings={state.settings}
            fontSize={state.settings.fontSize}
            onUpdateVocab={handleUpdateVocab}
            onToast={showToast}
          />
        ) : state.activeMode === 'ai' ? (
          <AiTutorView
            unit={activeUnit}
            settings={state.settings}
            fontSize={state.settings.fontSize}
            onUpdateUnit={handleUpdateActiveUnit}
            onSetMastery={handleSetMastery}
            onEvaluationComplete={(userInput: string, res: AiEvaluationResult) => {
              appendStudyRecord({
                userInput,
                accuracy: res.score,
                aiFeedback: res.feedback,
              });
              if (!res.passed) {
                handleUpdateActiveUnit({
                  ...activeUnit,
                  errorCount: (activeUnit.errorCount || 0) + 1,
                });
              }
            }}
          />
        ) : (
          <ReciteStage
            document={activeDoc}
            unit={activeUnit}
            unitIndex={safeUnitIndex}
            sentenceIndex={safeSentenceIndex}
            mode={state.activeMode}
            scope={state.activeScope}
            customUnitRange={state.customUnitRange}
            fontSize={state.settings.fontSize}
            settings={state.settings}
            answerRevealSignal={answerRevealSignal}
            showInlineTyping={state.settings.showInlineTyping ?? true}
            typingMaskStyle={state.settings.typingMaskStyle || 'chars'}
            onToggleTypingMaskStyle={() =>
              setState((prev) => ({
                ...prev,
                settings: {
                  ...prev.settings,
                  typingMaskStyle:
                    (prev.settings.typingMaskStyle || 'chars') === 'chars' ? 'stars' : 'chars',
                },
              }))
            }
            onUpdateUnit={handleUpdateActiveUnit}
            onPrev={handlePrev}
            onNext={handleNext}
            onNextUnit={() =>
              setState((prev) => ({
                ...prev,
                activeUnitIndex: (safeUnitIndex + 1) % activeDoc.units.length,
                activeSentenceIndex: 0,
              }))
            }
            onSwitchToParagraph={() =>
              setState((prev) => ({
                ...prev,
                activeScope: 'paragraph',
                activeMode: prev.activeMode === 'sentence' ? 'paragraph' : prev.activeMode,
              }))
            }
            onSetMastery={handleSetMastery}
            onToggleInlineTyping={() =>
              setState((prev) => ({
                ...prev,
                settings: {
                  ...prev.settings,
                  showInlineTyping: !(prev.settings.showInlineTyping ?? true),
                },
              }))
            }
            onSelectSentence={(idx) =>
              setState((prev) => ({ ...prev, activeSentenceIndex: idx }))
            }
            onTypingSubmit={(userInput: string, diff: DiffResult) => {
              appendStudyRecord({
                userInput,
                accuracy: diff.accuracy,
                aiFeedback: `打字复述：错${diff.wrongCount} / 漏${diff.missingCount} / 多${diff.extraCount}`,
              });
              const normalizedInput = userInput.replace(/[\s，。、；：！？,.!?;:（）()【】\[\]"'“”‘’*`]/g, '');
              const missedList: string[] = [];
              if (diff.accuracy < 100) {
                for (const kw of activeUnit.keywords || []) {
                  const cleanKw = kw.replace(/[\s*`]/g, '').trim();
                  if (cleanKw.length >= 2 && !normalizedInput.includes(cleanKw)) {
                    missedList.push(cleanKw);
                  }
                }
                if (missedList.length === 0) {
                  let run = '';
                  for (const tok of diff.tokens) {
                    if (tok.type === 'missing' || tok.type === 'wrong') {
                      run += tok.expected || tok.text;
                    } else {
                      const cleanRun = run.replace(/[\s，。、；：！？,.!?;:（）()【】\[\]*`]/g, '');
                      if (cleanRun.length >= 2 && cleanRun.length <= 8) {
                        missedList.push(cleanRun);
                      }
                      run = '';
                    }
                  }
                  const tail = run.replace(/[\s，。、；：！？,.!?;:（）()【】\[\]*`]/g, '');
                  if (tail.length >= 2 && tail.length <= 8) missedList.push(tail);
                }
              }

              if (diff.accuracy < 80 || missedList.length > 0) {
                const nextMissed: Record<string, number> = { ...(activeUnit.missedWords || {}) };
                for (const w of Array.from(new Set(missedList)).slice(0, 5)) {
                  nextMissed[w] = (nextMissed[w] || 0) + 1;
                }
                handleUpdateActiveUnit({
                  ...activeUnit,
                  errorCount: diff.accuracy < 80 ? (activeUnit.errorCount || 0) + 1 : activeUnit.errorCount,
                  missedWords: nextMissed,
                });
              }
            }}
          />
        )}
      </main>

      {/* Clean Single-Row Footer (hidden in vocab mode where VocabStage has its own Ebbinghaus controls) */}
      {state.activeMode !== 'vocab' && (
      <footer className="floating-footer no-drag">
        <div className="nav-controls">
          <button className="icon-btn-sm" onClick={handlePrev} title="上一条">
            <ChevronLeft size={15} />
          </button>
          <button
            className={`pager-pill ${showJumpPopover || unitFilter !== 'all' ? 'active' : ''}`}
            onClick={() => {
              setShowJumpPopover((v) => !v);
              setShowMoreMenu(false);
              setShowModeMenu(false);
              setShowDocMenu(false);
            }}
            title="搜索段落、勾选重点或筛选背诵范围"
          >
            {unitFilter !== 'all' && (
              <span>
                {unitFilter === 'due'
                  ? '待复习'
                  : unitFilter === 'starred'
                  ? '★重点'
                  : unitFilter === 'unlearned'
                  ? '不会背'
                  : '不熟悉'}
              </span>
            )}
            <span>
              {unitFilter !== 'all'
                ? `${Math.max(1, filteredUnitIndices.indexOf(safeUnitIndex) + 1)} / ${filteredUnitIndices.length}`
                : `${safeUnitIndex + 1} / ${activeDoc.units.length}`}
            </span>
          </button>
          <button
            type="button"
            className={`pager-pill ${effectiveScope === 'sentence' ? 'active' : ''}`}
            onClick={() =>
              handleChangeScope(effectiveScope === 'sentence' ? 'paragraph' : 'sentence')
            }
            title="点击一键切换 整段 / 整句"
          >
            <span>{scopeLabelMap[effectiveScope]}</span>
          </button>
          <button className="icon-btn-sm" onClick={handleNext} title="下一条">
            <ChevronRight size={15} />
          </button>
          {isAutoPlaying && (
            <button
              className="icon-btn-sm active"
              onClick={() => setIsAutoPlaying(false)}
              title="正在自动轮播（点击暂停）"
            >
              <Pause size={13} />
            </button>
          )}
        </div>

        <div className="mastery-controls">
          <button
            className={`mastery-btn unlearned ${currentDisplayedMastery === 'unlearned' ? 'active' : ''}`}
            onClick={() => handleSetMastery('unlearned')}
          >
            不会背
          </button>
          <button
            className={`mastery-btn unfamiliar ${currentDisplayedMastery === 'unfamiliar' ? 'active' : ''}`}
            onClick={() => handleSetMastery('unfamiliar')}
          >
            不熟悉
          </button>
          <button
            className={`mastery-btn mastered ${currentDisplayedMastery === 'mastered' ? 'active' : ''}`}
            onClick={() => handleSetMastery('mastered')}
          >
            已掌握
          </button>
        </div>
      </footer>
      )}

      {/* Document or Vocab Book Switcher Popover */}
      {showDocMenu && (
        <div className="popover-backdrop" onClick={() => setShowDocMenu(false)}>
          <div className="menu-popover doc-menu-popover no-drag" onClick={(e) => e.stopPropagation()}>
            {state.activeMode === 'vocab' ? (
              <div className="doc-menu-list">
                {VOCAB_BOOK_META.map((b) => {
                  const isActive = (state.vocab?.activeBook || 'essential-advanced') === b.id;
                  return (
                    <div
                      key={b.id}
                      className={`doc-menu-row ${isActive ? 'active' : ''}`}
                      onClick={() => {
                        handleUpdateVocab((prev) => ({
                          ...prev,
                          activeBook: b.id as VocabBookTag,
                        }));
                        setShowDocMenu(false);
                      }}
                    >
                      <span className="doc-menu-check">{isActive ? <Check size={13} /> : null}</span>
                      <span className="doc-menu-title" title={b.desc}>
                        {b.label}
                      </span>
                      <span className="doc-menu-count">{b.desc.slice(0, 8)}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="doc-menu-list">
                  {state.documents.map((d) => {
                    const isActive = d.id === activeDoc.id;
                    return (
                      <div
                        key={d.id}
                        className={`doc-menu-row ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          handleSwitchDocument(d.id);
                          setShowDocMenu(false);
                        }}
                      >
                        <span className="doc-menu-check">{isActive ? <Check size={13} /> : null}</span>
                        <span className="doc-menu-title" title={d.title}>
                          {d.title}
                        </span>
                        <span className="doc-menu-count">{d.units.length}段</span>
                        {state.documents.length > 1 && (
                          <button
                            type="button"
                            className="icon-btn-sm danger doc-menu-del"
                            title="删除此资料"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteDocument(d.id);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="menu-sep" />
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    setShowDocMenu(false);
                    setShowQuickImport(true);
                  }}
                >
                  <Plus size={14} />
                  <span>导入新资料</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* More Actions Command Menu Popover */}
      {showMoreMenu && (
        <div className="popover-backdrop" onClick={() => setShowMoreMenu(false)}>
          <div className="menu-popover no-drag" onClick={(e) => e.stopPropagation()}>
            <button
              className="menu-item"
              onClick={() => {
                setShowMoreMenu(false);
                setShowQuickImport(true);
              }}
            >
              <Plus size={14} />
              <span>快速导入文本 / 文件</span>
            </button>
            <button
              className={`menu-item ${state.activeMode === 'vocab' ? 'active' : ''}`}
              onClick={() => {
                setState((prev) => ({
                  ...prev,
                  activeMode: prev.activeMode === 'vocab' ? 'original' : 'vocab',
                }));
                setShowMoreMenu(false);
              }}
            >
              <BookA size={14} />
              <span>{state.activeMode === 'vocab' ? '返回文档背诵' : '英语单词 & 艾宾浩斯曲线'}</span>
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setShowMoreMenu(false);
                setShowStudyPlan(true);
              }}
            >
              <CalendarCheck2 size={14} />
              <span>冲刺计划今日同步 (Supabase)</span>
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setShowMoreMenu(false);
                setShowStudyPlanView(true);
              }}
            >
              <ExternalLink size={14} />
              <span>打开「冲刺计划 Pro」（应用内）</span>
            </button>
            <button
              className={`menu-item ${state.settings.ttsLoop ? 'active' : ''}`}
              onClick={() => {
                setState((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    ttsLoop: !prev.settings.ttsLoop,
                    ttsAutoNext: !prev.settings.ttsLoop ? false : prev.settings.ttsAutoNext,
                  },
                }));
                showToast(state.settings.ttsLoop ? '已关闭循环朗读' : '已开启单句/段循环朗读');
                setShowMoreMenu(false);
              }}
            >
              <Repeat size={14} />
              <span>{state.settings.ttsLoop ? '循环朗读：已开启' : '开启单句/段循环朗读'}</span>
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setIsAutoPlaying((v) => !v);
                setShowMoreMenu(false);
              }}
            >
              {isAutoPlaying ? <Pause size={14} /> : <Play size={14} />}
              <span>{isAutoPlaying ? '暂停自动轮播' : `开启自动轮播 (${state.settings.autoPlayInterval}s)`}</span>
            </button>
            <button
              className="menu-item"
              onClick={() => {
                handleQuickToggleTheme();
                setShowMoreMenu(false);
              }}
            >
              {state.settings.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              <span>切换为{state.settings.theme === 'dark' ? '白天模式' : '暗黑模式'}</span>
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setShowMoreMenu(false);
                setShowDisplayPopover(true);
              }}
            >
              <SlidersHorizontal size={14} />
              <span>外观、风格与透明底框</span>
            </button>
            <div className="menu-sep" />
            <button
              className="menu-item"
              onClick={() => {
                setShowMoreMenu(false);
                setShowManager(true);
              }}
            >
              <FolderOpen size={14} />
              <span>内容管理中心</span>
            </button>
            <button
              className="menu-item"
              onClick={() => {
                setShowMoreMenu(false);
                setShowSettings(true);
              }}
            >
              <Settings size={14} />
              <span>系统与 AI 模型设置</span>
            </button>
            <div className="menu-sep" />
            <button
              className="menu-item"
              onClick={() => {
                setShowMoreMenu(false);
                handleToggleCollapse();
              }}
            >
              <Minimize2 size={14} />
              <span>收起为极简悬浮条</span>
            </button>
          </div>
        </div>
      )}

      {/* 8-Mode Grid Popover (Replaces Secondary Tab Bar) */}
      {showModeMenu && (
        <div className="popover-backdrop" onClick={() => setShowModeMenu(false)}>
          <div className="mode-grid-popover no-drag" onClick={(e) => e.stopPropagation()}>
            <div className="mode-grid-title">选择背诵模式</div>
            <div className="mode-grid-list">
              {ALL_MODES.map((m) => (
                <button
                  key={m.id}
                  className={`mode-grid-item ${state.activeMode === m.id ? 'active' : ''}`}
                  onClick={() => {
                    setState((prev) => ({ ...prev, activeMode: m.id }));
                    setShowModeMenu(false);
                  }}
                >
                  <span className="mode-grid-name">{m.label}</span>
                  <span className="mode-grid-desc">{m.desc}</span>
                </button>
              ))}
              <button
                className={`mode-grid-item ${showStudyPlanView ? 'active' : ''}`}
                onClick={() => {
                  setShowModeMenu(false);
                  setShowStudyPlanView(true);
                }}
              >
                <span className="mode-grid-name">冲刺计划 Pro</span>
                <span className="mode-grid-desc">日历计划、多维笔记与 Supabase 同步</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Jump, Search & Cherry-Pick Popover */}
      {showJumpPopover && (
        <div className="popover-backdrop" onClick={() => setShowJumpPopover(false)}>
          <div className="jump-popover no-drag" onClick={(e) => e.stopPropagation()}>
            {/* Search & Filter */}
            <div className="jump-search-box">
              <Search size={13} />
              <input
                placeholder={`搜索全部 ${activeDoc.units.length} 段（标题或正文）...`}
                value={jumpSearch}
                onChange={(e) => setJumpSearch(e.target.value)}
                autoFocus
              />
              {jumpSearch && (
                <button
                  type="button"
                  className="composer-link"
                  onClick={() => setJumpSearch('')}
                >
                  清除
                </button>
              )}
            </div>

            <div className="jump-section">
              <div className="scope-pills scope-pills-5">
                <button
                  type="button"
                  className={`scope-pill-btn ${unitFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setUnitFilter('all')}
                >
                  全部({activeDoc.units.length})
                </button>
                <button
                  type="button"
                  className={`scope-pill-btn ${unitFilter === 'due' ? 'active' : ''}`}
                  onClick={() => {
                    if (dueCount === 0) {
                      showToast('今日暂无到期复习段落');
                      return;
                    }
                    setUnitFilter('due');
                    const nowTs = Date.now();
                    const first = activeDoc.units.findIndex((u) => isUnitDue(u, nowTs));
                    if (first !== -1) {
                      setState((prev) => ({ ...prev, activeUnitIndex: first, activeSentenceIndex: 0 }));
                    }
                  }}
                >
                  待复习({dueCount})
                </button>
                <button
                  type="button"
                  className={`scope-pill-btn ${unitFilter === 'starred' ? 'active' : ''}`}
                  onClick={() => {
                    if (starredCount === 0) {
                      showToast('请先点击下方段落右侧 ★ 勾选重点');
                      return;
                    }
                    setUnitFilter('starred');
                    const first = activeDoc.units.findIndex((u) => u.starred);
                    if (first !== -1) {
                      setState((prev) => ({ ...prev, activeUnitIndex: first, activeSentenceIndex: 0 }));
                    }
                  }}
                >
                  ★重点({starredCount})
                </button>
                <button
                  type="button"
                  className={`scope-pill-btn ${unitFilter === 'unlearned' ? 'active' : ''}`}
                  onClick={() => {
                    const first = activeDoc.units.findIndex((u) => u.mastery === 'unlearned');
                    if (first === -1) {
                      showToast('当前文档暂无「不会背」段落');
                      return;
                    }
                    setUnitFilter('unlearned');
                    setState((prev) => ({ ...prev, activeUnitIndex: first, activeSentenceIndex: 0 }));
                  }}
                >
                  不会背
                </button>
                <button
                  type="button"
                  className={`scope-pill-btn ${unitFilter === 'unfamiliar' ? 'active' : ''}`}
                  onClick={() => {
                    const first = activeDoc.units.findIndex((u) => u.mastery === 'unfamiliar');
                    if (first === -1) {
                      showToast('当前文档暂无「不熟悉」段落');
                      return;
                    }
                    setUnitFilter('unfamiliar');
                    setState((prev) => ({ ...prev, activeUnitIndex: first, activeSentenceIndex: 0 }));
                  }}
                >
                  不熟悉
                </button>
              </div>
            </div>

            <div className="jump-section jump-list-section">
              <div className="jump-label">挑选与跳转（点 ★ 标记重点 · 章节可折叠）</div>
              <div className="jump-unit-list">
                {(() => {
                  const nowTs = Date.now();
                  const matched = activeDoc.units
                    .map((u, idx) => ({ u, idx }))
                    .filter(({ u }) => {
                      if (unitFilter === 'due' && !isUnitDue(u, nowTs)) return false;
                      if (unitFilter === 'starred' && !u.starred) return false;
                      if (unitFilter === 'unlearned' && u.mastery !== 'unlearned') return false;
                      if (unitFilter === 'unfamiliar' && u.mastery !== 'unfamiliar') return false;
                      const q = jumpSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        u.heading.toLowerCase().includes(q) ||
                        u.text.toLowerCase().includes(q)
                      );
                    });

                  if (matched.length === 0) {
                    return <div className="jump-empty">暂无匹配段落</div>;
                  }

                  const renderItem = ({ u, idx }: { u: MaterialUnit; idx: number }) => (
                    <div
                      key={u.id}
                      ref={idx === safeUnitIndex ? activeJumpItemRef : undefined}
                      className={`jump-unit-item ${idx === safeUnitIndex ? 'active' : ''}`}
                      onClick={() => {
                        setState((prev) => ({
                          ...prev,
                          activeUnitIndex: idx,
                          activeSentenceIndex: 0,
                        }));
                        setShowJumpPopover(false);
                      }}
                    >
                      <span className="jump-idx">{idx + 1}</span>
                      <div className="jump-text-col">
                        <span className="jump-title">
                          {u.heading.replace(/`/g, '').replace(/\*\*/g, '')}
                        </span>
                        <span className="jump-preview">
                          {u.text.replace(/^\s*[-*•]\s+/gm, '').replace(/[*`]/g, '').slice(0, 28)}
                        </span>
                      </div>
                      {u.mastery !== 'unlearned' && (
                        <span
                          className={`jump-mastery-dot ${u.mastery}`}
                          title={u.mastery === 'mastered' ? '已掌握' : '不熟悉'}
                        />
                      )}
                      <button
                        type="button"
                        className={`star-btn ${u.starred ? 'starred' : ''}`}
                        title={u.starred ? '取消重点标记' : '标记为 ★ 重点'}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleUnitStar(u.id);
                        }}
                      >
                        <Star size={13} fill={u.starred ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  );

                  // Flat list when searching or small document
                  if (jumpSearch.trim() || matched.length <= 12) {
                    return matched.map(renderItem);
                  }

                  // Group by chapter prefix (e.g., "大标题 · 小标题") or 20-unit chunks for large docs
                  const groups: Array<{
                    key: string;
                    title: string;
                    items: Array<{ u: MaterialUnit; idx: number }>;
                  }> = [];

                  const majorPrefixes = matched.map(({ u }) => {
                    const clean = u.heading.replace(/[`*#]/g, '').trim();
                    const sepIdx = clean.indexOf(' · ');
                    if (sepIdx > 0) {
                      const prefix = clean.slice(0, sepIdx).trim();
                      if (/^(第[一二三四五六七八九十百0-9]+[章节篇部分套题]|[一二三四五六七八九十]+、)/.test(prefix)) {
                        return prefix;
                      }
                    }
                    return '';
                  });
                  const hasMajorChapters = new Set(majorPrefixes.filter(Boolean)).size >= 2;

                  if (hasMajorChapters) {
                    const groupMap = new Map<string, Array<{ u: MaterialUnit; idx: number }>>();
                    matched.forEach((entry, i) => {
                      const title = majorPrefixes[i] || '其他段落';
                      const list = groupMap.get(title) || [];
                      list.push(entry);
                      groupMap.set(title, list);
                    });
                    groupMap.forEach((items, title) => {
                      groups.push({ key: `ch:${title}`, title, items });
                    });
                  } else {
                    const CHUNK = 20;
                    for (let i = 0; i < matched.length; i += CHUNK) {
                      const slice = matched.slice(i, i + CHUNK);
                      const firstNum = slice[0].idx + 1;
                      const lastNum = slice[slice.length - 1].idx + 1;
                      groups.push({
                        key: `range:${firstNum}-${lastNum}`,
                        title: `第 ${firstNum}–${lastNum} 段`,
                        items: slice,
                      });
                    }
                  }

                  return groups.map((g) => {
                    const containsActive = g.items.some((item) => item.idx === safeUnitIndex);
                    const isCollapsedGroup =
                      collapsedChapters[g.key] !== undefined
                        ? collapsedChapters[g.key]
                        : !containsActive && groups.length > 3;
                    const allStarred = g.items.every((item) => item.u.starred);
                    return (
                      <div key={g.key} className="jump-chapter-group">
                        <div
                          className={`jump-chapter-header ${containsActive ? 'has-active' : ''}`}
                          onClick={() =>
                            setCollapsedChapters((prev) => ({
                              ...prev,
                              [g.key]: !isCollapsedGroup,
                            }))
                          }
                        >
                          <span className="jump-chapter-title">
                            <ChevronRight
                              size={12}
                              className={`jump-chapter-caret ${isCollapsedGroup ? '' : 'open'}`}
                            />
                            <span>{g.title}</span>
                            <span className="jump-chapter-count">{g.items.length}</span>
                          </span>
                          <button
                            type="button"
                            className={`jump-chapter-star ${allStarred ? 'starred' : ''}`}
                            title={allStarred ? '取消本组重点标记' : '一键将本组全部标记为 ★ 重点'}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleBatchStarUnits(
                                g.items.map((x) => x.u.id),
                                !allStarred
                              );
                            }}
                          >
                            <Star size={11} fill={allStarred ? 'currentColor' : 'none'} />
                            <span>{allStarred ? '已全标' : '全标重点'}</span>
                          </button>
                        </div>
                        {!isCollapsedGroup && g.items.map(renderItem)}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drag-and-drop overlay */}
      {isDraggingFile && (
        <div className="drop-overlay">
          <FileUp size={32} />
          <span>松开即可导入背诵（支持 PDF / Word / TXT / Markdown）</span>
        </div>
      )}

      {/* Toast Notification */}
      {toast && <div className="toast-pill">{toast}</div>}

      {/* StudyPlan Pro Supabase Today Sync Modal */}
      {showStudyPlan && (() => {
        const d = new Date();
        const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
          d.getDate()
        ).padStart(2, '0')}`;
        const todayReciteCount = state.records
          .filter((r) => r.date === todayStr)
          .reduce((sum, r) => sum + (r.reciteCount || 1), 0);
        const vocabLog = (state.vocab?.dailyLogs || []).find((l) => l.date === todayStr);
        const todayVocabCount = (vocabLog?.learned || 0) + (vocabLog?.reviewed || 0);
        return (
          <StudyPlanModal
            settings={state.settings}
            todayReciteCount={todayReciteCount}
            todayVocabCount={todayVocabCount}
            onUpdateSettings={(patch) =>
              setState((prev) => ({
                ...prev,
                settings: { ...prev.settings, ...patch },
              }))
            }
            onOpenInApp={() => setShowStudyPlanView(true)}
            onToast={showToast}
            onClose={() => setShowStudyPlan(false)}
          />
        );
      })()}

      {/* Embedded In-App StudyPlan Pro Full View */}
      {showStudyPlanView && (() => {
        const d = new Date();
        const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
          d.getDate()
        ).padStart(2, '0')}`;
        const todayReciteCount = state.records
          .filter((r) => r.date === todayStr)
          .reduce((sum, r) => sum + (r.reciteCount || 1), 0);
        const vocabLog = (state.vocab?.dailyLogs || []).find((l) => l.date === todayStr);
        const todayVocabCount = (vocabLog?.learned || 0) + (vocabLog?.reviewed || 0);
        return (
          <StudyPlanView
            settings={state.settings}
            todayReciteCount={todayReciteCount}
            todayVocabCount={todayVocabCount}
            onToast={showToast}
            onClose={() => setShowStudyPlanView(false)}
          />
        );
      })()}

      {/* Display Popover */}
      {showDisplayPopover && (
        <DisplayPopover
          settings={state.settings}
          onChange={handleDisplayChange}
          onClose={() => setShowDisplayPopover(false)}
        />
      )}

      {/* Quick Import Modal */}
      {showQuickImport && (
        <QuickImportModal
          categories={state.categories}
          onImportText={handleImportText}
          onImportFiles={handleImportFiles}
          onClose={() => setShowQuickImport(false)}
        />
      )}

      {/* Content Manager Center */}
      {showManager && (
        <ManagerCenter
          documents={state.documents}
          tasks={state.tasks}
          records={state.records}
          categories={state.categories}
          settings={state.settings}
          activeDocumentId={activeDoc.id}
          onClose={() => setShowManager(false)}
          onSelectToRecite={(docId, unitIdx, mode) => {
            setState((prev) => {
              const updatedDocs = prev.documents.map((d) =>
                d.id === prev.activeDocumentId
                  ? {
                      ...d,
                      lastUnitIndex: prev.activeUnitIndex,
                      lastSentenceIndex: prev.activeSentenceIndex,
                    }
                  : d
              );
              const target = updatedDocs.find((d) => d.id === docId);
              const nextUnit =
                typeof unitIdx === 'number'
                  ? unitIdx
                  : Math.min(target?.lastUnitIndex || 0, Math.max(0, (target?.units.length || 1) - 1));
              return {
                ...prev,
                documents: updatedDocs,
                activeDocumentId: docId,
                activeUnitIndex: nextUnit,
                activeSentenceIndex: typeof unitIdx === 'number' ? 0 : target?.lastSentenceIndex || 0,
                activeMode: mode || prev.activeMode,
              };
            });
          }}
          onImportFiles={handleImportFiles}
          onOpenQuickImport={() => {
            setShowManager(false);
            setShowQuickImport(true);
          }}
          onUpdateDocument={(updatedDoc) => {
            setState((prev) => ({
              ...prev,
              documents: prev.documents.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)),
            }));
          }}
          onSyncDocument={handleSyncDocument}
          onDuplicateDocument={(docId) => {
            const target = state.documents.find((d) => d.id === docId);
            if (!target) return;
            const copy: MaterialDocument = {
              ...target,
              id: generateId('doc'),
              title: `${target.title}（副本）`,
              units: target.units.map((u) => ({ ...u, id: generateId('unit') })),
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            setState((prev) => ({ ...prev, documents: [copy, ...prev.documents] }));
            showToast('已复制资料');
          }}
          onDeleteDocument={(docId) => {
            setState((prev) => {
              const remaining = prev.documents.filter((d) => d.id !== docId);
              if (remaining.length === 0) return prev;
              return {
                ...prev,
                documents: remaining,
                activeDocumentId:
                  prev.activeDocumentId === docId ? remaining[0].id : prev.activeDocumentId,
                activeUnitIndex: 0,
                activeSentenceIndex: 0,
              };
            });
          }}
          onAddCategory={(name) => {
            setState((prev) => ({
              ...prev,
              categories: prev.categories.includes(name) ? prev.categories : [...prev.categories, name],
            }));
          }}
          onCreateTask={(task: StudyTask) => {
            setState((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }));
            showToast(`已创建背诵任务「${task.name}」`);
          }}
          onUpdateTask={(task: StudyTask) => {
            setState((prev) => ({
              ...prev,
              tasks: prev.tasks.map((t) => (t.id === task.id ? task : t)),
            }));
          }}
          onDeleteTask={(taskId: string) => {
            setState((prev) => ({
              ...prev,
              tasks: prev.tasks.filter((t) => t.id !== taskId),
            }));
          }}
          onStartTask={(task: StudyTask) => {
            const doc = state.documents.find((d) => d.id === task.documentId);
            if (!doc) return;
            const firstIdx = Math.max(
              0,
              doc.units.findIndex((u) => task.unitIds.includes(u.id))
            );
            setState((prev) => ({
              ...prev,
              activeDocumentId: doc.id,
              activeTaskId: task.id,
              activeUnitIndex: firstIdx,
              activeSentenceIndex: 0,
            }));
          }}
        />
      )}

      {/* System Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={state.settings}
          onSaveSettings={handleSaveSettings}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onResetDemo={() => {
            const fresh = createInitialAppState();
            setState((prev) => ({ ...fresh, settings: prev.settings }));
            showToast('已恢复初始示例资料');
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
      </div>
    </div>
  );
}
