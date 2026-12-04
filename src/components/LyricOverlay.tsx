import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Sun,
  Moon,
  Maximize2,
  AlignJustify,
  Type,
  Minus,
  Plus,
  Volume2,
  Square,
} from 'lucide-react';

function renderLyricText(raw: string): React.ReactNode {
  const cleaned = raw.replace(/^\s*[-*•]\s+/gm, '').replace(/`/g, '');
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

interface LyricOverlayProps {
  text: string;
  heading: string;
  progressLabel: string;
  fontSize: number;
  theme: 'dark' | 'light';
  lyricUnitMode: 'sentence' | 'paragraph';
  isAutoPlaying: boolean;
  isSpeaking: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleAutoPlay: () => void;
  onToggleSpeak: () => void;
  onToggleTheme: () => void;
  onToggleUnitMode: () => void;
  onChangeFontSize: (delta: number) => void;
  onExit: () => void;
}

export const LyricOverlay: React.FC<LyricOverlayProps> = ({
  text,
  heading,
  progressLabel,
  fontSize,
  theme,
  lyricUnitMode,
  isAutoPlaying,
  isSpeaking,
  onPrev,
  onNext,
  onToggleAutoPlay,
  onToggleSpeak,
  onToggleTheme,
  onToggleUnitMode,
  onChangeFontSize,
  onExit,
}) => {
  return (
    <div className={`lyric-root lyric-${theme} drag-region`}>
      {/* 悬停时柔和浮现的 HeroUI 控制胶囊 */}
      <div className="lyric-controls-wrap">
        <div className="lyric-pill no-drag">
          <span className="lyric-meta">
            {progressLabel} · {heading.slice(0, 12)}
          </span>
          <button className="icon-btn-sm" onClick={onPrev} title="上一句/段">
            <ChevronLeft size={14} />
          </button>
          <button
            className={`icon-btn-sm ${isAutoPlaying ? 'active' : ''}`}
            onClick={onToggleAutoPlay}
            title={isAutoPlaying ? '暂停自动轮播' : '自动轮播'}
          >
            {isAutoPlaying ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button className="icon-btn-sm" onClick={onNext} title="下一句/段">
            <ChevronRight size={14} />
          </button>
          <button
            className={`icon-btn-sm ${isSpeaking ? 'active' : ''}`}
            onClick={onToggleSpeak}
            title={isSpeaking ? '停止朗读' : '朗读当前内容'}
          >
            {isSpeaking ? <Square size={11} /> : <Volume2 size={13} />}
          </button>

          <span className="lyric-divider" />

          <button
            className="lyric-mode-chip"
            onClick={onToggleUnitMode}
            title="切换单句 / 整段歌词显示"
          >
            {lyricUnitMode === 'sentence' ? (
              <>
                <Type size={12} /> 逐句
              </>
            ) : (
              <>
                <AlignJustify size={12} /> 整段
              </>
            )}
          </button>

          <button
            className="icon-btn-sm"
            onClick={() => onChangeFontSize(-2)}
            title="缩小字号"
          >
            <Minus size={13} />
          </button>
          <button
            className="icon-btn-sm"
            onClick={() => onChangeFontSize(2)}
            title="放大字号"
          >
            <Plus size={13} />
          </button>

          <button
            className="icon-btn-sm"
            onClick={onToggleTheme}
            title={theme === 'dark' ? '切换深色字（适配浅色壁纸）' : '切换浅色字（适配深色壁纸）'}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>

          <button
            className="icon-btn-sm active"
            onClick={onExit}
            title="退出桌面歌词模式"
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* 屏幕悬浮纯文字区（无底框、无描边、可任意拖动） */}
      <div
        className={`lyric-text ${lyricUnitMode === 'paragraph' ? 'is-paragraph' : ''}`}
        style={{ fontSize: Math.max(12, fontSize) }}
        onDoubleClick={onExit}
      >
        {renderLyricText(text)}
      </div>
    </div>
  );
};
