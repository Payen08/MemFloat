import React, { useEffect, useState } from 'react';
import {
  Bot,
  Sparkles,
  Send,
  Lightbulb,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  AiEvaluationResult,
  AppSettings,
  EvaluationStandard,
  MasteryLevel,
  MaterialUnit,
} from '../types';
import {
  evaluateRecitation,
  generateTutorQuestion,
  getProgressiveHint,
  organizeUnitWithAi,
} from '../services/aiService';

interface AiTutorViewProps {
  unit: MaterialUnit;
  settings: AppSettings;
  fontSize: number;
  onUpdateUnit: (updated: MaterialUnit) => void;
  onEvaluationComplete: (userInput: string, result: AiEvaluationResult) => void;
  onSetMastery: (mastery: MasteryLevel) => void;
}

type TutorStep = 'understand' | 'guided' | 'recall';

export const AiTutorView: React.FC<AiTutorViewProps> = ({
  unit,
  settings,
  fontSize,
  onUpdateUnit,
  onEvaluationComplete,
  onSetMastery,
}) => {
  const [step, setStep] = useState<TutorStep>('understand');
  const [question, setQuestion] = useState<string>('');
  const [loadingQuestion, setLoadingQuestion] = useState(false);
  const [loadingOrganize, setLoadingOrganize] = useState(false);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [userInput, setUserInput] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<AiEvaluationResult | null>(null);
  const [standard, setStandard] = useState<EvaluationStandard>(settings.evaluationStandard);

  useEffect(() => {
    setStep('understand');
    setHintLevel(0);
    setUserInput('');
    setEvaluation(null);
    setStandard(settings.evaluationStandard);
  }, [unit.id, settings.evaluationStandard]);

  useEffect(() => {
    let active = true;
    setLoadingQuestion(true);
    generateTutorQuestion(unit, step, settings)
      .then((q) => {
        if (active) setQuestion(q);
      })
      .finally(() => {
        if (active) setLoadingQuestion(false);
      });
    return () => {
      active = false;
    };
  }, [unit.id, step, settings]);

  const handleOrganize = async () => {
    setLoadingOrganize(true);
    try {
      const res = await organizeUnitWithAi(unit, settings);
      onUpdateUnit({
        ...unit,
        keywords: res.keywords,
        outline: res.outline,
        mnemonic: res.mnemonic,
        explanation: res.explanation,
      });
    } finally {
      setLoadingOrganize(false);
    }
  };

  const handleSubmit = async () => {
    if (!userInput.trim()) return;
    setEvaluating(true);
    try {
      const res = await evaluateRecitation(unit, userInput, standard, settings);
      setEvaluation(res);
      onEvaluationComplete(userInput, res);
    } finally {
      setEvaluating(false);
    }
  };

  const handleNextHint = () => {
    setHintLevel((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : 4));
  };

  const currentHint = hintLevel > 0 ? getProgressiveHint(unit, hintLevel) : null;
  const isOffline = settings.offlineMode || !settings.apiKey.trim();

  return (
    <div className="ai-tutor-container">
      {/* 渐进式带背流程条 */}
      <div className="tutor-stepper">
        <button
          className={`step-pill ${step === 'understand' ? 'active' : ''}`}
          onClick={() => setStep('understand')}
        >
          1. 理解与口诀
        </button>
        <button
          className={`step-pill ${step === 'guided' ? 'active' : ''}`}
          onClick={() => setStep('guided')}
        >
          2. 引导复述
        </button>
        <button
          className={`step-pill ${step === 'recall' ? 'active' : ''}`}
          onClick={() => setStep('recall')}
        >
          3. 独立默背
        </button>
        <span className={`ai-mode-badge ${isOffline ? 'offline' : 'online'}`}>
          {isOffline ? '本地离线引擎' : settings.model}
        </span>
      </div>

      {/* 内容理解与记忆辅助卡片（第1步默认展开） */}
      {step === 'understand' && (
        <div className="tutor-card understand-card">
          <div className="tutor-card-head">
            <span className="tutor-card-title">
              <Lightbulb size={14} /> 理解与记忆辅助
            </span>
            <button
              className="btn-ghost-sm"
              onClick={handleOrganize}
              disabled={loadingOrganize}
            >
              <RefreshCw size={12} className={loadingOrganize ? 'spin' : ''} />
              {loadingOrganize ? '整理中...' : 'AI 深度解析'}
            </button>
          </div>
          <p className="tutor-explain" style={{ fontSize: Math.max(13, fontSize - 1) }}>
            {unit.explanation || '点击「AI 深度解析」可自动生成通俗理解、核心关键词与记忆口诀。'}
          </p>
          {unit.mnemonic && <div className="mnemonic-inline">记忆口诀：{unit.mnemonic}</div>}
          <div className="kw-tag-row">
            {unit.keywords.map((k, i) => (
              <span key={i} className="kw-chip">
                {k}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* AI 导师主动提问气泡 */}
      <div className="tutor-bubble">
        <div className="tutor-avatar">
          <Bot size={15} />
        </div>
        <div className="tutor-bubble-body" style={{ fontSize: Math.max(13, fontSize - 1) }}>
          <div className="tutor-bubble-label">AI 背诵导师</div>
          <div>{loadingQuestion ? '正在生成引导提问...' : question}</div>
        </div>
      </div>

      {/* 分级提示区域 */}
      <div className="hint-bar">
        <button className="btn-ghost-sm" onClick={handleNextHint} disabled={hintLevel >= 4}>
          <Sparkles size={12} />
          {hintLevel === 0
            ? '获取分级提示 (1/4)'
            : hintLevel < 4
            ? `更进一步提示 (${hintLevel + 1}/4)`
            : '已显示完整原文'}
        </button>
        {hintLevel > 0 && (
          <button className="btn-ghost-sm" onClick={() => setHintLevel(0)}>
            收起提示
          </button>
        )}
        <div className="standard-switch">
          <button
            className={standard === 'strict' ? 'active' : ''}
            onClick={() => setStandard('strict')}
          >
            严格原文
          </button>
          <button
            className={standard === 'semantic' ? 'active' : ''}
            onClick={() => setStandard('semantic')}
          >
            核心观点
          </button>
        </div>
      </div>

      {currentHint && (
        <div className="hint-box pre-wrap">
          <div className="hint-box-label">{currentHint.label}</div>
          <div>{currentHint.content}</div>
        </div>
      )}

      {/* 用户打字复述输入 */}
      <div className="tutor-input-row">
        <textarea
          className="typing-textarea"
          rows={3}
          placeholder="输入你的复述内容，AI 将按所选标准进行语义/原文评估（Cmd/Ctrl + Enter 提交）..."
          value={userInput}
          onChange={(e) => setUserInput(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />
        <button
          className="btn-primary-sm tutor-send-btn"
          onClick={handleSubmit}
          disabled={evaluating || !userInput.trim()}
        >
          <Send size={13} />
          {evaluating ? '评估中...' : '提交评估'}
        </button>
      </div>

      {/* 评估反馈与针对性强化 */}
      {evaluation && (
        <div className={`eval-card ${evaluation.passed ? 'passed' : 'needs-work'}`}>
          <div className="eval-head">
            <span className="eval-score">
              {evaluation.passed ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              得分 {evaluation.score} · {evaluation.passed ? '通过' : '需强化'}
            </span>
            <span className="eval-meta">
              {evaluation.standard === 'strict' ? '严格原文标准' : '核心观点标准'}
            </span>
          </div>
          <p className="eval-feedback">{evaluation.feedback}</p>
          {evaluation.missingPoints.length > 0 && (
            <div className="eval-list">
              <strong>遗漏点：</strong>
              {evaluation.missingPoints.join('；')}
            </div>
          )}
          {evaluation.wrongPoints.length > 0 && (
            <div className="eval-list">
              <strong>偏差：</strong>
              {evaluation.wrongPoints.join('；')}
            </div>
          )}
          <div className="eval-next">
            <span>建议：{evaluation.nextSuggestion}</span>
            <div className="eval-quick-btns">
              {evaluation.passed ? (
                <button className="btn-primary-sm" onClick={() => onSetMastery('mastered')}>
                  标记已掌握
                </button>
              ) : (
                <button
                  className="btn-ghost-sm"
                  onClick={() => {
                    setUserInput('');
                    setEvaluation(null);
                    setHintLevel(1);
                  }}
                >
                  再背一次
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
