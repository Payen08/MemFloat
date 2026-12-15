import React, { useMemo, useState } from 'react';
import { RefreshCw, Sparkles, Clock } from 'lucide-react';
import { VocabProgress } from '../types';
import {
  buildEbbinghausSummary,
  buildSevenDayForecast,
  computeRetentionPercent,
  EBBINGHAUS_STAGES,
  formatTimeUntil,
} from '../services/ebbinghaus';

interface EbbinghausChartProps {
  progressMap: Record<string, VocabProgress>;
  currentWord?: string;
  onStartDueReview?: () => void;
}

// 经典艾宾浩斯自然遗忘曲线坐标点（横轴采用非线性视觉刻度以清晰呈现 5m -> 30d）
const AXIS_NODES = [
  { x: 0.0, label: '0', naturalY: 100, stageIdx: -1 },
  { x: 0.1, label: '5m', naturalY: 74, stageIdx: 0 },
  { x: 0.21, label: '30m', naturalY: 56, stageIdx: 1 },
  { x: 0.34, label: '12h', naturalY: 38, stageIdx: 2 },
  { x: 0.47, label: '1d', naturalY: 33, stageIdx: 3 },
  { x: 0.59, label: '2d', naturalY: 28, stageIdx: 4 },
  { x: 0.71, label: '4d', naturalY: 26, stageIdx: 5 },
  { x: 0.82, label: '7d', naturalY: 25, stageIdx: 6 },
  { x: 0.91, label: '15d', naturalY: 23, stageIdx: 7 },
  { x: 1.0, label: '30d', naturalY: 21, stageIdx: 8 },
];

export const EbbinghausChart: React.FC<EbbinghausChartProps> = ({
  progressMap,
  currentWord,
  onStartDueReview,
}) => {
  const [hoveredStage, setHoveredStage] = useState<number | null>(null);
  const now = Date.now();

  const summary = useMemo(() => buildEbbinghausSummary(progressMap, now), [progressMap, now]);
  const forecast = useMemo(() => buildSevenDayForecast(progressMap, now), [progressMap, now]);
  const maxForecast = Math.max(1, ...forecast.map((d) => d.count));

  const currentProg = currentWord ? progressMap[currentWord.toLowerCase()] : undefined;
  const currentRetention = currentProg ? computeRetentionPercent(currentProg, now) : null;

  // SVG coordinate system
  const W = 540;
  const H = 196;
  const padL = 34;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (normX: number) => padL + normX * plotW;
  const toY = (pct: number) => padT + ((100 - pct) / 100) * plotH;

  // 1. Natural forgetting curve smooth path (red dashed)
  const naturalPath = useMemo(() => {
    const pts = AXIS_NODES.map((n) => ({ x: toX(n.x), y: toY(n.naturalY) }));
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const cx1 = prev.x + (cur.x - prev.x) * 0.45;
      const cy1 = prev.y;
      const cx2 = prev.x + (cur.x - prev.x) * 0.55;
      const cy2 = cur.y;
      d += ` C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
    }
    return d;
  }, []);

  // 2. Spaced-repetition sawtooth consolidation curve (accent solid + soft fill)
  // After each review, the decay floor rises (74 -> 78 -> 82 -> 86 -> 89 -> 92 -> 94 -> 96)
  const { reviewPath, reviewAreaPath, reviewPeaks } = useMemo(() => {
    const decayFloors = [74, 78, 82, 85, 88, 90, 92, 94, 95];
    const peaks: Array<{ x: number; y: number; stageIdx: number; label: string }> = [];
    let d = `M ${toX(0).toFixed(1)} ${toY(100).toFixed(1)}`;

    for (let i = 1; i < AXIS_NODES.length; i++) {
      const prevX = toX(AXIS_NODES[i - 1].x);
      const curX = toX(AXIS_NODES[i].x);
      const floorY = toY(decayFloors[i - 1] ?? 92);
      const peakY = toY(100);
      const midX = prevX + (curX - prevX) * 0.42;

      // Smooth exponential-like drop to the review threshold
      d += ` Q ${midX.toFixed(1)} ${(floorY + (peakY - floorY) * 0.18).toFixed(1)}, ${(curX - 2).toFixed(1)} ${floorY.toFixed(1)}`;
      // Review boost back up to 100%
      d += ` L ${curX.toFixed(1)} ${peakY.toFixed(1)}`;
      peaks.push({
        x: curX,
        y: peakY,
        stageIdx: AXIS_NODES[i].stageIdx,
        label: AXIS_NODES[i].label,
      });
    }

    const area = `${d} L ${toX(1).toFixed(1)} ${toY(0).toFixed(1)} L ${toX(0).toFixed(1)} ${toY(0).toFixed(1)} Z`;
    return { reviewPath: d, reviewAreaPath: area, reviewPeaks: peaks };
  }, []);

  // Live marker for current word
  const liveMarker = useMemo(() => {
    if (!currentProg || currentRetention === null) return null;
    const node = AXIS_NODES.find((n) => n.stageIdx === currentProg.stage) || AXIS_NODES[1];
    return {
      x: toX(node.x),
      y: toY(currentRetention),
      stageLabel: EBBINGHAUS_STAGES[currentProg.stage]?.label || '5分钟',
      retention: currentRetention,
      nextLabel: formatTimeUntil(currentProg.nextReviewAt, now),
    };
  }, [currentProg, currentRetention, now]);

  return (
    <div className="ebbinghaus-wrap">
      {/* Top KPI summary row */}
      <div className="ebb-kpi-grid">
        <div className="ebb-kpi-card">
          <span className="ebb-kpi-val accent">{summary.totalStudied}</span>
          <span className="ebb-kpi-label">已学单词</span>
        </div>
        <div className="ebb-kpi-card">
          <span className={`ebb-kpi-val ${summary.dueCount > 0 ? 'amber' : 'green'}`}>
            {summary.dueCount}
          </span>
          <span className="ebb-kpi-label">待复习</span>
        </div>
        <div className="ebb-kpi-card">
          <span className="ebb-kpi-val green">{summary.longTermCount}</span>
          <span className="ebb-kpi-label">长期记忆</span>
        </div>
        <div className="ebb-kpi-card">
          <span className="ebb-kpi-val">
            {summary.totalStudied > 0 ? `${summary.avgRetention}%` : '--'}
          </span>
          <span className="ebb-kpi-label">平均留存率</span>
        </div>
      </div>

      {/* Interactive Ebbinghaus Forgetting & Consolidation Curve SVG */}
      <div className="ebb-chart-card">
        <div className="ebb-chart-head">
          <div className="ebb-chart-title">
            <Sparkles size={13} />
            <span>艾宾浩斯遗忘与复习巩固曲线</span>
          </div>
          <div className="ebb-legend">
            <span className="ebb-legend-item">
              <i className="ebb-dot accent" /> 科学复习曲线
            </span>
            <span className="ebb-legend-item">
              <i className="ebb-dot danger dashed" /> 自然遗忘曲线
            </span>
          </div>
        </div>

        <svg className="ebb-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="艾宾浩斯记忆曲线图">
          <defs>
            <linearGradient id="ebbAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines */}
          {[100, 75, 50, 25, 0].map((pct) => (
            <g key={pct}>
              <line
                x1={padL}
                y1={toY(pct)}
                x2={W - padR}
                y2={toY(pct)}
                className="ebb-grid-line"
              />
              <text x={padL - 6} y={toY(pct) + 3.5} textAnchor="end" className="ebb-axis-text">
                {pct}%
              </text>
            </g>
          ))}

          {/* X-axis labels */}
          {AXIS_NODES.map((n) => (
            <text
              key={n.label}
              x={toX(n.x)}
              y={H - 7}
              textAnchor="middle"
              className={`ebb-axis-text ${hoveredStage === n.stageIdx ? 'active' : ''}`}
            >
              {n.label}
            </text>
          ))}

          {/* Spaced repetition area & curve */}
          <path d={reviewAreaPath} fill="url(#ebbAreaGrad)" />
          <path d={reviewPath} fill="none" className="ebb-line-review" />

          {/* Natural forgetting curve */}
          <path d={naturalPath} fill="none" className="ebb-line-natural" />

          {/* Review checkpoint nodes */}
          {reviewPeaks.map((pk) => {
            const count = summary.stageCounts[pk.stageIdx] || 0;
            const isHovered = hoveredStage === pk.stageIdx;
            return (
              <g
                key={pk.stageIdx}
                className="ebb-node-group"
                onMouseEnter={() => setHoveredStage(pk.stageIdx)}
                onMouseLeave={() => setHoveredStage(null)}
              >
                <circle
                  cx={pk.x}
                  cy={pk.y}
                  r={isHovered ? 6 : count > 0 ? 4.5 : 3}
                  className={`ebb-node-dot ${count > 0 ? 'has-words' : ''}`}
                />
                {count > 0 && (
                  <text x={pk.x} y={pk.y - 7} textAnchor="middle" className="ebb-node-count">
                    {count}
                  </text>
                )}
              </g>
            );
          })}

          {/* Current word live retention marker */}
          {liveMarker && (
            <g>
              <line
                x1={liveMarker.x}
                y1={liveMarker.y}
                x2={liveMarker.x}
                y2={toY(0)}
                className="ebb-live-guide"
              />
              <circle cx={liveMarker.x} cy={liveMarker.y} r={8} className="ebb-live-halo" />
              <circle cx={liveMarker.x} cy={liveMarker.y} r={4} className="ebb-live-dot" />
            </g>
          )}
        </svg>

        {/* Contextual status footer inside chart card */}
        <div className="ebb-chart-foot">
          {hoveredStage !== null ? (
            <span>
              节点 <strong>{EBBINGHAUS_STAGES[hoveredStage]?.label}</strong>：当前有{' '}
              <strong>{summary.stageCounts[hoveredStage] || 0}</strong> 个单词处于该巩固阶段
            </span>
          ) : liveMarker && currentWord ? (
            <span>
              当前词 <strong>{currentWord}</strong> · 阶段 {liveMarker.stageLabel} · 实时留存{' '}
              <strong>{liveMarker.retention}%</strong>（{liveMarker.nextLabel}）
            </span>
          ) : (
            <span>
              悬停曲线上的复习节点可查看各阶段词数 · 短期 {summary.shortTermCount} / 中期{' '}
              {summary.midTermCount} / 长期 {summary.longTermCount}
            </span>
          )}
        </div>
      </div>

      {/* 7-Day Review Workload Forecast */}
      <div className="ebb-forecast-card">
        <div className="ebb-chart-head">
          <div className="ebb-chart-title">
            <Clock size={13} />
            <span>未来 7 天复习计划</span>
          </div>
          {summary.dueCount > 0 && onStartDueReview && (
            <button type="button" className="btn-primary-sm" onClick={onStartDueReview}>
              <RefreshCw size={11} /> 立即复习 ({summary.dueCount})
            </button>
          )}
        </div>
        <div className="ebb-bars">
          {forecast.map((d) => {
            const pct = d.count === 0 ? 6 : Math.max(14, Math.round((d.count / maxForecast) * 100));
            return (
              <div key={d.dayOffset} className="ebb-bar-col">
                <span className="ebb-bar-num">{d.count > 0 ? d.count : ''}</span>
                <div className="ebb-bar-track">
                  <div
                    className={`ebb-bar-fill ${d.dayOffset === 0 && d.count > 0 ? 'due' : ''}`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className="ebb-bar-label">{d.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
