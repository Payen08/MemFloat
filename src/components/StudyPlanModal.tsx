import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  Loader2,
  RefreshCw,
  Settings2,
  X,
} from 'lucide-react';
import { AppSettings } from '../types';
import {
  DEFAULT_STUDY_PLAN_SYNC_ID,
  DEFAULT_STUDY_PLAN_URL,
  fetchStudyPlanToday,
  pushMemFloatCheckInToStudyPlan,
  StudyPlanTodaySnapshot,
  toggleStudyPlanTask,
} from '../services/studyPlanSync';

interface StudyPlanModalProps {
  settings: AppSettings;
  todayReciteCount: number;
  todayVocabCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenInApp: () => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export const StudyPlanModal: React.FC<StudyPlanModalProps> = ({
  settings,
  todayReciteCount,
  todayVocabCount,
  onUpdateSettings,
  onOpenInApp,
  onToast,
  onClose,
}) => {
  const [snapshot, setSnapshot] = useState<StudyPlanTodaySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncingTaskId, setSyncingTaskId] = useState<string | null>(null);
  const [pushingCheckIn, setPushingCheckIn] = useState(false);
  const [showConfig, setShowConfig] = useState(false);

  const [draftSyncId, setDraftSyncId] = useState(
    settings.studyPlanSyncId || DEFAULT_STUDY_PLAN_SYNC_ID
  );
  const [draftUrl, setDraftUrl] = useState(settings.studyPlanUrl || DEFAULT_STUDY_PLAN_URL);

  const loadToday = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchStudyPlanToday(settings);
      setSnapshot(data);
    } finally {
      setLoading(false);
    }
  }, [settings]);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  const handleOpenEmbeddedWindow = () => {
    onClose();
    onOpenInApp();
  };

  const handleDetectSyncIdFromWindow = async () => {
    if (!window.electronAPI?.getStudyPlanSyncId) return;
    const id = await window.electronAPI.getStudyPlanSyncId();
    if (id) {
      setDraftSyncId(id);
      onUpdateSettings({ studyPlanSyncId: id });
      onToast(`已从冲刺计划窗口同步 Sync ID：${id}`);
    } else {
      onToast('请先打开冲刺计划窗口并登录/设置 Sync ID');
    }
  };

  const handleToggleTask = async (taskId: string) => {
    if (syncingTaskId) return;
    setSyncingTaskId(taskId);
    // Optimistic UI toggle
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
          }
        : prev
    );
    try {
      const res = await toggleStudyPlanTask(settings, taskId);
      if (!res.ok) {
        onToast(res.message);
        await loadToday();
      }
    } finally {
      setSyncingTaskId(null);
    }
  };

  const handlePushCheckIn = async () => {
    setPushingCheckIn(true);
    try {
      const parts: string[] = [];
      if (todayReciteCount > 0) parts.push(`背诵 ${todayReciteCount} 次`);
      if (todayVocabCount > 0) parts.push(`英语单词 ${todayVocabCount} 词`);
      const text =
        parts.length > 0
          ? `MemFloat 今日打卡：${parts.join(' · ')}`
          : 'MemFloat 今日学习打卡';
      const res = await pushMemFloatCheckInToStudyPlan(settings, text);
      onToast(res.message);
      if (res.ok) await loadToday();
    } finally {
      setPushingCheckIn(false);
    }
  };

  const handleSaveConfig = () => {
    const cleanId = draftSyncId.trim() || DEFAULT_STUDY_PLAN_SYNC_ID;
    const cleanUrl = draftUrl.trim() || DEFAULT_STUDY_PLAN_URL;
    onUpdateSettings({
      studyPlanSyncId: cleanId,
      studyPlanUrl: cleanUrl,
    });
    setShowConfig(false);
    onToast(`已保存冲刺计划配置（Sync ID: ${cleanId}）`);
  };

  const doneCount = snapshot?.tasks.filter((t) => t.done).length || 0;
  const totalCount = snapshot?.tasks.length || 0;

  return (
    <div className="popover-backdrop" onClick={onClose}>
      <div className="studyplan-popover no-drag" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="studyplan-head">
          <div className="studyplan-title-group">
            <CalendarCheck2 size={15} className="studyplan-icon" />
            <span className="studyplan-title">
              {snapshot?.targetName || '冲刺计划 Pro'}
            </span>
            {snapshot?.daysLeft !== null && snapshot?.daysLeft !== undefined && (
              <span className="studyplan-countdown">
                {snapshot.daysLeft >= 0 ? `还剩 ${snapshot.daysLeft} 天` : '已到目标日'}
              </span>
            )}
          </div>
          <div className="studyplan-head-actions">
            <button
              type="button"
              className="icon-btn-sm"
              onClick={loadToday}
              disabled={loading}
              title="刷新云端今日计划"
            >
              <RefreshCw size={13} className={loading ? 'spin' : ''} />
            </button>
            <button
              type="button"
              className={`icon-btn-sm ${showConfig ? 'active' : ''}`}
              onClick={() => setShowConfig((v) => !v)}
              title="配置 Sync ID 与冲刺计划地址"
            >
              <Settings2 size={13} />
            </button>
            <button type="button" className="icon-btn-sm" onClick={onClose} title="关闭">
              <X size={13} />
            </button>
          </div>
        </div>

        {/* Optional Sync Config Drawer */}
        {showConfig && (
          <div className="studyplan-config-box">
            <div className="studyplan-config-row">
              <label>Sync ID</label>
              <input
                type="text"
                value={draftSyncId}
                onChange={(e) => setDraftSyncId(e.target.value)}
                placeholder="例如 payen"
              />
              <button
                type="button"
                className="composer-link accent"
                onClick={handleDetectSyncIdFromWindow}
                title="从已打开的冲刺计划窗口自动读取 Sync ID"
              >
                自动读取
              </button>
            </div>
            <div className="studyplan-config-row">
              <label>页面地址</label>
              <input
                type="text"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                placeholder={DEFAULT_STUDY_PLAN_URL}
              />
            </div>
            <div className="studyplan-config-foot">
              <button type="button" className="btn-primary-sm" onClick={handleSaveConfig}>
                保存并刷新
              </button>
            </div>
          </div>
        )}

        {/* Today Tasks from Supabase */}
        <div className="studyplan-body">
          <div className="studyplan-subhead">
            <span>
              今日计划（{snapshot?.dateKey || '今天'}）· Sync ID:{' '}
              <strong>{settings.studyPlanSyncId || DEFAULT_STUDY_PLAN_SYNC_ID}</strong>
            </span>
            {totalCount > 0 && (
              <span>
                已完成 {doneCount}/{totalCount}
              </span>
            )}
          </div>

          {loading ? (
            <div className="studyplan-empty">
              <Loader2 size={16} className="spin" />
              <span>正在从 Supabase 同步今日计划...</span>
            </div>
          ) : snapshot && !snapshot.ok ? (
            <div className="studyplan-empty error">
              <span>{snapshot.error || '连接云端失败'}</span>
              <button type="button" className="composer-link accent" onClick={() => setShowConfig(true)}>
                检查 Sync ID 配置
              </button>
            </div>
          ) : !snapshot || snapshot.tasks.length === 0 ? (
            <div className="studyplan-empty">
              <span>今日暂无自定义计划任务，可在完整冲刺计划中排期，或直接推送今日 MemFloat 打卡。</span>
            </div>
          ) : (
            <div className="studyplan-task-list">
              {snapshot.tasks.map((task) => (
                <div
                  key={task.id}
                  className={`studyplan-task-row ${task.done ? 'done' : ''}`}
                  onClick={() => handleToggleTask(task.id)}
                >
                  <CheckCircle2
                    size={15}
                    className={`studyplan-check-icon ${task.done ? 'checked' : ''}`}
                  />
                  <span className="studyplan-task-text">{task.text}</span>
                  {syncingTaskId === task.id && <Loader2 size={12} className="spin" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="studyplan-footer">
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={handlePushCheckIn}
            disabled={pushingCheckIn}
            title="将今日在 MemFloat 的背诵与背词量同步写入冲刺计划 Pro"
          >
            {pushingCheckIn ? <Loader2 size={12} className="spin" /> : <CloudUpload size={12} />}
            {pushingCheckIn ? '同步中...' : '推送今日打卡'}
          </button>

          <button
            type="button"
            className="btn-primary-sm"
            onClick={handleOpenEmbeddedWindow}
          >
            <ExternalLink size={12} /> 打开冲刺计划 Pro
          </button>
        </div>
      </div>
    </div>
  );
};
