import { AppSettings } from '../types';

export interface VoiceOption {
  id: string;
  name: string;
  lang: string;
}

export const NEURAL_VOICE_PRESETS: VoiceOption[] = [
  { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 · 温暖自然女声（中英自动切纯正美音 · 推荐）', lang: 'zh-CN' },
  { id: 'zh-CN-YunxiNeural', name: '云希 · 阳光清晰男声（中英自动切纯正美音）', lang: 'zh-CN' },
  { id: 'zh-CN-YunyangNeural', name: '云扬 · 专业播音男声（古文/考公）', lang: 'zh-CN' },
  { id: 'zh-CN-XiaoyiNeural', name: '晓伊 · 柔和轻快女声', lang: 'zh-CN' },
  { id: 'zh-CN-YunjianNeural', name: '云健 · 沉稳磁性男声', lang: 'zh-CN' },
  { id: 'en-US-AvaMultilingualNeural', name: 'Ava · 中英双语母语女声（纯正美音）', lang: 'en-US' },
  { id: 'en-US-EmmaMultilingualNeural', name: 'Emma · 中英双语知性女声（纯正美音）', lang: 'en-US' },
  { id: 'en-US-AndrewMultilingualNeural', name: 'Andrew · 中英双语播音男声（纯正美音）', lang: 'en-US' },
  { id: 'en-US-BrianMultilingualNeural', name: 'Brian · 中英双语沉稳男声（纯正美音）', lang: 'en-US' },
  { id: 'en-US-AriaNeural', name: 'Aria · 自然美式英语女声', lang: 'en-US' },
];

const ROBOTIC_VOICES_RE = /eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i;

/**
 * Strip Markdown syntax so TTS reads clean natural prose instead of formatting symbols.
 */
export function stripMarkdownForSpeech(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n');

  // Remove HTML comments
  text = text.replace(/<!--[\s\S]*?-->/g, '');

  // Strip fenced code block markers (keep inner content)
  text = text.replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n?/gm, '');

  // Remove reference-style link definitions: [id]: https://...
  text = text.replace(/^[ \t]*\[[^\]]+\]:[ \t]*\S+[^\n]*$/gm, '');

  // Images: ![alt](url) -> alt
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');

  // Inline links: [label](url) -> label
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // Reference links: [label][id] -> label
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1');

  // Horizontal rules: ---, ***, ___
  text = text.replace(/^[ \t]*([-*_][ \t]*){3,}$/gm, '');

  // Markdown table alignment rows: | --- | :---: |
  text = text.replace(/^[ \t]*\|?(?:[ \t]*:?-{2,}:?[ \t]*\|)+[ \t]*:?-{2,}:?[ \t]*\|?[ \t]*$/gm, '');

  // Markdown table cell pipes -> natural pause
  text = text.replace(/^[ \t]*\|(.+)\|[ \t]*$/gm, (_, row: string) =>
    row
      .split('|')
      .map((cell) => cell.trim())
      .filter(Boolean)
      .join('，')
  );

  // Headings: ### Title ### -> Title
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm, '$1');

  // Blockquotes: > quote (including nested >>)
  text = text.replace(/^[ \t]*(?:>[ \t]?)+/gm, '');

  // Task list checkboxes: - [x] item / - [ ] item
  text = text.replace(/^[ \t]*[-*+•][ \t]+\[[ xX]\][ \t]+/gm, '');

  // Unordered list bullets: - item / * item / + item
  text = text.replace(/^[ \t]*[-*+•][ \t]+/gm, '');

  // Inline code: `code` -> code
  text = text.replace(/`+([^`\n]+?)`+/g, '$1');

  // Bold / Italic / Strikethrough
  text = text.replace(/(\*\*\*|___)(?=\S)(.+?)(?<=\S)\1/g, '$2');
  text = text.replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2');
  text = text.replace(/(?<!\*)\*(?=\S)([^*\n]+?)(?<=\S)\*(?!\*)/g, '$1');
  text = text.replace(/(?<!\w)_(?=\S)([^_\n]+?)(?<=\S)_(?!\w)/g, '$1');
  text = text.replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '$1');

  // HTML line breaks & tags
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, '');

  // Unescape markdown punctuation escapes (\*, \#, \_, etc.)
  text = text.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1');

  // Collapse excess whitespace while keeping sentence breaks
  text = text
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();

  return text;
}

class TtsService {
  private audioEl: HTMLAudioElement | null = null;
  private audioUrl: string | null = null;
  private speaking = false;

  getSystemVoices(): VoiceOption[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return [];
    }
    const voices = window.speechSynthesis
      .getVoices()
      .filter((v) => !ROBOTIC_VOICES_RE.test(v.name));
    const sorted = [...voices].sort((a, b) => {
      const aTing = /tingting|ting-ting|meijia/i.test(a.name) ? 0 : 1;
      const bTing = /tingting|ting-ting|meijia/i.test(b.name) ? 0 : 1;
      if (aTing !== bTing) return aTing - bTing;
      const aZhCn = a.lang.toLowerCase() === 'zh-cn' || a.lang.toLowerCase() === 'zh_cn' ? 0 : 1;
      const bZhCn = b.lang.toLowerCase() === 'zh-cn' || b.lang.toLowerCase() === 'zh_cn' ? 0 : 1;
      if (aZhCn !== bZhCn) return aZhCn - bZhCn;
      return a.name.localeCompare(b.name);
    });
    return sorted.map((v) => ({
      id: v.voiceURI,
      name: `${v.name} (${v.lang})`,
      lang: v.lang,
    }));
  }

  stop(): void {
    this.speaking = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
      this.audioEl = null;
    }
    if (this.audioUrl) {
      URL.revokeObjectURL(this.audioUrl);
      this.audioUrl = null;
    }
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  async speak(
    text: string,
    settings: AppSettings,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (msg: string) => void }
  ): Promise<void> {
    this.stop();
    const clean = stripMarkdownForSpeech(text);
    if (!clean) return;

    const provider = settings.ttsProvider || 'neural';
    if (provider === 'neural' && window.electronAPI?.synthesizeTts) {
      await this.speakWithNeural(clean, settings, callbacks);
    } else if (provider === 'api' && settings.ttsApiUrl.trim()) {
      await this.speakWithApi(clean, settings, callbacks);
    } else {
      this.speakWithSystem(clean, settings, callbacks);
    }
  }

  /**
   * Free, broadcast-quality Microsoft Edge Neural TTS via Electron main process
   */
  private async speakWithNeural(
    text: string,
    settings: AppSettings,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (msg: string) => void }
  ): Promise<void> {
    try {
      this.speaking = true;
      callbacks?.onStart?.();

      const dataUrl = await window.electronAPI!.synthesizeTts({
        text,
        voice: settings.ttsNeuralVoice || 'zh-CN-XiaoxiaoNeural',
        rate: settings.ttsRate || 1,
      });

      if (!this.speaking) return; // Stopped while synthesizing

      const audio = new Audio(dataUrl);
      this.audioEl = audio;
      audio.onended = () => {
        this.speaking = false;
        callbacks?.onEnd?.();
      };
      audio.onerror = () => {
        this.speaking = false;
        callbacks?.onError?.('音频播放失败');
      };
      await audio.play();
    } catch (err) {
      this.speaking = false;
      callbacks?.onError?.(
        `神经网络语音暂不可用（${err instanceof Error ? err.message : '网络异常'}），已切换系统语音`
      );
      this.speakWithSystem(text, settings, callbacks);
    }
  }

  private speakWithSystem(
    text: string,
    settings: AppSettings,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (msg: string) => void }
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      callbacks?.onError?.('当前环境不支持系统语音朗读');
      return;
    }

    const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    const latinCount = (text.match(/[A-Za-z]/g) || []).length;
    const isEnglishText = latinCount >= 2 && (cjkCount === 0 || latinCount > cjkCount * 2);

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = isEnglishText ? 'en-US' : 'zh-CN';
    utterance.rate = Math.min(2, Math.max(0.5, settings.ttsRate || 1));
    utterance.pitch = 1;

    const voices = window.speechSynthesis
      .getVoices()
      .filter((v) => !ROBOTIC_VOICES_RE.test(v.name));
    if (settings.ttsVoice && !isEnglishText) {
      const matched = voices.find((v) => v.voiceURI === settings.ttsVoice);
      if (matched) utterance.voice = matched;
    } else if (isEnglishText) {
      const preferredEn =
        voices.find((v) => /samantha|alex|ava|allison|aria/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en-us')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (preferredEn) utterance.voice = preferredEn;
    } else {
      // Strictly prefer natural Mandarin (Tingting / Meijia) and exclude robotic Eloquence voices
      const preferred =
        voices.find((v) => /tingting|ting-ting/i.test(v.name)) ||
        voices.find((v) => /meijia|sinji|lili|xiaoxiao/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase() === 'zh-cn' || v.lang.toLowerCase() === 'zh_cn');
      if (preferred) utterance.voice = preferred;
    }

    utterance.onstart = () => {
      this.speaking = true;
      callbacks?.onStart?.();
    };
    utterance.onend = () => {
      this.speaking = false;
      callbacks?.onEnd?.();
    };
    utterance.onerror = () => {
      this.speaking = false;
      callbacks?.onError?.('系统朗读中断');
    };

    this.speaking = true;
    window.speechSynthesis.speak(utterance);
  }

  /**
   * Compatible with OpenAI /v1/audio/speech and local VoiceStudio / Kokoro / Edge-TTS servers
   */
  private async speakWithApi(
    text: string,
    settings: AppSettings,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (msg: string) => void }
  ): Promise<void> {
    try {
      this.speaking = true;
      callbacks?.onStart?.();

      const endpoint = settings.ttsApiUrl.trim();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      const key = settings.ttsApiKey.trim() || settings.apiKey.trim();
      if (key) {
        headers.Authorization = `Bearer ${key}`;
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: settings.ttsModel || 'tts-1',
          voice: settings.ttsApiVoice || 'alloy',
          input: text,
          speed: settings.ttsRate || 1,
        }),
      });

      if (!response.ok) {
        throw new Error(`TTS 接口返回 ${response.status}`);
      }

      const blob = await response.blob();
      if (!this.speaking) return;

      this.audioUrl = URL.createObjectURL(blob);
      const audio = new Audio(this.audioUrl);
      audio.playbackRate = Math.min(2, Math.max(0.5, settings.ttsRate || 1));
      this.audioEl = audio;

      audio.onended = () => {
        this.speaking = false;
        callbacks?.onEnd?.();
      };
      audio.onerror = () => {
        this.speaking = false;
        callbacks?.onError?.('音频播放失败');
      };

      await audio.play();
    } catch (err) {
      this.speaking = false;
      callbacks?.onError?.(
        `${err instanceof Error ? err.message : 'TTS 接口调用失败'}，已自动切换系统语音`
      );
      this.speakWithSystem(text, settings, callbacks);
    }
  }
}

export const ttsService = new TtsService();
