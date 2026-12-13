import { Readable } from 'stream';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const msedge = require('msedge-tts') as {
  MsEdgeTTS: new () => {
    setMetadata: (voice: string, format: string) => Promise<void>;
    toStream: (
      text: string,
      options?: { rate?: string; pitch?: string }
    ) => Readable | { audioStream: Readable };
  };
  OUTPUT_FORMAT: {
    AUDIO_24KHZ_48KBITRATE_MONO_MP3: string;
  };
};

const MALE_ZH_VOICE_RE = /Yunxi|Yunyang|Yunjian|Yunze|Yunhao|Yunfeng|Yunjie/i;
const ENGLISH_PHRASE_RE = /([A-Za-z][A-Za-z0-9'’-]*(?:[\s/&+-]+[A-Za-z0-9'’.-]+)*)/g;

function isMostlyEnglish(text: string): boolean {
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinCount = (text.match(/[A-Za-z]/g) || []).length;
  if (latinCount < 2) return false;
  return cjkCount === 0 || latinCount > cjkCount * 2;
}

interface SpeechSegment {
  lang: 'zh' | 'en';
  text: string;
}

/**
 * Split mixed Chinese-English text into segments so English phrases are spoken
 * by a native English neural voice instead of accented Chinese-voice English.
 */
function splitMixedSegments(text: string): SpeechSegment[] {
  const segments: SpeechSegment[] = [];
  let lastIndex = 0;
  ENGLISH_PHRASE_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = ENGLISH_PHRASE_RE.exec(text)) !== null) {
    const phrase = match[0];
    const letterCount = (phrase.match(/[A-Za-z]/g) || []).length;
    // Skip single isolated letters (e.g. "A股" or "X轴") to avoid jarring micro-switches
    if (letterCount < 2) continue;

    if (match.index > lastIndex) {
      const before = text.slice(lastIndex, match.index).trim();
      if (before) segments.push({ lang: 'zh', text: before });
    }
    const cleanPhrase = phrase.trim();
    if (cleanPhrase) segments.push({ lang: 'en', text: cleanPhrase });
    lastIndex = match.index + phrase.length;
  }

  if (lastIndex < text.length) {
    const tail = text.slice(lastIndex).trim();
    if (tail) segments.push({ lang: 'zh', text: tail });
  }

  return segments;
}

async function synthesizeEdgeBuffer(
  text: string,
  voice: string,
  rate: number
): Promise<Buffer> {
  const tts = new msedge.MsEdgeTTS();
  await tts.setMetadata(voice, msedge.OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const pct = Math.round((Math.min(2, Math.max(0.5, rate)) - 1) * 100);
  const rateStr = `${pct >= 0 ? '+' : ''}${pct}%`;

  const raw = tts.toStream(text, { rate: rateStr });
  const stream: Readable =
    raw && typeof raw === 'object' && 'audioStream' in raw
      ? (raw as { audioStream: Readable }).audioStream
      : (raw as Readable);

  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    stream.on('data', (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    stream.on('end', () => resolve());
    stream.on('error', (err: Error) => reject(err));
  });

  const buffer = Buffer.concat(chunks);
  if (buffer.length === 0) {
    throw new Error('Empty audio stream');
  }
  return buffer;
}

async function synthesizeWithEdgeNeural(
  text: string,
  voice: string,
  rate: number
): Promise<string> {
  const isMultilingualOrEnglish = /Multilingual|^en-/i.test(voice);
  const pairedEnglishVoice = MALE_ZH_VOICE_RE.test(voice)
    ? 'en-US-AndrewMultilingualNeural'
    : 'en-US-AvaMultilingualNeural';

  // 1. Multilingual / English voices already pronounce English natively
  if (isMultilingualOrEnglish) {
    const buf = await synthesizeEdgeBuffer(text, voice, rate);
    return `data:audio/mpeg;base64,${buf.toString('base64')}`;
  }

  // 2. Purely or predominantly English text -> route entirely to native English voice
  if (isMostlyEnglish(text)) {
    const buf = await synthesizeEdgeBuffer(text, pairedEnglishVoice, rate);
    return `data:audio/mpeg;base64,${buf.toString('base64')}`;
  }

  // 3. Mixed Chinese + English phrases -> synthesize each segment with matching native voice
  const segments = splitMixedSegments(text);
  const hasEnglishSegment = segments.some((s) => s.lang === 'en');
  if (hasEnglishSegment && segments.length > 1 && segments.length <= 16) {
    const buffers = await Promise.all(
      segments.map((seg) =>
        synthesizeEdgeBuffer(seg.text, seg.lang === 'en' ? pairedEnglishVoice : voice, rate)
      )
    );
    const merged = Buffer.concat(buffers);
    return `data:audio/mpeg;base64,${merged.toString('base64')}`;
  }

  // 4. Pure Chinese text -> single fast synthesis
  const buf = await synthesizeEdgeBuffer(text, voice, rate);
  return `data:audio/mpeg;base64,${buf.toString('base64')}`;
}

/**
 * macOS native high-clarity Tingting / Samantha voice fallback via /usr/bin/say (WAV -> data URL)
 */
async function synthesizeWithMacSay(text: string, rate: number): Promise<string> {
  const tmpFile = path.join(os.tmpdir(), `memfloat_tts_${Date.now()}.wav`);
  const wordsPerMin = Math.round(185 * Math.min(2, Math.max(0.5, rate)));
  const macVoice = isMostlyEnglish(text) ? 'Samantha' : 'Tingting';

  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        '/usr/bin/say',
        ['-v', macVoice, '-r', String(wordsPerMin), '--data-format=LEI16@22050', '-o', tmpFile, text],
        { timeout: 15000 },
        (err) => (err ? reject(err) : resolve())
      );
    });
    const buf = fs.readFileSync(tmpFile);
    return `data:audio/wav;base64,${buf.toString('base64')}`;
  } finally {
    fs.unlink(tmpFile, () => {});
  }
}

export async function synthesizeNeuralSpeech(
  text: string,
  voice = 'zh-CN-XiaoxiaoNeural',
  rate = 1
): Promise<string> {
  try {
    return await synthesizeWithEdgeNeural(text, voice, rate);
  } catch (edgeErr) {
    console.warn('[TTS] Edge Neural failed, trying macOS native Tingting:', edgeErr);
    if (process.platform === 'darwin') {
      return await synthesizeWithMacSay(text, rate);
    }
    throw edgeErr;
  }
}
