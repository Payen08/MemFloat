import React, { useEffect, useState } from 'react';
import { X, Cpu, Sliders, Keyboard, HardDrive, CheckCircle2, AlertCircle, Volume2, RefreshCw } from 'lucide-react';
import { AppSettings } from '../types';
import { fetchLocalAiModels, isLocalAiEndpoint, testAiConnection } from '../services/aiService';
import { NEURAL_VOICE_PRESETS, ttsService, VoiceOption } from '../services/ttsService';

interface SettingsModalProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: () => Promise<void>;
  onResetDemo: () => void;
  onClose: () => void;
}

const PROVIDER_PRESETS = [
  { name: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { name: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { name: '通义千问', url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { name: 'Ollama 本地', url: 'http://localhost:11434/v1', model: 'qwen2.5:7b' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSaveSettings,
  onExportBackup,
  onImportBackup,
  onResetDemo,
  onClose,
}) => {
  const [draft, setDraft] = useState<AppSettings>({ ...settings });
  const isLocalEndpoint = isLocalAiEndpoint(draft.apiBaseUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [localModels, setLocalModels] = useState<string[]>([]);
  const [loadingLocalModels, setLoadingLocalModels] = useState(false);
  const [voices, setVoices] = useState<VoiceOption[]>(() => ttsService.getSystemVoices());

  const refreshLocalModels = async (baseUrl: string) => {
    if (!isLocalAiEndpoint(baseUrl)) {
      setLocalModels([]);
      return;
    }
    setLoadingLocalModels(true);
    try {
      const models = await fetchLocalAiModels(baseUrl);
      setLocalModels(models);
      if (models.length > 0 && !models.includes(draft.model)) {
        setDraft((prev) => (models.includes(prev.model) ? prev : { ...prev, model: models[0] }));
      }
    } finally {
      setLoadingLocalModels(false);
    }
  };

  useEffect(() => {
    if (isLocalEndpoint) {
      refreshLocalModels(draft.apiBaseUrl);
    } else {
      setLocalModels([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.apiBaseUrl]);

  useEffect(() => {
    const loadVoices = () => setVoices(ttsService.getSystemVoices());
    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAiConnection(draft);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    onSaveSettings(draft);
    onClose();
  };

  return (
    <div className="modal-backdrop no-drag" onClick={onClose}>
      <div className="modal-card settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>系统设置</h3>
          <button className="icon-btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="settings-scroll">
          {/* 1. AI 模型配置 */}
          <section className="settings-section">
            <div className="settings-sec-title">
              <Cpu size={15} /> AI 模型配置（兼容 OpenAI 协议）
            </div>
            <div className="preset-chips">
              {PROVIDER_PRESETS.map((p) => (
                <button
                  key={p.name}
                  className="btn-ghost-sm"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      apiBaseUrl: p.url,
                      model: p.model,
                      offlineMode: false,
                    })
                  }
                >
                  {p.name}
                </button>
              ))}
            </div>

            <div className="settings-field">
              <label>API 地址 (Base URL)</label>
              <input
                className="text-input"
                value={draft.apiBaseUrl}
                onChange={(e) => setDraft({ ...draft, apiBaseUrl: e.target.value })}
                placeholder="https://api.openai.com/v1"
              />
            </div>

            <div className="form-row-2">
              <div className="settings-field">
                <label>{isLocalEndpoint ? 'API Key（本地模型可留空）' : 'API Key（仅保存在本地）'}</label>
                <input
                  type="password"
                  className="text-input"
                  value={draft.apiKey}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                  placeholder={isLocalEndpoint ? '本地服务无需填写（可选）' : 'sk-...'}
                />
              </div>
              <div className="settings-field">
                <label className="settings-label-row">
                  <span>模型名称</span>
                  {isLocalEndpoint && (
                    <button
                      type="button"
                      className="composer-link"
                      onClick={() => refreshLocalModels(draft.apiBaseUrl)}
                      disabled={loadingLocalModels}
                      title="重新读取本地已安装的模型列表"
                    >
                      <RefreshCw size={11} className={loadingLocalModels ? 'spin' : ''} />
                      {loadingLocalModels ? '读取中' : '刷新模型'}
                    </button>
                  )}
                </label>
                {isLocalEndpoint && localModels.length > 0 ? (
                  <select
                    className="select-input"
                    value={localModels.includes(draft.model) ? draft.model : localModels[0]}
                    onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                  >
                    {localModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="text-input"
                    value={draft.model}
                    onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                    placeholder="gpt-4o-mini / deepseek-chat"
                  />
                )}
              </div>
            </div>

            <div className="toggle-row" onClick={() => setDraft({ ...draft, offlineMode: !draft.offlineMode })}>
              <div className="toggle-row-text">
                <span className="toggle-row-title">禁用 AI 模型（纯规则引擎）</span>
                <span className="toggle-row-desc">开启后不调用任何 AI（含本地 Ollama），仅使用内置对比与关键词提取</span>
              </div>
              <button
                type="button"
                className={`ios-switch ${draft.offlineMode ? 'on' : ''}`}
                aria-checked={draft.offlineMode}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="settings-inline-bar">
              <span className="muted-hint">支持任意 OpenAI 兼容接口（含本地 Ollama）</span>
              <button className="btn-ghost-sm" onClick={handleTest} disabled={testing}>
                {testing ? '测试中...' : '测试连接'}
              </button>
            </div>

            {testResult && (
              <div className={`test-banner ${testResult.ok ? 'ok' : 'err'}`}>
                {testResult.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                <span>{testResult.message}</span>
              </div>
            )}
          </section>

          {/* 2. 带背偏好 */}
          <section className="settings-section">
            <div className="settings-sec-title">
              <Sliders size={15} /> AI 带背偏好
            </div>
            <div className="form-row-3">
              <div className="settings-field">
                <label>带背节奏</label>
                <select
                  className="select-input"
                  value={draft.pace}
                  onChange={(e) =>
                    setDraft({ ...draft, pace: e.target.value as AppSettings['pace'] })
                  }
                >
                  <option value="gentle">温和循序</option>
                  <option value="standard">标准高效</option>
                  <option value="intensive">高强度冲刺</option>
                </select>
              </div>
              <div className="settings-field">
                <label>提示程度</label>
                <select
                  className="select-input"
                  value={draft.hintLevel}
                  onChange={(e) =>
                    setDraft({ ...draft, hintLevel: e.target.value as AppSettings['hintLevel'] })
                  }
                >
                  <option value="minimal">极简提示</option>
                  <option value="progressive">渐进分级</option>
                  <option value="generous">充分引导</option>
                </select>
              </div>
              <div className="settings-field">
                <label>默认评估标准</label>
                <select
                  className="select-input"
                  value={draft.evaluationStandard}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      evaluationStandard: e.target.value as AppSettings['evaluationStandard'],
                    })
                  }
                >
                  <option value="strict">严格原文背诵</option>
                  <option value="semantic">核心观点正确</option>
                </select>
              </div>
            </div>
          </section>

          {/* 3. 语音朗读 (TTS / VoiceStudio) */}
          <section className="settings-section">
            <div className="settings-sec-title">
              <Volume2 size={15} /> 语音朗读（系统语音 / VoiceStudio &amp; OpenAI TTS）
            </div>

            <div className="form-row-2">
              <div className="settings-field">
                <label>朗读引擎</label>
                <select
                  className="select-input"
                  value={draft.ttsProvider || 'neural'}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      ttsProvider: e.target.value as AppSettings['ttsProvider'],
                    })
                  }
                >
                  <option value="neural">微软神经网络超拟真语音（免费 · 推荐）</option>
                  <option value="system">系统本地语音（纯离线）</option>
                  <option value="api">AI / VoiceStudio 自定义接口</option>
                </select>
              </div>
              <div className="settings-field">
                <label>朗读语速 ({(draft.ttsRate || 1).toFixed(2)}x)</label>
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.05}
                  value={draft.ttsRate || 1}
                  onChange={(e) => setDraft({ ...draft, ttsRate: Number(e.target.value) })}
                />
              </div>
            </div>

            {(draft.ttsProvider || 'neural') === 'neural' ? (
              <div className="settings-field">
                <label>神经网络超拟真音色</label>
                <select
                  className="select-input"
                  value={draft.ttsNeuralVoice || 'zh-CN-XiaoxiaoNeural'}
                  onChange={(e) => setDraft({ ...draft, ttsNeuralVoice: e.target.value })}
                >
                  {NEURAL_VOICE_PRESETS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (draft.ttsProvider || 'neural') === 'system' ? (
              <div className="settings-field">
                <label>系统音色</label>
                <select
                  className="select-input"
                  value={draft.ttsVoice || ''}
                  onChange={(e) => setDraft({ ...draft, ttsVoice: e.target.value })}
                >
                  <option value="">自动选择中文普通话语音</option>
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="settings-field">
                  <label>TTS 接口地址（支持 VoiceStudio 本地服务或 OpenAI /v1/audio/speech）</label>
                  <input
                    className="text-input"
                    value={draft.ttsApiUrl || ''}
                    onChange={(e) => setDraft({ ...draft, ttsApiUrl: e.target.value })}
                    placeholder="http://localhost:8000/v1/audio/speech 或 https://api.openai.com/v1/audio/speech"
                  />
                </div>
                <div className="form-row-3">
                  <div className="settings-field">
                    <label>模型名称</label>
                    <input
                      className="text-input-sm"
                      value={draft.ttsModel || 'tts-1'}
                      onChange={(e) => setDraft({ ...draft, ttsModel: e.target.value })}
                    />
                  </div>
                  <div className="settings-field">
                    <label>音色 ID (Voice)</label>
                    <input
                      className="text-input-sm"
                      value={draft.ttsApiVoice || 'nova'}
                      onChange={(e) => setDraft({ ...draft, ttsApiVoice: e.target.value })}
                    />
                  </div>
                  <div className="settings-field">
                    <label>TTS API Key（留空复用 AI Key）</label>
                    <input
                      type="password"
                      className="text-input-sm"
                      value={draft.ttsApiKey || ''}
                      onChange={(e) => setDraft({ ...draft, ttsApiKey: e.target.value })}
                      placeholder="可选"
                    />
                  </div>
                </div>
              </>
            )}

            <div
              className="toggle-row"
              onClick={() =>
                setDraft({
                  ...draft,
                  ttsLoop: !draft.ttsLoop,
                  ttsAutoNext: !draft.ttsLoop ? false : draft.ttsAutoNext,
                })
              }
            >
              <div className="toggle-row-text">
                <span className="toggle-row-title">单句 / 单段循环朗读</span>
                <span className="toggle-row-desc">反复循环朗读当前内容，直到手动停止</span>
              </div>
              <button
                type="button"
                className={`ios-switch ${draft.ttsLoop ? 'on' : ''}`}
                aria-checked={draft.ttsLoop}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div
              className="toggle-row"
              onClick={() =>
                setDraft({
                  ...draft,
                  ttsAutoNext: !draft.ttsAutoNext,
                  ttsLoop: !draft.ttsAutoNext ? false : draft.ttsLoop,
                })
              }
            >
              <div className="toggle-row-text">
                <span className="toggle-row-title">朗读完自动连读下一句 / 段</span>
                <span className="toggle-row-desc">适合“听背磨耳朵”场景，自动顺序播报</span>
              </div>
              <button
                type="button"
                className={`ios-switch ${draft.ttsAutoNext ? 'on' : ''}`}
                aria-checked={draft.ttsAutoNext}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="settings-field">
              <label>听背主动回忆停顿（先读标题 → 停顿思考 → 读正文）</label>
              <select
                className="select-input"
                value={draft.ttsRecallPauseSeconds || 0}
                onChange={(e) =>
                  setDraft({ ...draft, ttsRecallPauseSeconds: Number(e.target.value) })
                }
              >
                <option value={0}>关闭（直接朗读正文）</option>
                <option value={3}>停顿 3 秒（快节奏回忆）</option>
                <option value={5}>停顿 5 秒（标准主动回忆 · 推荐）</option>
                <option value={8}>停顿 8 秒（深度完整复述）</option>
              </select>
            </div>

            <div className="settings-inline-bar">
              <span className="muted-hint">可立即试听当前朗读配置</span>
              <button
                className="btn-ghost-sm"
                onClick={() =>
                  ttsService.speak('不以物喜，不以己悲，先天下之忧而忧，后天下之乐而乐。', draft)
                }
              >
                <Volume2 size={13} /> 试听效果
              </button>
            </div>
          </section>

          {/* 4. 启动与全局快捷键 */}
          <section className="settings-section">
            <div className="settings-sec-title">
              <Keyboard size={15} /> 启动与全局快捷键
            </div>
            <p className="muted-hint">
              窗口内快捷操作：Cmd/Ctrl + ←/→ 切条 · Space 偷看/隐藏 · Cmd/Ctrl + L 朗读 · 1/2/3 标掌握度
            </p>
            <div>
              <div
                className="toggle-row"
                onClick={() => setDraft({ ...draft, autoLaunch: !draft.autoLaunch })}
              >
                <div className="toggle-row-text">
                  <span className="toggle-row-title">开机自动启动</span>
                  <span className="toggle-row-desc">登录电脑后自动在后台启动 MemFloat</span>
                </div>
                <button
                  type="button"
                  className={`ios-switch ${draft.autoLaunch ? 'on' : ''}`}
                  aria-checked={draft.autoLaunch}
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>
              <div
                className="toggle-row"
                onClick={() =>
                  setDraft({ ...draft, restoreLastSession: !draft.restoreLastSession })
                }
              >
                <div className="toggle-row-text">
                  <span className="toggle-row-title">自动恢复上次背诵进度</span>
                  <span className="toggle-row-desc">启动时直接回到上次停留的资料与段落</span>
                </div>
                <button
                  type="button"
                  className={`ios-switch ${draft.restoreLastSession ? 'on' : ''}`}
                  aria-checked={draft.restoreLastSession}
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>
            </div>

            <div className="form-row-2">
              <div className="settings-field">
                <label>呼出 / 隐藏悬浮窗</label>
                <input
                  className="text-input-sm"
                  value={draft.shortcuts.toggleWindow}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      shortcuts: { ...draft.shortcuts, toggleWindow: e.target.value },
                    })
                  }
                />
              </div>
              <div className="settings-field">
                <label>查看 / 隐藏答案</label>
                <input
                  className="text-input-sm"
                  value={draft.shortcuts.toggleAnswer}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      shortcuts: { ...draft.shortcuts, toggleAnswer: e.target.value },
                    })
                  }
                />
              </div>
              <div className="settings-field">
                <label>上一句 / 上一段</label>
                <input
                  className="text-input-sm"
                  value={draft.shortcuts.prevItem}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      shortcuts: { ...draft.shortcuts, prevItem: e.target.value },
                    })
                  }
                />
              </div>
              <div className="settings-field">
                <label>下一句 / 下一段</label>
                <input
                  className="text-input-sm"
                  value={draft.shortcuts.nextItem}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      shortcuts: { ...draft.shortcuts, nextItem: e.target.value },
                    })
                  }
                />
              </div>
            </div>
          </section>

          {/* 4. 本地存储与备份 */}
          <section className="settings-section">
            <div className="settings-sec-title">
              <HardDrive size={15} /> 本地存储与数据备份
            </div>
            <p className="muted-hint">
              所有资料、任务、学习记录和 API Key 均存储在本地，无需注册登录。
            </p>
            <div className="backup-actions">
              <button className="btn-ghost-sm" onClick={onExportBackup}>
                导出 JSON 备份
              </button>
              <button className="btn-ghost-sm" onClick={onImportBackup}>
                从备份恢复
              </button>
              <button className="btn-ghost-sm danger" onClick={onResetDemo}>
                恢复初始示例资料
              </button>
            </div>
          </section>
        </div>

        <div className="modal-footer">
          <button className="btn-ghost" onClick={onClose}>
            取消
          </button>
          <button className="btn-primary" onClick={handleSave}>
            保存并应用设置
          </button>
        </div>
      </div>
    </div>
  );
};
