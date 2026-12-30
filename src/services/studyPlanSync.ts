import { AppSettings } from '../types';

export const DEFAULT_STUDY_PLAN_URL = 'https://payen08.github.io/study-plan/';
export const DEFAULT_STUDY_PLAN_SYNC_ID = 'payen';
export const DEFAULT_STUDY_PLAN_SUPABASE_URL = 'https://atpywxgykzhgtzhdpqbe.supabase.co';
export const DEFAULT_STUDY_PLAN_SUPABASE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF0cHl3eGd5a3poZ3R6aGRwcWJlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ3NTAxNzYsImV4cCI6MjA4MDMyNjE3Nn0.UCd3qH2xpR7BpDFkCHUBkEgHXkj3uG1hUW-qMZ7Ys7s';

export interface StudyPlanCustomTask {
  id: string;
  text: string;
  type?: string;
  period?: string;
  time?: string;
}

export interface StudyPlanYearState {
  done: string[];
  notes: Record<string, string>;
  customTasks: Record<string, StudyPlanCustomTask[]>;
  notebookEntries?: Record<string, unknown>;
  notebookFolders?: Record<string, unknown>;
}

export interface StudyPlanTodayTask {
  id: string;
  text: string;
  type: string;
  done: boolean;
}

export interface StudyPlanTodaySnapshot {
  ok: boolean;
  syncId: string;
  revision: string;
  dateKey: string;
  yearKey: '2025' | '2026';
  targetName: string;
  targetDate: string;
  daysLeft: number | null;
  tasks: StudyPlanTodayTask[];
  error?: string;
}

function getConfig(settings: AppSettings) {
  return {
    supabaseUrl: (settings.studyPlanSupabaseUrl || DEFAULT_STUDY_PLAN_SUPABASE_URL).replace(/\/+$/, ''),
    supabaseKey: (settings.studyPlanSupabaseKey || DEFAULT_STUDY_PLAN_SUPABASE_KEY).trim(),
    syncId: (settings.studyPlanSyncId || DEFAULT_STUDY_PLAN_SYNC_ID).trim() || DEFAULT_STUDY_PLAN_SYNC_ID,
  };
}

export function getStudyPlanDateKey(now = new Date()): { yearKey: '2025' | '2026'; dateKey: string } {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if (y === 2025 && m === 12) {
    return { yearKey: '2025', dateKey: `d${d}` };
  }
  const yearKey: '2025' | '2026' = y <= 2025 ? '2025' : '2026';
  return { yearKey, dateKey: `${y}-${m}-${d}` };
}

function computeDaysLeft(targetDate?: string): number | null {
  if (!targetDate) return null;
  const parsed = new Date(targetDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  parsed.setHours(0, 0, 0, 0);
  return Math.ceil((parsed.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

async function callSupabaseRpc<T>(
  supabaseUrl: string,
  supabaseKey: string,
  fnName: string,
  body: Record<string, unknown>
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Supabase RPC ${fnName} 失败 (${res.status}): ${errText.slice(0, 140)}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

function normalizeYearState(raw: unknown): StudyPlanYearState {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<StudyPlanYearState>;
  return {
    done: Array.isArray(obj.done) ? obj.done.filter((x): x is string => typeof x === 'string') : [],
    notes: obj.notes && typeof obj.notes === 'object' ? obj.notes : {},
    customTasks: obj.customTasks && typeof obj.customTasks === 'object' ? obj.customTasks : {},
    ...(obj.notebookEntries ? { notebookEntries: obj.notebookEntries } : {}),
    ...(obj.notebookFolders ? { notebookFolders: obj.notebookFolders } : {}),
  };
}

async function readCloudFullV1(settings: AppSettings): Promise<{
  syncId: string;
  revision: string;
  year2025: StudyPlanYearState;
  year2026: StudyPlanYearState;
  cloudSettings: Record<string, unknown>;
}> {
  const { supabaseUrl, supabaseKey, syncId } = getConfig(settings);

  const info = await callSupabaseRpc<{
    exists?: boolean;
    meta?: { v1Revision?: string };
    hasV1?: boolean;
  }>(supabaseUrl, supabaseKey, 'study_cloud_read', {
    p_id: syncId,
    p_section: 'info',
    p_offset: 0,
    p_limit: 20,
  });

  if (!info?.exists) {
    throw new Error(`未找到 Sync ID 为「${syncId}」的冲刺计划云端存档`);
  }

  const [secSettings, sec2025, sec2026] = await Promise.all([
    callSupabaseRpc<{ value?: Record<string, unknown> }>(supabaseUrl, supabaseKey, 'study_cloud_read', {
      p_id: syncId,
      p_section: 'settings',
      p_offset: 0,
      p_limit: 20,
    }),
    callSupabaseRpc<{ value?: unknown }>(supabaseUrl, supabaseKey, 'study_cloud_read', {
      p_id: syncId,
      p_section: '2025',
      p_offset: 0,
      p_limit: 20,
    }),
    callSupabaseRpc<{ value?: unknown }>(supabaseUrl, supabaseKey, 'study_cloud_read', {
      p_id: syncId,
      p_section: '2026',
      p_offset: 0,
      p_limit: 20,
    }),
  ]);

  return {
    syncId,
    revision: info.meta?.v1Revision || '',
    year2025: normalizeYearState(sec2025?.value),
    year2026: normalizeYearState(sec2026?.value),
    cloudSettings:
      secSettings?.value && typeof secSettings.value === 'object' ? secSettings.value : {},
  };
}

function sanitizeSettingsForPatch(cloudSettings: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...cloudSettings };
  delete copy.examPaperCloud;
  if (copy.aiBuddy && typeof copy.aiBuddy === 'object') {
    const aiBuddy = { ...(copy.aiBuddy as Record<string, unknown>) };
    if (aiBuddy.push && typeof aiBuddy.push === 'object') {
      aiBuddy.push = { ...(aiBuddy.push as Record<string, unknown>), enabled: false };
    }
    copy.aiBuddy = aiBuddy;
  }
  return copy;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 读取 study-plan 今日任务与考研倒计时（通过 study_cloud_read RPC，只读安全）
 */
export async function fetchStudyPlanToday(settings: AppSettings): Promise<StudyPlanTodaySnapshot> {
  const { yearKey, dateKey } = getStudyPlanDateKey();
  const { syncId } = getConfig(settings);
  try {
    const cloud = await readCloudFullV1(settings);
    const activeYear = yearKey === '2025' ? cloud.year2025 : cloud.year2026;
    const doneSet = new Set(activeYear.done);
    const rawTasks = activeYear.customTasks[dateKey] || [];
    const tasks: StudyPlanTodayTask[] = rawTasks.map((t) => ({
      id: t.id,
      text: t.text,
      type: t.type || 'cat-4',
      done: doneSet.has(t.id),
    }));

    const targetName =
      typeof cloud.cloudSettings.targetName === 'string' && cloud.cloudSettings.targetName.trim()
        ? cloud.cloudSettings.targetName.trim()
        : '考研倒计时';
    const targetDate =
      typeof cloud.cloudSettings.targetDate === 'string' ? cloud.cloudSettings.targetDate : '';

    return {
      ok: true,
      syncId: cloud.syncId,
      revision: cloud.revision,
      dateKey,
      yearKey,
      targetName,
      targetDate,
      daysLeft: computeDaysLeft(targetDate),
      tasks,
    };
  } catch (err) {
    return {
      ok: false,
      syncId,
      revision: '',
      dateKey,
      yearKey,
      targetName: '冲刺计划 Pro',
      targetDate: '',
      daysLeft: null,
      tasks: [],
      error: err instanceof Error ? err.message : '拉取冲刺计划失败',
    };
  }
}

/**
 * 通过 study_cloud_patch 乐观锁安全更新今日状态（失败自动重拉合并重试 1 次，绝不覆盖 appData）
 */
async function patchStudyPlanSafely(
  settings: AppSettings,
  mutate: (yearState: StudyPlanYearState, dateKey: string) => void
): Promise<{ ok: boolean; message: string }> {
  const { supabaseUrl, supabaseKey } = getConfig(settings);
  const { yearKey, dateKey } = getStudyPlanDateKey();

  for (let attempt = 0; attempt < 2; attempt++) {
    const cloud = await readCloudFullV1(settings);
    const targetYear = yearKey === '2025' ? cloud.year2025 : cloud.year2026;
    mutate(targetYear, dateKey);

    const nextRevision = makeUuid();
    const res = await callSupabaseRpc<{ saved?: boolean; revision?: string }>(
      supabaseUrl,
      supabaseKey,
      'study_cloud_patch',
      {
        p_id: cloud.syncId,
        p_state: {
          '2025': cloud.year2025,
          '2026': cloud.year2026,
          settings: sanitizeSettingsForPatch(cloud.cloudSettings),
        },
        p_expected_revision: cloud.revision || '',
        p_revision: nextRevision,
      }
    );

    if (res?.saved) {
      return { ok: true, message: '已安全同步到冲刺计划 Pro 云端' };
    }
  }

  return { ok: false, message: '云端版本冲突，请稍后重试' };
}

/**
 * 在 MemFloat 中勾选/取消勾选冲刺计划今日任务，并同步回 Supabase
 */
export async function toggleStudyPlanTask(
  settings: AppSettings,
  taskId: string
): Promise<{ ok: boolean; message: string }> {
  try {
    return await patchStudyPlanSafely(settings, (yearState) => {
      const exists = yearState.done.includes(taskId);
      if (exists) {
        yearState.done = yearState.done.filter((id) => id !== taskId);
      } else {
        yearState.done = [...yearState.done, taskId];
      }
    });
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '同步任务状态失败',
    };
  }
}

/**
 * 将今日 MemFloat 背诵/背词进度一键打卡写入冲刺计划 Pro 的今日任务并标记完成
 */
export async function pushMemFloatCheckInToStudyPlan(
  settings: AppSettings,
  summaryText: string
): Promise<{ ok: boolean; message: string }> {
  try {
    return await patchStudyPlanSafely(settings, (yearState, dateKey) => {
      const taskId = `memfloat_checkin_${dateKey}`;
      const list = Array.isArray(yearState.customTasks[dateKey])
        ? [...yearState.customTasks[dateKey]]
        : [];
      const existingIdx = list.findIndex((t) => t.id === taskId);
      const taskObj: StudyPlanCustomTask = {
        id: taskId,
        text: summaryText,
        type: 'cat-2', // 英语 / 背诵类标签
        period: '全天',
        time: '全天',
      };
      if (existingIdx >= 0) {
        list[existingIdx] = taskObj;
      } else {
        list.push(taskObj);
      }
      yearState.customTasks[dateKey] = list;
      if (!yearState.done.includes(taskId)) {
        yearState.done = [...yearState.done, taskId];
      }
    });
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '推送打卡失败',
    };
  }
}
