export type MasteryLevel = 'unlearned' | 'unfamiliar' | 'mastered';

export type ReciteMode =
  | 'original'
  | 'sentence'
  | 'paragraph'
  | 'keyword'
  | 'outline'
  | 'blind'
  | 'typing'
  | 'ai';

export type ReciteScope = 'sentence' | 'paragraph' | 'document' | 'custom';

export type EvaluationStandard = 'strict' | 'semantic';

export type SourceType = 'text' | 'md' | 'txt' | 'pdf' | 'docx';

export interface MaterialUnit {
  id: string;
  heading: string;
  text: string;
  sentences: string[];
  keywords: string[];
  outline: string;
  mnemonic: string;
  explanation?: string;
  keywordLinks?: string;
  knowledgeExpand?: string;
  reciteHistory?: Array<{ input: string; accuracy: number; timestamp: number; targetKey?: string }>;
  sentenceMastery?: Record<number, MasteryLevel>;
  missedWords?: Record<string, number>;
  starred?: boolean;
  mastery: MasteryLevel;
  errorCount: number;
  reviewCount: number;
  lastReviewedAt?: number;
  nextReviewAt?: number;
}

export interface MaterialDocument {
  id: string;
  title: string;
  category: string;
  sourceType: SourceType;
  sourceFilePath?: string;
  lastSyncedAt?: number;
  lastUnitIndex?: number;
  lastSentenceIndex?: number;
  rawContent: string;
  units: MaterialUnit[];
  createdAt: number;
  updatedAt: number;
}

export interface StudyTask {
  id: string;
  name: string;
  documentId: string;
  unitIds: string[];
  status: 'active' | 'paused' | 'completed';
  dailyGoalCount: number;
  dailyGoalMinutes: number;
  createdAt: number;
  updatedAt: number;
}

export interface StudyRecord {
  id: string;
  date: string; // YYYY-MM-DD
  durationSeconds: number;
  reciteCount: number;
  documentId: string;
  documentTitle: string;
  unitId: string;
  unitHeading: string;
  mode: ReciteMode;
  userInput?: string;
  accuracy?: number;
  aiFeedback?: string;
  timestamp: number;
}

export interface ShortcutConfig {
  toggleWindow: string;
  nextItem: string;
  prevItem: string;
  toggleAnswer: string;
}

export interface AppSettings {
  // 显示设置
  uiStyle: 'heroui' | 'swiftui';
  fontSize: number;
  lyricFontSize: number;
  opacity: number; // 背景底框透明度 0 ~ 1（文字始终 100% 清晰）
  bgPreset: 'dark' | 'light' | 'paper' | 'mint' | 'transparent';
  theme: 'dark' | 'light';
  alwaysOnTop: boolean;
  autoPlayInterval: number; // seconds
  lyricUnitMode: 'sentence' | 'paragraph';
  showInlineTyping: boolean;
  typingMaskStyle: 'chars' | 'stars';

  // AI 模型与带背偏好
  apiBaseUrl: string;
  apiKey: string;
  model: string;
  offlineMode: boolean;
  pace: 'gentle' | 'standard' | 'intensive';
  hintLevel: 'minimal' | 'progressive' | 'generous';
  evaluationStandard: EvaluationStandard;

  // 系统设置
  autoLaunch: boolean;
  restoreLastSession: boolean;
  shortcuts: ShortcutConfig;

  // 朗读 (TTS / Edge Neural / VoiceStudio) 设置
  ttsProvider: 'neural' | 'system' | 'api';
  ttsNeuralVoice: string;
  ttsVoice: string;
  ttsRate: number;
  ttsLoop: boolean;
  ttsAutoNext: boolean;
  ttsRecallPauseSeconds?: number;
  ttsApiUrl: string;
  ttsApiKey: string;
  ttsModel: string;
  ttsApiVoice: string;
}

export interface AppState {
  documents: MaterialDocument[];
  tasks: StudyTask[];
  records: StudyRecord[];
  settings: AppSettings;
  activeDocumentId: string;
  activeTaskId: string | null;
  activeUnitIndex: number;
  activeSentenceIndex: number;
  activeMode: ReciteMode;
  activeScope: ReciteScope;
  customUnitRange: [number, number] | null;
  categories: string[];
}

export interface DiffToken {
  type: 'equal' | 'missing' | 'extra' | 'wrong';
  text: string;
  expected?: string;
}

export interface DiffResult {
  tokens: DiffToken[];
  accuracy: number;
  missingCount: number;
  extraCount: number;
  wrongCount: number;
  totalExpected: number;
}

export interface AiEvaluationResult {
  score: number;
  passed: boolean;
  standard: EvaluationStandard;
  keyPointsHit: string[];
  missingPoints: string[];
  wrongPoints: string[];
  feedback: string;
  nextSuggestion: string;
  source: 'ai' | 'offline';
}

export interface ElectronAPI {
  getWindowState: () => Promise<{
    alwaysOnTop: boolean;
    opacity: number;
    collapsed: boolean;
  }>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  setOpacity: (opacity: number) => Promise<number>;
  setVibrancy: (mode: 'none' | 'hud' | 'under-window' | 'popover') => Promise<boolean>;
  setHasShadow: (hasShadow: boolean) => Promise<boolean>;
  setCollapsed: (collapsed: boolean) => Promise<boolean>;
  setLyricMode: (enabled: boolean) => Promise<boolean>;
  setModalMode: (open: boolean) => Promise<void>;
  minimizeWindow: () => Promise<void>;
  hideWindow: () => Promise<void>;
  closeApp: () => Promise<void>;
  setAutoLaunch: (enabled: boolean) => Promise<boolean>;
  registerShortcuts: (config: ShortcutConfig) => Promise<boolean>;
  loadData: () => Promise<Record<string, unknown> | null>;
  saveData: (data: Record<string, unknown>) => Promise<boolean>;
  importFileDialog: () => Promise<
    Array<{ title: string; content: string; sourceType: 'pdf' | 'docx' | 'txt' | 'md'; filePath: string }> | null
  >;
  parseFilePath: (
    filePath: string
  ) => Promise<{ title: string; content: string; sourceType: 'pdf' | 'docx' | 'txt' | 'md'; filePath: string }>;
  watchFiles: (paths: string[]) => Promise<boolean>;
  onFileChanged: (
    callback: (payload: {
      title: string;
      content: string;
      sourceType: 'pdf' | 'docx' | 'txt' | 'md';
      filePath: string;
    }) => void
  ) => () => void;
  synthesizeTts: (payload: { text: string; voice: string; rate: number }) => Promise<string>;
  exportBackup: (jsonPayload: string) => Promise<{ ok: boolean; filePath?: string }>;
  importBackup: () => Promise<string | null>;
  onShortcut: (callback: (action: string) => void) => () => void;
  onAlwaysOnTopChanged: (callback: (flag: boolean) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
