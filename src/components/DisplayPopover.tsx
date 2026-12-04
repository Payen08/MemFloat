import React from 'react';
import { AppSettings } from '../types';
import { Sun, Moon, Sparkles } from 'lucide-react';

interface DisplayPopoverProps {
  settings: AppSettings;
  onChange: (partial: Partial<AppSettings>) => void;
  onClose: () => void;
}

export const DisplayPopover: React.FC<DisplayPopoverProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const currentStyle = settings.uiStyle || 'heroui';

  return (
    <div className="popover-backdrop" onClick={onClose}>
      <div className="display-popover no-drag" onClick={(e) => e.stopPropagation()}>
        <div className="popover-title">外观与显示</div>

        <div className="popover-row">
          <span>界面风格</span>
          <div className="theme-toggle-group">
            <button
              className={currentStyle === 'heroui' ? 'active' : ''}
              onClick={() => onChange({ uiStyle: 'heroui' })}
            >
              HeroUI
            </button>
            <button
              className={currentStyle === 'swiftui' ? 'active' : ''}
              onClick={() => onChange({ uiStyle: 'swiftui' })}
            >
              SwiftUI
            </button>
          </div>
        </div>

        <div className="popover-row">
          <span>明暗模式</span>
          <div className="theme-toggle-group">
            <button
              className={settings.theme === 'light' ? 'active' : ''}
              onClick={() => onChange({ theme: 'light', bgPreset: 'light' })}
            >
              <Sun size={12} /> 白天
            </button>
            <button
              className={settings.theme === 'dark' ? 'active' : ''}
              onClick={() => onChange({ theme: 'dark', bgPreset: 'dark' })}
            >
              <Moon size={12} /> 暗黑
            </button>
          </div>
        </div>

        <div className="popover-row">
          <span>底框透明度 ({Math.round(settings.opacity * 100)}%)</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.opacity * 100)}
            onChange={(e) => {
              const val = Number(e.target.value) / 100;
              onChange({
                opacity: val,
                bgPreset: val < 0.85 ? 'transparent' : settings.theme,
              });
            }}
          />
        </div>

        <div className="popover-row">
          <span>正文字号 ({settings.fontSize}px)</span>
          <input
            type="range"
            min={12}
            max={28}
            value={settings.fontSize}
            onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
          />
        </div>

        <div className="popover-row">
          <span>自动轮播间隔 ({settings.autoPlayInterval}秒)</span>
          <input
            type="range"
            min={3}
            max={30}
            value={settings.autoPlayInterval}
            onChange={(e) => onChange({ autoPlayInterval: Number(e.target.value) })}
          />
        </div>

        <div className="popover-tip">
          <Sparkles size={12} />
          <span>0% 纯透明 · 中段原生毛玻璃 · 100% 实色底框</span>
        </div>
      </div>
    </div>
  );
};
