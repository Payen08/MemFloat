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

async function synthesizeWithEdgeNeural(
  text: string,
  voice: string,
  rate: number
): Promise<string> {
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
  return `data:audio/mpeg;base64,${buffer.toString('base64')}`;
}

/**
 * macOS native high-clarity Tingting voice fallback via /usr/bin/say (WAV -> data URL)
 */
async function synthesizeWithMacSay(text: string, rate: number): Promise<string> {
  const tmpFile = path.join(os.tmpdir(), `memfloat_tts_${Date.now()}.wav`);
  const wordsPerMin = Math.round(185 * Math.min(2, Math.max(0.5, rate)));

  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        '/usr/bin/say',
        ['-v', 'Tingting', '-r', String(wordsPerMin), '--data-format=LEI16@22050', '-o', tmpFile, text],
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
