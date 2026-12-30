import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  CloudUpload,
  ExternalLink,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { AppSettings } from '../types';
import {
  DEFAULT_STUDY_PLAN_URL,
  pushMemFloatCheckInToStudyPlan,
} from '../services/studyPlanSync';

interface StudyPlanViewProps {
  settings: AppSettings;
  todayReciteCount: number;
  todayVocabCount: number;
  onToast: (msg: string) => void;
  onClose: () => void;
}

interface ElectronWebviewElement extends HTMLElement {
  reload?: () => void;
  src?: string;
}

export const StudyPlanView: React.FC<StudyPlanViewProps> = ({
  settings,
  todayReciteCount,
  todayVocabCount,
  onToast,
  onClose,
}) => {
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const [pushing, setPushing] = useState(false);
  const targetUrl = (settings.studyPlanUrl || DEFAULT_STUDY_PLAN_URL).trim() || DEFAULT_STUDY_PLAN_URL;
  const isElectron = Boolean(window.electronAPI);

  const handleReload = () => {
    if (webviewRef.current?.reload) {
      webviewRef.current.reload();
    }
  };

  const handlePushCheckIn = async () => {
    setPushing(true);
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
      if (res.ok) {
        // Refresh embedded page so newly pushed check-in shows up immediately
        window.setTimeout(() => handleReload(), 350);
      }
    } finally {
      setPushing(false);
    }
  };

  return (
    <div className="studyplan-embedded-overlay no-drag">
      <div className="studyplan-embedded-bar drag-region">
        <div className="studyplan-embedded-left no-drag">
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={onClose}
            title="返回 MemFloat 背诵悬浮窗"
          >
            <ArrowLeft size={13} /> 返回背诵
          </button>
          <span className="studyplan-embedded-title">冲刺计划 Pro</span>
        </div>

        <div className="studyplan-embedded-right no-drag">
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={handlePushCheckIn}
            disabled={pushing}
            title="将今日 MemFloat 背诵与背词量同步打卡到冲刺计划"
          >
            {pushing ? <Loader2 size={12} className="spin" /> : <CloudUpload size={12} />}
            {pushing ? '同步中...' : '同步今日打卡'}
          </button>
          <button
            type="button"
            className="icon-btn-sm"
            onClick={handleReload}
            title="刷新冲刺计划页面"
          >
            <RefreshCw size={13} />
          </button>
          {isElectron && (
            <button
              type="button"
              className="icon-btn-sm"
              onClick={() => {
                window.electronAPI?.openStudyPlanWindow(targetUrl);
                onClose();
              }}
              title="弹出为独立窗口"
            >
              <ExternalLink size={13} />
            </button>
          )}
          <button type="button" className="icon-btn-sm" onClick={onClose} title="关闭">
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="studyplan-embedded-frame-wrap">
        {isElectron ? (
          React.createElement('webview', {
            ref: (el: ElectronWebviewElement | null) => {
              webviewRef.current = el;
            },
            src: targetUrl,
            partition: 'persist:study-plan',
            className: 'studyplan-webview',
            allowpopups: 'true',
          })
        ) : (
          <iframe
            src={targetUrl}
            title="冲刺计划 Pro"
            className="studyplan-webview"
          />
        )}
      </div>
    </div>
  );
};
