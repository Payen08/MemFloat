import React, { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  RotateCcw,
  CheckCircle2,
  Sparkles,
  Lightbulb,
  Keyboard,
  BookOpen,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  History,
} from 'lucide-react';
import {
  AppSettings,
  DiffResult,
  MasteryLevel,
  MaterialDocument,
  MaterialUnit,
  ReciteMode,
  ReciteScope,
} from '../types';
import {
  computeReciteDiff,
  extractRecitableChars,
  isRecitableChar,
} from '../services/diffEngine';
import {
  canUseRemoteAi,
  generateInlineAiInsight,
  isLocalPlaceholderText,
} from '../services/aiService';

function renderFormattedText(raw: string): React.ReactNode {
  const cleaned = raw.replace(/^\s*[-*•]\s+/gm, '').replace(/`/g, '');
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function cleanHeading(heading: string): string {
  return heading.replace(/`/g, '').replace(/\*\*/g, '').trim();
}

function renderMappedTypingText(
  raw: string,
  typingInput: string,
  maskStyle: 'chars' | 'stars'
): React.ReactNode {
  const cleaned = raw.replace(/^\s*[-*•]\s+/gm, '').replace(/`/g, '').replace(/\*\*/g, '');
  const typedChars = extractRecitableChars(typingInput);

  let typedCursor = 0;
  const nodes: React.ReactNode[] = [];

  Array.from(cleaned).forEach((ch, idx) => {
    const isCjk = /[\u4e00-\u9fa5]/.test(ch);

    if (isRecitableChar(ch)) {
      if (typedCursor < typedChars.length) {
        const userCh = typedChars[typedCursor++];
        if (maskStyle === 'stars') {
          nodes.push(
            <span key={idx} className="mapped-star-lit">
              {isCjk ? '＊' : '*'}
            </span>
          );
        } else {
          nodes.push(
            <span key={idx} className="mapped-char">
              {userCh}
            </span>
          );
        }
      } else {
        nodes.push(
          <span key={idx} className="mapped-slot">
            {isCjk ? '＊' : '*'}
          </span>
        );
      }
    } else {
      nodes.push(
        <span key={idx} className="mapped-punct">
          {ch}
        </span>
      );
    }
  });

  if (typedCursor < typedChars.length && maskStyle === 'chars') {
    nodes.push(
      <span key="overflow" className="mapped-char">
        {typedChars.slice(typedCursor).join('')}
      </span>
    );
  }

  return nodes;
}

interface ReciteStageProps {
  document: MaterialDocument;
  unit: MaterialUnit;
  unitIndex: number;
  sentenceIndex: number;
  mode: ReciteMode;
  scope: ReciteScope;
  customUnitRange: [number, number] | null;
  fontSize: number;
  settings: AppSettings;
  answerRevealSignal: number;
  showInlineTyping: boolean;
  typingMaskStyle: 'chars' | 'stars';
  onToggleTypingMaskStyle: () => void;
  onUpdateUnit: (updated: MaterialUnit) => void;
  onPrev: () => void;
  onNext: () => void;
  onNextUnit: () => void;
  onSwitchToParagraph: () => void;
  onSetMastery: (m: MasteryLevel) => void;
  onToggleInlineTyping: () => void;
  onTypingSubmit: (userInput: string, diff: DiffResult) => void;
  onSelectSentence: (idx: number) => void;
}

export const ReciteStage: React.FC<ReciteStageProps> = ({
  document,
  unit,
  unitIndex,
  sentenceIndex,
  mode,
  scope,
  customUnitRange,
  fontSize,
  settings,
  answerRevealSignal,
  showInlineTyping,
  typingMaskStyle,
  onToggleTypingMaskStyle,
  onUpdateUnit,
  onPrev,
  onNext,
  onNextUnit,
  onSwitchToParagraph,
  onSetMastery,
  onToggleInlineTyping,
  onTypingSubmit,
  onSelectSentence,
}) => {
  const [showAnswer, setShowAnswer] = useState(false);
  const [isTypingFocused, setIsTypingFocused] = useState(false);
  const [isReciting, setIsReciting] = useState(false);
  const [peekWhileTyping, setPeekWhileTyping] = useState(false);
  const [revealedKeywords, setRevealedKeywords] = useState<Set<number>>(new Set());
  const [typingInput, setTypingInput] = useState('');
  const [ignorePunctuation, setIgnorePunctuation] = useState(true);
  const [submittedDiff, setSubmittedDiff] = useState<DiffResult | null>(null);
  const [activeAiTab, setActiveAiTab] = useState<'mnemonic' | 'expand' | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Reset local interactive state when unit/sentence/mode changes
  useEffect(() => {
    setShowAnswer(false);
    setIsTypingFocused(false);
    setIsReciting(false);
    setPeekWhileTyping(false);
    setRevealedKeywords(new Set());
    setTypingInput('');
    setSubmittedDiff(null);
    setActiveAiTab(null);
  }, [unit.id, sentenceIndex, mode, scope]);

  const isTypingMasked =
    mode !== 'typing' &&
    (isReciting || typingInput.trim().length > 0) &&
    !submittedDiff &&
    !peekWhileTyping;

  const handleOpenAiInsight = async (
    kind: 'mnemonic' | 'expand',
    forceRefresh = false
  ) => {
    if (activeAiTab === kind && !forceRefresh) {
      setActiveAiTab(null);
      return;
    }
    setActiveAiTab(kind);

    const cached = kind === 'expand' ? unit.knowledgeExpand : unit.mnemonic;
    const isOldBrokenMnemonic =
      typeof cached === 'string' &&
      (cached.startsWith('关键词串联：') || cached.startsWith('句首定位词：'));
    const isStaleOfflineCache =
      isOldBrokenMnemonic ||
      (isLocalPlaceholderText(cached) && canUseRemoteAi(settings));
    if (cached && !forceRefresh && !isStaleOfflineCache) return;

    setAiLoading(true);
    try {
      const res = await generateInlineAiInsight(unit, kind, settings);
      if (kind === 'expand') {
        onUpdateUnit({ ...unit, knowledgeExpand: res.text });
      } else {
        onUpdateUnit({ ...unit, mnemonic: res.text });
      }
    } finally {
      setAiLoading(false);
    }
  };

  // Respond to global shortcut "toggleAnswer"
  useEffect(() => {
    if (answerRevealSignal === 0) return;
    if (mode === 'keyword') {
      const kws = unit.keywords;
      if (revealedKeywords.size < kws.length) {
        const next = new Set(revealedKeywords);
        next.add(revealedKeywords.size);
        setRevealedKeywords(next);
      } else {
        setRevealedKeywords(new Set());
      }
    } else {
      setShowAnswer((prev) => !prev);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answerRevealSignal]);

  // Target text according to scope
  const targetText = useMemo(() => {
    if (mode === 'sentence' || scope === 'sentence') {
      return unit.sentences[sentenceIndex] || unit.text;
    }
    if (scope === 'document') {
      return document.units.map((u) => u.text).join('\n\n');
    }
    if (scope === 'custom' && customUnitRange) {
      const [start, end] = customUnitRange;
      return document.units
        .slice(start, end + 1)
        .map((u) => u.text)
        .join('\n\n');
    }
    return unit.text;
  }, [document.units, unit, sentenceIndex, mode, scope, customUnitRange]);

  // Render keyword-masked text
  const renderKeywordMasked = () => {
    const kws = unit.keywords.filter((k) => k.trim().length > 0);
    if (kws.length === 0) {
      return (
        <div>
          <p className="recite-text" style={{ fontSize }}>
            {targetText}
          </p>
          <p className="muted-hint">当前段落暂无关键词，可在内容管理中心使用 AI 整理或手动添加关键词。</p>
        </div>
      );
    }

    // Build regex matching any keyword
    const escaped = kws.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escaped.join('|')})`, 'g');
    const parts = targetText.split(regex);

    let kwOccurIdx = 0;
    return (
      <div className="recite-text" style={{ fontSize }}>
        {parts.map((part, idx) => {
          const matchedKwIndex = kws.indexOf(part);
          if (matchedKwIndex !== -1) {
            const currentSlot = kwOccurIdx++;
            const isRevealed = showAnswer || revealedKeywords.has(currentSlot);
            return (
              <button
                key={idx}
                type="button"
                className={`kw-mask ${isRevealed ? 'revealed' : ''}`}
                onClick={() => {
                  const next = new Set(revealedKeywords);
                  if (next.has(currentSlot)) next.delete(currentSlot);
                  else next.add(currentSlot);
                  setRevealedKeywords(next);
                }}
                title={isRevealed ? '点击重新遮挡' : '点击揭示关键词'}
              >
                {isRevealed ? part : '●'.repeat(Math.min(6, Math.max(2, part.length)))}
              </button>
            );
          }
          return <span key={idx}>{part}</span>;
        })}
      </div>
    );
  };

  const currentTargetKey =
    mode === 'sentence' || scope === 'sentence' ? `sentence:${sentenceIndex}` : 'unit';

  const handleCheckTyping = () => {
    if (!typingInput.trim()) return;
    const diff = computeReciteDiff(targetText, typingInput, ignorePunctuation);
    setSubmittedDiff(diff);
    // Keep only the latest recitation attempt per targetKey (sentence vs paragraph)
    const others = (unit.reciteHistory || []).filter(
      (r) => (r.targetKey || 'unit') !== currentTargetKey
    );
    onUpdateUnit({
      ...unit,
      reciteHistory: [
        {
          input: typingInput.trim(),
          accuracy: diff.accuracy,
          timestamp: Date.now(),
          targetKey: currentTargetKey,
        },
        ...others,
      ],
    });
    onTypingSubmit(typingInput, diff);
  };

  const latestRecord =
    (unit.reciteHistory || []).find((r) => (r.targetKey || 'unit') === currentTargetKey) || null;

  // Paragraph-level summary when finishing the last sentence OR all sentences of a paragraph
  const sentenceSummary = useMemo(() => {
    const isSentenceMode = mode === 'sentence' || scope === 'sentence';
    if (!isSentenceMode || unit.sentences.length < 2) return null;

    const history = unit.reciteHistory || [];
    const items = unit.sentences.map((_, idx) => {
      const rec = history.find((r) => r.targetKey === `sentence:${idx}`);
      return { idx, accuracy: rec ? rec.accuracy : null };
    });
    const completed = items.filter((it) => it.accuracy !== null);
    const isLastSentence = sentenceIndex === unit.sentences.length - 1;
    const allCompleted = completed.length === unit.sentences.length;

    if (!isLastSentence && !allCompleted) return null;
    if (completed.length === 0) return null;

    const avg = Math.round(
      completed.reduce((sum, it) => sum + (it.accuracy || 0), 0) / completed.length
    );
    const firstMissing = items.find((it) => it.accuracy === null);
    const weakest =
      firstMissing ||
      completed.reduce((min, it) =>
        (it.accuracy ?? 100) < (min.accuracy ?? 100) ? it : min
      );
    return { items, completedCount: completed.length, avg, weakest };
  }, [mode, scope, sentenceIndex, unit.sentences, unit.reciteHistory]);

  const handleLoadLatest = () => {
    if (!latestRecord) return;
    setTypingInput(latestRecord.input);
    setSubmittedDiff(computeReciteDiff(targetText, latestRecord.input, ignorePunctuation));
  };

  const renderEmbeddedAiBar = () => {
    const currentContent =
      activeAiTab === 'expand'
        ? unit.knowledgeExpand
        : activeAiTab === 'mnemonic'
        ? unit.mnemonic
        : null;

    return (
      <div className={`ai-companion-wrap ${isTypingMasked ? 'is-hidden-keep-space' : ''}`}>
        <div className="ai-companion-bar">
          <button
            type="button"
            className={`ai-pill-btn ${activeAiTab === 'mnemonic' ? 'active' : ''}`}
            onClick={() => handleOpenAiInsight('mnemonic')}
          >
            <Lightbulb size={12} /> 记忆提示
          </button>
          <button
            type="button"
            className={`ai-pill-btn ${activeAiTab === 'expand' ? 'active' : ''}`}
            onClick={() => handleOpenAiInsight('expand')}
          >
            <BookOpen size={12} /> 知识点扩展
          </button>
        </div>

        {activeAiTab && (
          <div className="ai-insight-strip">
            <Sparkles size={13} className="ai-strip-icon" />
            <div className="ai-strip-text pre-wrap">
              {aiLoading ? 'AI 思考中...' : currentContent || '点击右侧刷新生成'}
            </div>
            <button
              type="button"
              className="icon-btn-sm ai-strip-refresh"
              onClick={() => handleOpenAiInsight(activeAiTab, true)}
              disabled={aiLoading}
              title="重新生成"
            >
              <RefreshCw size={12} className={aiLoading ? 'spin' : ''} />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderInlineTypingBox = () => {
    if (!showInlineTyping) {
      return (
        <div className="inline-typing-collapsed">
          <button type="button" className="ai-pill-btn" onClick={onToggleInlineTyping}>
            <Keyboard size={12} /> 打开复述框
          </button>
        </div>
      );
    }

    return (
      <div className="inline-recite-wrap">
        <div className={`recite-composer ${isTypingFocused ? 'focused' : ''}`}>
          <textarea
            className="recite-composer-input"
            rows={2}
            placeholder="点击此处即隐藏原文开始默写，Cmd/Ctrl + Enter 核对..."
            value={typingInput}
            onMouseDown={() => {
              setIsReciting(true);
              setPeekWhileTyping(false);
            }}
            onFocus={() => {
              setIsTypingFocused(true);
              setIsReciting(true);
              setPeekWhileTyping(false);
            }}
            onBlur={() => setIsTypingFocused(false)}
            onChange={(e) => {
              setTypingInput(e.target.value);
              if (!isReciting) setIsReciting(true);
              if (peekWhileTyping) setPeekWhileTyping(false);
              if (submittedDiff) setSubmittedDiff(null);
            }}
            onKeyDown={(e) => {
              if (peekWhileTyping) setPeekWhileTyping(false);
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleCheckTyping();
              }
            }}
          />

          <div className="recite-composer-bar">
            <div className="composer-left">
              <button
                type="button"
                className="composer-link"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onToggleInlineTyping}
              >
                收起
              </button>
              {(isReciting || typingInput.trim().length > 0) && !submittedDiff && (
                <button
                  type="button"
                  className="composer-link accent"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setPeekWhileTyping((v) => !v)}
                >
                  {peekWhileTyping ? <EyeOff size={12} /> : <Eye size={12} />}
                  {peekWhileTyping ? '继续遮挡' : '偷看'}
                </button>
              )}
              <button
                type="button"
                className="composer-link"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onToggleTypingMaskStyle}
                title="切换默写时上方显示形式：显示输入的字 / 点亮星号"
              >
                {typingMaskStyle === 'chars' ? '映射: 字' : '映射: ＊'}
              </button>
              {latestRecord && (
                <button
                  type="button"
                  className="composer-link"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleLoadLatest}
                  title="查看本段最近一次默写记录"
                >
                  <History size={11} />
                  上次 {latestRecord.accuracy}%
                </button>
              )}
            </div>

            <div className="composer-right">
              {typingInput && (
                <button
                  type="button"
                  className="composer-link"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setTypingInput('');
                    setSubmittedDiff(null);
                    setIsReciting(false);
                    setPeekWhileTyping(false);
                  }}
                >
                  <RotateCcw size={11} /> 清空
                </button>
              )}
              <button
                type="button"
                className="btn-primary-sm composer-submit"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleCheckTyping}
                disabled={!typingInput.trim()}
              >
                <CheckCircle2 size={12} /> 核对
              </button>
            </div>
          </div>
        </div>

        {submittedDiff && (
          <div className="diff-result-box">
            <div className="diff-stats">
              <span className={`diff-score ${submittedDiff.accuracy >= 85 ? 'good' : 'warn'}`}>
                准确率 {submittedDiff.accuracy}%
              </span>
              <span className="diff-badge wrong">错 {submittedDiff.wrongCount}</span>
              <span className="diff-badge missing">漏 {submittedDiff.missingCount}</span>
              <span className="diff-badge extra">多 {submittedDiff.extraCount}</span>
              <div className="diff-nav-btns">
                <button type="button" className="composer-link" onClick={onPrev}>
                  <ChevronLeft size={12} /> 上一条
                </button>
                <button type="button" className="composer-link accent" onClick={onNext}>
                  下一条 <ChevronRight size={12} />
                </button>
              </div>
            </div>
            <div className="diff-tokens" style={{ fontSize: Math.max(13, fontSize - 2) }}>
              {submittedDiff.tokens.map((tok, i) => {
                if (tok.type === 'equal') {
                  return (
                    <span key={i} className="tok-equal">
                      {tok.text}
                    </span>
                  );
                }
                if (tok.type === 'missing') {
                  return (
                    <span key={i} className="tok-missing" title="遗漏内容">
                      [漏:{tok.text}]
                    </span>
                  );
                }
                if (tok.type === 'extra') {
                  return (
                    <span key={i} className="tok-extra" title="多余内容">
                      {tok.text}
                    </span>
                  );
                }
                return (
                  <span key={i} className="tok-wrong" title={`应为：${tok.expected}`}>
                    {tok.text}
                    <small className="tok-fix">→{tok.expected}</small>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {submittedDiff && sentenceSummary && (
          <div className="unit-summary-card">
            <div className="unit-summary-head">
              <span className="unit-summary-title">
                本段逐句汇总（已默 {sentenceSummary.completedCount}/{sentenceSummary.items.length} 句）
              </span>
              <span
                className={`diff-score ${sentenceSummary.avg >= 85 ? 'good' : 'warn'}`}
              >
                均分 {sentenceSummary.avg}%
              </span>
            </div>
            <div className="summary-sentence-pills">
              {sentenceSummary.items.map((it) => (
                <button
                  key={it.idx}
                  type="button"
                  className={`summary-pill ${
                    it.accuracy === null ? 'pending' : it.accuracy >= 85 ? 'good' : 'warn'
                  }`}
                  onClick={() => onSelectSentence(it.idx)}
                  title={`点击跳回第 ${it.idx + 1} 句`}
                >
                  句{it.idx + 1} · {it.accuracy === null ? '未默' : `${it.accuracy}%`}
                </button>
              ))}
            </div>
            <div className="unit-summary-actions">
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => onSelectSentence(sentenceSummary.weakest.idx)}
              >
                {sentenceSummary.weakest.accuracy === null
                  ? `补背句${sentenceSummary.weakest.idx + 1}`
                  : `重背薄弱句 (句${sentenceSummary.weakest.idx + 1})`}
              </button>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={onSwitchToParagraph}
              >
                整段串背
              </button>
              {sentenceSummary.avg >= 85 && (
                <button
                  type="button"
                  className="btn-ghost-sm"
                  onClick={() => onSetMastery('mastered')}
                >
                  标记已掌握
                </button>
              )}
              <button
                type="button"
                className="btn-primary-sm"
                onClick={onNextUnit}
              >
                下一段 <ChevronRight size={12} />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  // 1. 原文背诵
  if (mode === 'original') {
    return (
      <div className="stage-card">
        <div className="stage-header">
          <span className="stage-heading">{cleanHeading(unit.heading)}</span>
          <span className="stage-meta">
            {scope === 'sentence'
              ? `第 ${unitIndex + 1}/${document.units.length} 段 · 第 ${sentenceIndex + 1}/${Math.max(1, unit.sentences.length)} 句`
              : `第 ${unitIndex + 1}/${document.units.length} 段 · ${targetText.length} 字`}
          </span>
        </div>
        <div className={`recite-text pre-wrap ${isTypingMasked ? 'masked-stars' : ''}`} style={{ fontSize }}>
          {isTypingMasked
            ? renderMappedTypingText(targetText, typingInput, typingMaskStyle)
            : renderFormattedText(targetText)}
        </div>
        {renderEmbeddedAiBar()}
        {renderInlineTypingBox()}
      </div>
    );
  }

  // 2. 逐句背诵
  if (mode === 'sentence') {
    const sentences = unit.sentences.length > 0 ? unit.sentences : [unit.text];
    const currentSentence = sentences[sentenceIndex] || sentences[0];
    return (
      <div className="stage-card">
        <div className="stage-header">
          <span className="stage-heading">{cleanHeading(unit.heading)}</span>
          <span className="stage-meta">
            第 {sentenceIndex + 1} / {sentences.length} 句
          </span>
        </div>
        <div className={`sentence-focus ${isTypingMasked ? 'masked-stars' : ''}`} style={{ fontSize: fontSize + 2 }}>
          {isTypingMasked
            ? renderMappedTypingText(currentSentence, typingInput, typingMaskStyle)
            : renderFormattedText(currentSentence)}
        </div>
        {sentences.length > 1 && (
          <div className="sentence-dots">
            {sentences.map((s, idx) => (
              <button
                key={idx}
                className={`sentence-pill ${idx === sentenceIndex ? 'active' : ''}`}
                onClick={() => onSelectSentence(idx)}
                title={s}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        )}
        {renderEmbeddedAiBar()}
        {renderInlineTypingBox()}
      </div>
    );
  }

  // 3. 整段背诵
  if (mode === 'paragraph') {
    return (
      <div className="stage-card">
        <div className="stage-header">
          <span className="stage-heading">{cleanHeading(unit.heading)}</span>
          <span className="stage-meta">
            段落 {unitIndex + 1}/{document.units.length}
          </span>
        </div>
        <div className={`recite-text pre-wrap ${isTypingMasked ? 'masked-stars' : ''}`} style={{ fontSize }}>
          {isTypingMasked
            ? renderMappedTypingText(targetText, typingInput, typingMaskStyle)
            : renderFormattedText(targetText)}
        </div>
        {renderEmbeddedAiBar()}
        {renderInlineTypingBox()}
      </div>
    );
  }

  // 4. 关键词背诵
  if (mode === 'keyword') {
    const totalKws = unit.keywords.length;
    return (
      <div className="stage-card">
        <div className="stage-header">
          <span className="stage-heading">{cleanHeading(unit.heading)}</span>
          <div className="stage-actions-inline">
            <button
              className="btn-ghost-sm"
              onClick={() => {
                if (revealedKeywords.size < totalKws) {
                  const next = new Set(revealedKeywords);
                  next.add(revealedKeywords.size);
                  setRevealedKeywords(next);
                }
              }}
            >
              <Sparkles size={12} /> 逐步提示
            </button>
            <button className="btn-ghost-sm" onClick={() => setShowAnswer((v) => !v)}>
              {showAnswer ? <EyeOff size={12} /> : <Eye size={12} />}
              {showAnswer ? '隐藏' : '全显'}
            </button>
          </div>
        </div>
        {isTypingMasked ? (
          <div className="recite-text pre-wrap masked-stars" style={{ fontSize }}>
            {renderMappedTypingText(targetText, typingInput, typingMaskStyle)}
          </div>
        ) : (
          renderKeywordMasked()
        )}
        {renderInlineTypingBox()}
      </div>
    );
  }

  // 5. 提纲背诵
  if (mode === 'outline') {
    return (
      <div className="stage-card">
        <div className="stage-header">
          <span className="stage-heading">{cleanHeading(unit.heading)}</span>
          <button className="btn-ghost-sm" onClick={() => setShowAnswer((v) => !v)}>
            {showAnswer ? <EyeOff size={12} /> : <Eye size={12} />}
            {showAnswer ? '收起原文' : '查看原文'}
          </button>
        </div>
        <div className="outline-box" style={{ fontSize: Math.max(13, fontSize - 1) }}>
          <div className="outline-title">核心提纲与逻辑框架</div>
          <div className="pre-wrap">{unit.outline || '暂无提纲，可在内容中心自动生成。'}</div>
          {unit.mnemonic && <div className="outline-mnemonic">口诀：{unit.mnemonic}</div>}
        </div>
        {showAnswer && (
          <div className="reveal-panel pre-wrap" style={{ fontSize }}>
            {renderFormattedText(targetText)}
          </div>
        )}
        {renderInlineTypingBox()}
      </div>
    );
  }

  // 6. 全文默背
  if (mode === 'blind') {
    return (
      <div className="stage-card blind-card">
        <div className="blind-title" style={{ fontSize: fontSize + 3 }}>
          {cleanHeading(unit.heading)}
        </div>
        <p className="muted-hint">
          {scope === 'sentence'
            ? `默背第 ${sentenceIndex + 1} 句（共 ${targetText.length} 字）`
            : `请尝试在脑海中或下方复述框完整默背本段（共 ${targetText.length} 字）`}
        </p>
        <button className="btn-primary-sm" onClick={() => setShowAnswer((v) => !v)}>
          {showAnswer ? <EyeOff size={14} /> : <Eye size={14} />}
          {showAnswer ? '隐藏原文' : '查看原文核对'}
        </button>
        {showAnswer && (
          <div className="reveal-panel pre-wrap" style={{ fontSize }}>
            {renderFormattedText(targetText)}
          </div>
        )}
        <div style={{ width: '100%', textAlign: 'left' }}>{renderInlineTypingBox()}</div>
      </div>
    );
  }

  // 7. 打字复述

  return (
    <div className="stage-card typing-stage">
      <div className="stage-header">
        <span className="stage-heading">{unit.heading} · 打字复述</span>
        <div className="stage-actions-inline">
          <label className="inline-check">
            <input
              type="checkbox"
              checked={ignorePunctuation}
              onChange={(e) => setIgnorePunctuation(e.target.checked)}
            />
            忽略标点
          </label>
          <button className="btn-ghost-sm" onClick={() => setShowAnswer((v) => !v)}>
            {showAnswer ? <EyeOff size={12} /> : <Eye size={12} />}
            {showAnswer ? '隐藏原文' : '偷看原文'}
          </button>
        </div>
      </div>

      {showAnswer && (
        <div className="reveal-panel pre-wrap" style={{ fontSize: Math.max(13, fontSize - 1) }}>
          {targetText}
        </div>
      )}

      <textarea
        className="typing-textarea"
        style={{ fontSize: Math.max(13, fontSize - 1) }}
        placeholder="在此输入你背诵的内容，按 Cmd/Ctrl + Enter 快速提交核对..."
        value={typingInput}
        onChange={(e) => setTypingInput(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            handleCheckTyping();
          }
        }}
        rows={4}
      />

      <div className="typing-actions">
        <button className="btn-ghost-sm" onClick={() => { setTypingInput(''); setSubmittedDiff(null); }}>
          <RotateCcw size={12} /> 清空重默
        </button>
        <button className="btn-primary-sm" onClick={handleCheckTyping} disabled={!typingInput.trim()}>
          <CheckCircle2 size={13} /> 提交对比
        </button>
      </div>

      {submittedDiff && (
        <div className="diff-result-box">
          <div className="diff-stats">
            <span className={`diff-score ${submittedDiff.accuracy >= 85 ? 'good' : 'warn'}`}>
              准确率 {submittedDiff.accuracy}%
            </span>
            <span className="diff-badge wrong">错误 {submittedDiff.wrongCount}</span>
            <span className="diff-badge missing">遗漏 {submittedDiff.missingCount}</span>
            <span className="diff-badge extra">多余 {submittedDiff.extraCount}</span>
          </div>
          <div className="diff-tokens" style={{ fontSize: Math.max(13, fontSize - 1) }}>
            {submittedDiff.tokens.map((tok, i) => {
              if (tok.type === 'equal') {
                return (
                  <span key={i} className="tok-equal">
                    {tok.text}
                  </span>
                );
              }
              if (tok.type === 'missing') {
                return (
                  <span key={i} className="tok-missing" title="遗漏内容">
                    [漏:{tok.text}]
                  </span>
                );
              }
              if (tok.type === 'extra') {
                return (
                  <span key={i} className="tok-extra" title="多余内容">
                    {tok.text}
                  </span>
                );
              }
              return (
                <span key={i} className="tok-wrong" title={`应为：${tok.expected}`}>
                  {tok.text}
                  <small className="tok-fix">→{tok.expected}</small>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
