import { VocabBookTag, VocabProgress } from '../types';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export interface EbbinghausStageMeta {
  stage: number;
  label: string;
  shortLabel: string;
  intervalMs: number;
  stabilityHours: number;
  phase: 'short' | 'mid' | 'long';
}

/**
 * 标准艾宾浩斯 8 阶间隔复习节点：
 * 5分钟 -> 30分钟 -> 12小时 -> 1天 -> 2天 -> 4天 -> 7天 -> 15天 -> 30天
 */
export const EBBINGHAUS_STAGES: EbbinghausStageMeta[] = [
  { stage: 0, label: '5分钟', shortLabel: '5m', intervalMs: 5 * MINUTE, stabilityHours: 0.45, phase: 'short' },
  { stage: 1, label: '30分钟', shortLabel: '30m', intervalMs: 30 * MINUTE, stabilityHours: 2.2, phase: 'short' },
  { stage: 2, label: '12小时', shortLabel: '12h', intervalMs: 12 * HOUR, stabilityHours: 24, phase: 'short' },
  { stage: 3, label: '1天', shortLabel: '1d', intervalMs: 1 * DAY, stabilityHours: 72, phase: 'mid' },
  { stage: 4, label: '2天', shortLabel: '2d', intervalMs: 2 * DAY, stabilityHours: 168, phase: 'mid' },
  { stage: 5, label: '4天', shortLabel: '4d', intervalMs: 4 * DAY, stabilityHours: 360, phase: 'mid' },
  { stage: 6, label: '7天', shortLabel: '7d', intervalMs: 7 * DAY, stabilityHours: 720, phase: 'long' },
  { stage: 7, label: '15天', shortLabel: '15d', intervalMs: 15 * DAY, stabilityHours: 1600, phase: 'long' },
  { stage: 8, label: '30天', shortLabel: '30d', intervalMs: 30 * DAY, stabilityHours: 3400, phase: 'long' },
];

export const VOCAB_BOOK_META: Array<{ id: VocabBookTag; label: string; desc: string }> = [
  { id: 'essential-advanced', label: '必学进阶词', desc: '考研高频词 · 词根记忆 + 真题例句' },
  { id: 'kaoyan', label: '考研核心词汇', desc: '考研英语大纲核心词' },
  { id: 'cet4', label: '大学四级 CET-4', desc: '大学英语四级核心词' },
  { id: 'cet6', label: '大学六级 CET-6', desc: '大学英语六级核心词' },
  { id: 'ielts', label: '雅思 IELTS', desc: '雅思学术与写作高频词' },
  { id: 'toefl', label: '托福 TOEFL', desc: '托福阅读与听力词汇' },
  { id: 'gre', label: 'GRE 核心词', desc: 'GRE 进阶学术词' },
  { id: 'sat', label: 'SAT 词汇', desc: 'SAT 学术阅读核心词' },
  { id: 'gmat', label: 'GMAT 词汇', desc: 'GMAT 商科核心词' },
  { id: 'bec', label: 'BEC 商务英语', desc: '剑桥商务英语核心词' },
  { id: 'gaozhong', label: '高中核心词', desc: '高考英语必考词' },
  { id: 'chuzhong', label: '初中核心词', desc: '中考英语基础词' },
  { id: 'oxford', label: '牛津 3000', desc: 'Oxford 3000 核心词' },
  { id: 'all', label: 'ECDICT 全词库', desc: '完整 ECDICT 词典' },
  { id: 'starred', label: '我的生词本', desc: '星标收藏的重点词' },
];

export const TAG_LABEL_MAP: Record<string, string> = {
  zk: '中考',
  gk: '高考',
  cet4: '四级',
  cet6: '六级',
  ky: '考研',
  toefl: '托福',
  ielts: '雅思',
  gre: 'GRE',
};

/**
 * 计算单词在当前时刻的实时记忆保持率 R(t) = exp(-t / S)，返回 0 ~ 100
 */
export function computeRetentionPercent(progress: VocabProgress, now = Date.now()): number {
  const elapsedHours = Math.max(0, (now - progress.lastReviewedAt) / HOUR);
  const stability = Math.max(0.3, progress.stabilityHours || EBBINGHAUS_STAGES[progress.stage]?.stabilityHours || 1);
  const retention = Math.exp(-elapsedHours / stability);
  return Math.max(5, Math.min(100, Math.round(retention * 100)));
}

/**
 * 预览点击某个反馈按钮后，下一次艾宾浩斯复习的间隔文案
 */
export function previewNextStage(
  existing: VocabProgress | undefined,
  rating: 'forgot' | 'fuzzy' | 'known'
): EbbinghausStageMeta {
  if (rating === 'forgot') {
    return EBBINGHAUS_STAGES[0];
  }
  if (rating === 'fuzzy') {
    const targetStage = existing ? Math.max(1, Math.min(existing.stage, 2) - 1) : 1;
    return EBBINGHAUS_STAGES[Math.max(1, targetStage)];
  }
  // known
  if (!existing) {
    return EBBINGHAUS_STAGES[2]; // 首次直接认识 -> 12小时后首次巩固
  }
  const nextStage = Math.min(EBBINGHAUS_STAGES.length - 1, existing.stage + 1);
  return EBBINGHAUS_STAGES[nextStage];
}

/**
 * 按艾宾浩斯曲线更新单词记忆状态
 */
export function rateVocabWord(
  existing: VocabProgress | undefined,
  word: string,
  rating: 'forgot' | 'fuzzy' | 'known',
  now = Date.now()
): VocabProgress {
  const nextMeta = previewNextStage(existing, rating);
  const prevHistory = existing?.history || [];
  const nextHistory = [
    ...prevHistory.slice(-19),
    { timestamp: now, rating, stageAfter: nextMeta.stage },
  ];

  return {
    word,
    stage: nextMeta.stage,
    stabilityHours: nextMeta.stabilityHours,
    reviewCount: (existing?.reviewCount || 0) + 1,
    lapseCount: (existing?.lapseCount || 0) + (rating === 'forgot' ? 1 : 0),
    starred: existing?.starred || false,
    lastReviewedAt: now,
    nextReviewAt: now + nextMeta.intervalMs,
    history: nextHistory,
  };
}

/**
 * 格式化剩余复习时间
 */
export function formatTimeUntil(targetTs: number, now = Date.now()): string {
  const diff = targetTs - now;
  if (diff <= 0) return '已到期';
  if (diff < HOUR) return `${Math.max(1, Math.round(diff / MINUTE))}分钟后`;
  if (diff < DAY) return `${Math.round(diff / HOUR)}小时后`;
  return `${Math.round(diff / DAY)}天后`;
}

/**
 * 解析 ECDICT exchange 词形变化字段（如 p:abandoned/d:abandoned/i:abandoning/3:abandons）
 */
export function parseExchange(exchange: string): Array<{ label: string; value: string }> {
  if (!exchange || !exchange.trim()) return [];
  const map: Record<string, string> = {
    p: '过去式',
    d: '过去分词',
    i: '现在分词',
    '3': '三单',
    r: '比较级',
    t: '最高级',
    s: '复数',
    '0': '原型',
  };
  const out: Array<{ label: string; value: string }> = [];
  for (const part of exchange.split('/')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (map[key] && val) {
      out.push({ label: map[key], value: val });
    }
  }
  return out;
}

export interface EbbinghausSummary {
  totalStudied: number;
  dueCount: number;
  shortTermCount: number;
  midTermCount: number;
  longTermCount: number;
  avgRetention: number;
  stageCounts: number[];
}

export function buildEbbinghausSummary(
  progressMap: Record<string, VocabProgress>,
  now = Date.now()
): EbbinghausSummary {
  const list = Object.values(progressMap);
  const stageCounts = Array(EBBINGHAUS_STAGES.length).fill(0);
  let dueCount = 0;
  let shortTermCount = 0;
  let midTermCount = 0;
  let longTermCount = 0;
  let retentionSum = 0;

  for (const p of list) {
    const st = Math.max(0, Math.min(EBBINGHAUS_STAGES.length - 1, p.stage));
    stageCounts[st]++;
    if (p.nextReviewAt <= now) dueCount++;
    if (st <= 2) shortTermCount++;
    else if (st <= 5) midTermCount++;
    else longTermCount++;
    retentionSum += computeRetentionPercent(p, now);
  }

  return {
    totalStudied: list.length,
    dueCount,
    shortTermCount,
    midTermCount,
    longTermCount,
    avgRetention: list.length > 0 ? Math.round(retentionSum / list.length) : 0,
    stageCounts,
  };
}

export interface ForecastDay {
  dayOffset: number;
  label: string;
  count: number;
}

/**
 * 未来 7 天艾宾浩斯复习负荷预测
 */
export function buildSevenDayForecast(
  progressMap: Record<string, VocabProgress>,
  now = Date.now()
): ForecastDay[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const labels = ['今天', '明天', '后天'];

  const days: ForecastDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(todayMs + i * DAY);
    return {
      dayOffset: i,
      label: labels[i] || `${d.getMonth() + 1}/${d.getDate()}`,
      count: 0,
    };
  });

  for (const p of Object.values(progressMap)) {
    if (p.nextReviewAt <= todayMs + DAY) {
      days[0].count++;
    } else {
      const offset = Math.floor((p.nextReviewAt - todayMs) / DAY);
      if (offset >= 1 && offset < 7) {
        days[offset].count++;
      }
    }
  }

  return days;
}
