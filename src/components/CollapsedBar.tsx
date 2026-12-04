import React from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Pin, Play, Pause } from 'lucide-react';

interface CollapsedBarProps {
  snippet: string;
  progressLabel: string;
  alwaysOnTop: boolean;
  isAutoPlaying: boolean;
  onPrev: () => void;
  onNext: () => void;
  onExpand: () => void;
  onTogglePin: () => void;
  onToggleAutoPlay: () => void;
}

export const CollapsedBar: React.FC<CollapsedBarProps> = ({
  snippet,
  progressLabel,
  alwaysOnTop,
  isAutoPlaying,
  onPrev,
  onNext,
  onExpand,
  onTogglePin,
  onToggleAutoPlay,
}) => {
  return (
    <div className="collapsed-bar drag-region">
      <div className="collapsed-dot" />
      <div className="collapsed-text" title={snippet} onDoubleClick={onExpand}>
        <span className="collapsed-badge">{progressLabel}</span>
        <span className="collapsed-snippet">{snippet}</span>
      </div>
      <div className="collapsed-actions no-drag">
        <button className="icon-btn-sm" onClick={onPrev} title="上一条">
          <ChevronLeft size={14} />
        </button>
        <button className="icon-btn-sm" onClick={onNext} title="下一条">
          <ChevronRight size={14} />
        </button>
        <button
          className={`icon-btn-sm ${isAutoPlaying ? 'active' : ''}`}
          onClick={onToggleAutoPlay}
          title={isAutoPlaying ? '暂停轮播' : '自动轮播'}
        >
          {isAutoPlaying ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <button
          className={`icon-btn-sm ${alwaysOnTop ? 'active' : ''}`}
          onClick={onTogglePin}
          title={alwaysOnTop ? '取消置顶' : '窗口置顶'}
        >
          <Pin size={13} />
        </button>
        <button className="icon-btn-sm" onClick={onExpand} title="展开悬浮窗">
          <Maximize2 size={13} />
        </button>
      </div>
    </div>
  );
};
