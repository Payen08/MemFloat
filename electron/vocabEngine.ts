import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import * as https from 'https';
import * as http from 'http';
import * as readline from 'readline';
import * as zlib from 'zlib';

export interface VocabBookInfo {
  id: string;
  name: string;
  description: string;
  category: '核心词书' | '考试词汇' | '基础教材' | '自定义';
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'expert';
  total: number;
  sizeLabel?: string;
  source: 'essential' | 'dict-master' | 'ecdict' | 'starter' | 'starred';
  available: boolean;
  installed: boolean;
  removable?: boolean;
}

export interface VocabEntry {
  word: string;
  phonetic: string;
  pos?: string;
  definition: string;
  translation: string;
  memory?: string;
  example?: string;
  phrases?: string[];
  derivedWords?: string[];
  collins: number;
  oxford: boolean;
  tags: string[];
  bnc: number;
  frq: number;
  exchange: string;
}

export interface EcdictStatus {
  loaded: boolean;
  source: 'starter' | 'downloaded' | 'imported';
  filePath?: string;
  totalWords: number;
  tagCounts: Record<string, number>;
  books: VocabBookInfo[];
}

interface EcdictMeta {
  source: 'downloaded' | 'imported';
  filePath: string;
  updatedAt: number;
}

interface DictMasterBookDef {
  id: string;
  name: string;
  description: string;
  file: string;
  category: '核心词书' | '考试词汇' | '基础教材';
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'expert';
  ecdictTag: string;
  fallbackTotal: number;
}

const DICT_MASTER_BOOKS: DictMasterBookDef[] = [
  {
    id: 'kaoyan',
    name: '考研核心词汇',
    description: '考研大纲核心词，含真题例句、词根助记与派生词',
    file: '1521164658897_KaoYan_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    ecdictTag: 'ky',
    fallbackTotal: 3728,
  },
  {
    id: 'cet4',
    name: '大学四级 CET-4',
    description: '大学英语四级核心词汇与高频例句',
    file: '1521164643060_CET4_3.zip',
    category: '考试词汇',
    difficulty: 'intermediate',
    ecdictTag: 'cet4',
    fallbackTotal: 3739,
  },
  {
    id: 'cet6',
    name: '大学六级 CET-6',
    description: '大学英语六级核心词汇与真题搭配',
    file: '1521164633851_CET6_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    ecdictTag: 'cet6',
    fallbackTotal: 2078,
  },
  {
    id: 'ielts',
    name: '雅思 IELTS 词汇',
    description: '雅思阅读、写作与听力核心学术词汇',
    file: '1521164666922_IELTS_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    ecdictTag: 'ielts',
    fallbackTotal: 3427,
  },
  {
    id: 'toefl',
    name: '托福 TOEFL 词汇',
    description: '托福高频学科与核心词汇',
    file: '1521164667985_TOEFL_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    ecdictTag: 'toefl',
    fallbackTotal: 4264,
  },
  {
    id: 'gre',
    name: 'GRE 核心词汇',
    description: 'GRE 进阶学术与填空高频词',
    file: '1521164677706_GRE_3.zip',
    category: '考试词汇',
    difficulty: 'expert',
    ecdictTag: 'gre',
    fallbackTotal: 7199,
  },
  {
    id: 'sat',
    name: 'SAT 核心词汇',
    description: 'SAT 学术阅读核心词书',
    file: '1521164636496_SAT_3.zip',
    category: '考试词汇',
    difficulty: 'expert',
    ecdictTag: 'gre',
    fallbackTotal: 4464,
  },
  {
    id: 'gmat',
    name: 'GMAT 核心词汇',
    description: 'GMAT 商科与逻辑核心词汇',
    file: '1521164672691_GMAT_3.zip',
    category: '考试词汇',
    difficulty: 'expert',
    ecdictTag: 'gre',
    fallbackTotal: 3047,
  },
  {
    id: 'bec',
    name: 'BEC 商务英语',
    description: '剑桥商务英语中高级核心词汇',
    file: '1521164649506_BEC_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    ecdictTag: 'cet6',
    fallbackTotal: 2753,
  },
  {
    id: 'gaozhong',
    name: '高中核心词汇',
    description: '高考英语必考大纲核心词',
    file: '1521164679263_GaoZhong_3.zip',
    category: '基础教材',
    difficulty: 'intermediate',
    ecdictTag: 'gk',
    fallbackTotal: 3695,
  },
  {
    id: 'chuzhong',
    name: '初中核心词汇',
    description: '中考英语基础核心词汇',
    file: '1521164652700_ChuZhong_3.zip',
    category: '基础教材',
    difficulty: 'beginner',
    ecdictTag: 'zk',
    fallbackTotal: 1420,
  },
];

const ECDICT_URLS = [
  'https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv',
  'https://ghproxy.net/https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv',
];

// Caches
let ecdictEntries: VocabEntry[] = [];
let ecdictWordMap = new Map<string, VocabEntry>();
let ecdictTagCounts: Record<string, number> = {};
let ecdictSource: 'starter' | 'downloaded' | 'imported' = 'starter';
let ecdictFilePath: string | undefined;
let ecdictLoadPromise: Promise<void> | null = null;
let allInstalledBooksIndexed = false;

const bookCache = new Map<string, VocabEntry[]>();
const globalWordIndex = new Map<string, VocabEntry>();

interface BundledBookMeta {
  id: string;
  name: string;
  description: string;
  category: '核心词书' | '考试词汇' | '基础教材' | '自定义';
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'expert';
  words: string[];
}

interface CompactDictItem {
  w: string;
  p?: string;
  t: string;
  d?: string;
  m?: string;
  e?: string;
  ph?: string[];
  dr?: string[];
  tg?: string[];
}

let bundledBooksMeta: BundledBookMeta[] | null = null;
let bundleAttempted = false;

function findVocabBundlePath(): string | null {
  const candidates = [
    path.join(app.getAppPath(), 'resources', 'vocab', 'vocab-bundle.json.gz'),
    path.join(process.cwd(), 'resources', 'vocab', 'vocab-bundle.json.gz'),
    path.join(__dirname, '..', 'resources', 'vocab', 'vocab-bundle.json.gz'),
    path.join(process.resourcesPath || '', 'vocab', 'vocab-bundle.json.gz'),
  ];
  for (const fp of candidates) {
    try {
      if (fp && fs.existsSync(fp)) return fp;
    } catch {
      // ignore
    }
  }
  return null;
}

/**
 * Load TypeWords-style deduplicated single-file vocab-bundle.json.gz (~3-5MB)
 * Populates all 12 books and global O(1) word index in one fast gunzip pass.
 */
function ensureVocabBundleLoaded(): boolean {
  if (bundledBooksMeta) return true;
  if (bundleAttempted) return false;
  bundleAttempted = true;

  const bundlePath = findVocabBundlePath();
  if (!bundlePath) return false;

  try {
    const gzBuf = fs.readFileSync(bundlePath);
    const jsonStr = zlib.gunzipSync(gzBuf).toString('utf-8');
    const parsed = JSON.parse(jsonStr) as {
      version?: number;
      books?: BundledBookMeta[];
      dict?: Record<string, CompactDictItem>;
    };
    if (!parsed.books || !parsed.dict) return false;

    const entryByKey = new Map<string, VocabEntry>();
    for (const [key, item] of Object.entries(parsed.dict)) {
      const entry: VocabEntry = {
        word: item.w,
        phonetic: item.p || '',
        definition: item.d || '',
        translation: item.t || '',
        memory: item.m,
        example: item.e,
        phrases: item.ph,
        derivedWords: item.dr,
        collins: 0,
        oxford: false,
        tags: item.tg || [],
        bnc: 0,
        frq: 0,
        exchange: '',
      };
      entryByKey.set(key, entry);
      if (!globalWordIndex.has(key)) {
        globalWordIndex.set(key, entry);
      }
    }

    for (const b of parsed.books) {
      const list: VocabEntry[] = [];
      for (const wKey of b.words) {
        const hit = entryByKey.get(wKey);
        if (hit) list.push(hit);
      }
      bookCache.set(b.id, list);
    }

    bundledBooksMeta = parsed.books;
    allInstalledBooksIndexed = true;
    return true;
  } catch (err) {
    console.warn('[Vocab] Failed to load vocab-bundle.json.gz:', err);
    return false;
  }
}

function getEcdictDir(): string {
  const dir = path.join(app.getPath('userData'), 'memfloat-data', 'ecdict');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getBooksInstallDir(): string {
  const dir = path.join(app.getPath('userData'), 'memfloat-data', 'vocab-books');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveDictMasterZipPath(file: string): { path: string; removable: boolean } | null {
  const installedPath = path.join(getBooksInstallDir(), file);
  if (fs.existsSync(installedPath)) {
    return { path: installedPath, removable: true };
  }
  const bundledCandidates = [
    path.join(app.getAppPath(), 'resources', 'vocab', 'books', file),
    path.join(process.cwd(), 'resources', 'vocab', 'books', file),
    path.join(__dirname, '..', 'resources', 'vocab', 'books', file),
    path.join(process.resourcesPath || '', 'vocab', 'books', file),
  ];
  for (const fp of bundledCandidates) {
    try {
      if (fp && fs.existsSync(fp)) {
        return { path: fp, removable: false };
      }
    } catch {
      // ignore
    }
  }
  const pubDir = findLearnMorePublicDir();
  if (pubDir) {
    const localPath = path.join(pubDir, 'dict-master', 'book', file);
    if (fs.existsSync(localPath)) {
      return { path: localPath, removable: false };
    }
  }
  return null;
}

function getMetaPath(): string {
  return path.join(getEcdictDir(), 'meta.json');
}

function readMeta(): EcdictMeta | null {
  try {
    const mp = getMetaPath();
    if (!fs.existsSync(mp)) return null;
    const parsed = JSON.parse(fs.readFileSync(mp, 'utf-8')) as EcdictMeta;
    if (
      parsed &&
      parsed.filePath &&
      fs.existsSync(parsed.filePath) &&
      !parsed.filePath.endsWith('ecdict.mini.csv')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeMeta(meta: EcdictMeta): void {
  fs.writeFileSync(getMetaPath(), JSON.stringify(meta, null, 2), 'utf-8');
}

/**
 * Locate Learn-More-main/public directory in dev workspace or packaged resources.
 */
function findLearnMorePublicDir(): string | null {
  const candidates = [
    path.join(app.getAppPath(), 'Learn-More-main', 'public'),
    path.join(process.cwd(), 'Learn-More-main', 'public'),
    path.join(__dirname, '..', 'Learn-More-main', 'public'),
    path.join(process.resourcesPath || '', 'Learn-More-main', 'public'),
  ];
  for (const dir of candidates) {
    try {
      if (dir && fs.existsSync(dir)) return dir;
    } catch {
      // ignore
    }
  }
  return null;
}

/**
 * Zero-dependency ZIP Central Directory extractor for single JSONL dict-master .zip files.
 */
function extractJsonFromZip(zipPath: string): string | null {
  const buf = fs.readFileSync(zipPath);
  if (buf.length < 22) return null;

  // Locate End of Central Directory (0x06054b50)
  const minPos = Math.max(0, buf.length - 65557);
  let eocdPos = -1;
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos === -1) return null;

  const cdEntries = buf.readUInt16LE(eocdPos + 10);
  const cdOffset = buf.readUInt32LE(eocdPos + 16);

  let pos = cdOffset;
  for (let i = 0; i < cdEntries; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) break;

    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const fileName = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf-8');

    pos += 46 + nameLen + extraLen + commentLen;

    if (!fileName.toLowerCase().endsWith('.json')) continue;
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) {
      continue;
    }

    const lhNameLen = buf.readUInt16LE(localOffset + 26);
    const lhExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
    const compSlice = buf.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      return compSlice.toString('utf-8');
    }
    if (method === 8) {
      return zlib.inflateRawSync(compSlice).toString('utf-8');
    }
  }
  return null;
}

function indexEntries(entries: VocabEntry[]): void {
  for (const e of entries) {
    const k = e.word.toLowerCase();
    if (!globalWordIndex.has(k)) {
      globalWordIndex.set(k, e);
    }
  }
}

function findEssentialWordsJsonPath(): string | null {
  const candidates = [
    path.join(app.getAppPath(), 'resources', 'vocab', 'essential-advanced-words.json'),
    path.join(process.cwd(), 'resources', 'vocab', 'essential-advanced-words.json'),
    path.join(__dirname, '..', 'resources', 'vocab', 'essential-advanced-words.json'),
    path.join(process.resourcesPath || '', 'vocab', 'essential-advanced-words.json'),
  ];
  const pubDir = findLearnMorePublicDir();
  if (pubDir) {
    candidates.push(path.join(pubDir, 'essential-advanced-words.json'));
  }
  for (const fp of candidates) {
    try {
      if (fp && fs.existsSync(fp)) return fp;
    } catch {
      // ignore
    }
  }
  return null;
}

/**
 * Load essential-advanced-words.json (2,331 words with 词根记忆 & 真题例句)
 */
function loadEssentialAdvancedBook(): VocabEntry[] {
  const cached = bookCache.get('essential-advanced');
  if (cached) return cached;

  const filePath = findEssentialWordsJsonPath();
  if (!filePath) return [];

  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Array<{
      单词?: string;
      音标?: string;
      词性?: string;
      中文释义?: string;
      记忆?: string;
      例句?: string;
      派生词?: Array<{ 单词?: string; 词性?: string; 中文释义?: string }>;
    }>;

    const entries: VocabEntry[] = [];
    const seen = new Set<string>();

    for (const item of raw) {
      const word = (item['单词'] || '').trim();
      if (!word) continue;
      const key = word.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const phonetic = (item['音标'] || '')
        .replace(/^\[|\]$/g, '')
        .replace(/\s+/g, '')
        .trim();
      const pos = (item['词性'] || '').trim();
      const cn = (item['中文释义'] || '').trim();
      const translation = pos ? `${pos} ${cn}` : cn;
      const derivedWords = Array.isArray(item['派生词'])
        ? item['派生词']
            .map((d) => {
              const dw = (d['单词'] || '').trim();
              const dpos = (d['词性'] || '').trim();
              const dcn = (d['中文释义'] || '').trim();
              return dw ? `${dw}${dpos ? ` ${dpos}` : ''}${dcn ? ` ${dcn}` : ''}` : '';
            })
            .filter(Boolean)
        : [];

      entries.push({
        word,
        phonetic,
        pos,
        definition: '',
        translation,
        memory: (item['记忆'] || '').trim() || undefined,
        example: (item['例句'] || '').trim() || undefined,
        derivedWords: derivedWords.length > 0 ? derivedWords : undefined,
        collins: 0,
        oxford: false,
        tags: ['ky', 'essential'],
        bnc: 0,
        frq: 0,
        exchange: '',
      });
    }

    bookCache.set('essential-advanced', entries);
    indexEntries(entries);
    return entries;
  } catch (err) {
    console.warn('[Vocab] Failed to load essential-advanced-words.json:', err);
    return [];
  }
}

/**
 * Load a dict-master .zip book (JSONL format with phonetics, meanings, real exam sentences, remMethod, phrases, relWord)
 */
function loadDictMasterBook(def: DictMasterBookDef): VocabEntry[] {
  const cached = bookCache.get(def.id);
  if (cached) return cached;

  const resolved = resolveDictMasterZipPath(def.file);
  if (!resolved) return [];
  const zipPath = resolved.path;

  try {
    const jsonText = extractJsonFromZip(zipPath);
    if (!jsonText) return [];

    const lines = jsonText.split('\n');
    const entries: VocabEntry[] = [];
    const seen = new Set<string>();

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as {
          content?: {
            word?: {
              wordHead?: string;
              content?: {
                usphone?: string;
                ukphone?: string;
                trans?: Array<{ pos?: string; tranCn?: string; tranOther?: string }>;
                sentence?: { sentences?: Array<{ sContent?: string; sCn?: string }> };
                realExamSentence?: { sentences?: Array<{ sContent?: string }> };
                remMethod?: { val?: string };
                phrase?: { phrases?: Array<{ pContent?: string; pCn?: string }> };
                relWord?: { rels?: Array<{ pos?: string; words?: Array<{ hwd?: string; tran?: string }> }> };
              };
            };
          };
        };

        const wd = parsed.content?.word;
        const word = (wd?.wordHead || '').trim();
        const c = wd?.content;
        if (!word || !c) continue;
        const key = word.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);

        const transLines: string[] = [];
        const defLines: string[] = [];
        if (Array.isArray(c.trans)) {
          for (const t of c.trans) {
            if (t.tranCn) {
              transLines.push(t.pos ? `${t.pos}. ${t.tranCn}` : t.tranCn);
            }
            if (t.tranOther) {
              defLines.push(t.pos ? `${t.pos}. ${t.tranOther}` : t.tranOther);
            }
          }
        }
        if (transLines.length === 0) continue;

        const exampleLines: string[] = [];
        if (Array.isArray(c.realExamSentence?.sentences)) {
          for (const s of c.realExamSentence.sentences.slice(0, 1)) {
            if (s.sContent) exampleLines.push(`${s.sContent}（真题）`);
          }
        }
        if (Array.isArray(c.sentence?.sentences)) {
          for (const s of c.sentence.sentences.slice(0, 2)) {
            if (s.sContent) {
              exampleLines.push(s.sCn ? `${s.sContent}\n${s.sCn}` : s.sContent);
            }
          }
        }

        const phrases: string[] = [];
        if (Array.isArray(c.phrase?.phrases)) {
          for (const p of c.phrase.phrases.slice(0, 4)) {
            if (p.pContent) {
              phrases.push(p.pCn ? `${p.pContent} ${p.pCn}` : p.pContent);
            }
          }
        }

        const derivedWords: string[] = [];
        if (Array.isArray(c.relWord?.rels)) {
          for (const rel of c.relWord.rels) {
            for (const w of (rel.words || []).slice(0, 3)) {
              if (w.hwd) {
                derivedWords.push(w.tran ? `${w.hwd} ${w.tran.trim()}` : w.hwd);
              }
            }
          }
        }

        entries.push({
          word,
          phonetic: (c.usphone || c.ukphone || '').trim(),
          definition: defLines.join('\n'),
          translation: transLines.join('\n'),
          memory: c.remMethod?.val?.trim() || undefined,
          example: exampleLines.length > 0 ? exampleLines.join('\n') : undefined,
          phrases: phrases.length > 0 ? phrases : undefined,
          derivedWords: derivedWords.length > 0 ? derivedWords.slice(0, 6) : undefined,
          collins: 0,
          oxford: false,
          tags: [def.ecdictTag],
          bnc: 0,
          frq: 0,
          exchange: '',
        });
      } catch {
        // skip malformed line
      }
    }

    bookCache.set(def.id, entries);
    indexEntries(entries);
    return entries;
  } catch (err) {
    console.warn(`[Vocab] Failed to load ${def.file}:`, err);
    return [];
  }
}

function parseCsvRow(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cols.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

function unescapeEcdictText(s: string): string {
  return s.replace(/\\n/g, '\n').trim();
}

async function loadCsvFile(
  filePath: string,
  source: 'downloaded' | 'imported'
): Promise<void> {
  const stat = fs.statSync(filePath);
  const isHugeFile = stat.size > 15 * 1024 * 1024;

  const entries: VocabEntry[] = [];
  const wordMap = new Map<string, VocabEntry>();
  const tagCounts: Record<string, number> = {
    all: 0,
    ky: 0,
    cet4: 0,
    cet6: 0,
    ielts: 0,
    toefl: 0,
    gre: 0,
    gk: 0,
    zk: 0,
    oxford: 0,
  };

  const stream = fs.createReadStream(filePath, { encoding: 'utf-8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  let isHeader = true;
  for await (const rawLine of rl) {
    if (!rawLine) continue;
    if (isHeader) {
      isHeader = false;
      if (rawLine.toLowerCase().startsWith('word,phonetic')) continue;
    }

    const cols = parseCsvRow(rawLine);
    if (cols.length < 4) continue;

    const word = (cols[0] || '').trim();
    if (!word) continue;

    const translation = unescapeEcdictText(cols[3] || '');
    if (!translation) continue;

    const tagStr = (cols[7] || '').trim();
    const tags = tagStr ? tagStr.split(/\s+/).filter(Boolean) : [];
    const collins = Number.parseInt(cols[5] || '0', 10) || 0;
    const oxford = (cols[6] || '').trim() === '1';
    const bnc = Number.parseInt(cols[8] || '0', 10) || 0;
    const frq = Number.parseInt(cols[9] || '0', 10) || 0;

    if (
      isHugeFile &&
      tags.length === 0 &&
      !oxford &&
      collins === 0 &&
      (frq === 0 || frq > 25000) &&
      (bnc === 0 || bnc > 25000)
    ) {
      continue;
    }

    const entry: VocabEntry = {
      word,
      phonetic: (cols[1] || '').trim(),
      definition: unescapeEcdictText(cols[2] || ''),
      translation,
      collins,
      oxford,
      tags,
      bnc,
      frq,
      exchange: (cols[10] || '').trim(),
    };

    const key = word.toLowerCase();
    if (!wordMap.has(key)) {
      wordMap.set(key, entry);
      entries.push(entry);
      tagCounts.all++;
      if (oxford) tagCounts.oxford++;
      for (const t of tags) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      }
    }
  }

  entries.sort((a, b) => {
    const scoreA = (a.frq > 0 ? a.frq : 99999) + (a.oxford ? -5000 : 0) - a.collins * 600;
    const scoreB = (b.frq > 0 ? b.frq : 99999) + (b.oxford ? -5000 : 0) - b.collins * 600;
    if (scoreA !== scoreB) return scoreA - scoreB;
    return a.word.localeCompare(b.word);
  });

  ecdictEntries = entries;
  ecdictWordMap = wordMap;
  ecdictTagCounts = tagCounts;
  ecdictSource = source;
  ecdictFilePath = filePath;
  indexEntries(entries);
}

function buildBookCatalog(): VocabBookInfo[] {
  ensureVocabBundleLoaded();
  const books: VocabBookInfo[] = [];

  if (bundledBooksMeta && bundledBooksMeta.length > 0) {
    for (const b of bundledBooksMeta) {
      const cached = bookCache.get(b.id);
      books.push({
        id: b.id,
        name: b.name,
        description: b.description,
        category: b.category,
        difficulty: b.difficulty,
        total: cached ? cached.length : b.words.length,
        sizeLabel: '内置',
        source: b.id === 'essential-advanced' ? 'essential' : 'dict-master',
        available: true,
        installed: true,
        removable: false,
      });
    }
  } else {
    // Fallback: individual essential-advanced-words.json + dict-master zips
    const essentialPath = findEssentialWordsJsonPath();
    const hasEssential = Boolean(essentialPath);
    const essentialCached = bookCache.get('essential-advanced');
    if (hasEssential) {
      books.push({
        id: 'essential-advanced',
        name: '必学进阶词',
        description: '考研高频核心词，含词根助记、历年真题例句与派生词',
        category: '核心词书',
        difficulty: 'advanced',
        total: essentialCached ? essentialCached.length : 2331,
        sizeLabel: '本地已装',
        source: 'essential',
        available: true,
        installed: true,
        removable: false,
      });
    }

    for (const def of DICT_MASTER_BOOKS) {
      const resolved = resolveDictMasterZipPath(def.file);
      const cached = bookCache.get(def.id);
      const ecCount = ecdictTagCounts[def.ecdictTag] || 0;
      const isInstalled = Boolean(resolved) || ecCount > 0;
      books.push({
        id: def.id,
        name: def.name,
        description: def.description,
        category: def.category,
        difficulty: def.difficulty,
        total: cached ? cached.length : resolved ? def.fallbackTotal : ecCount > 0 ? ecCount : def.fallbackTotal,
        sizeLabel: resolved ? '已安装' : ecCount > 0 ? 'ECDICT' : '按需下载 (~1MB)',
        source: resolved ? 'dict-master' : ecCount > 0 ? 'ecdict' : 'dict-master',
        available: true,
        installed: isInstalled,
        removable: Boolean(resolved?.removable),
      });
    }
  }

  // 3. ECDICT 牛津 3000 & 全词库（如果已同步/导入 ECDICT）
  if (ecdictEntries.length > 0) {
    if ((ecdictTagCounts.oxford || 0) > 0) {
      books.push({
        id: 'oxford',
        name: '牛津 3000 核心词',
        description: 'ECDICT 牛津 3000 权威核心词汇',
        category: '核心词书',
        difficulty: 'intermediate',
        total: ecdictTagCounts.oxford,
        sizeLabel: '已安装',
        source: 'ecdict',
        available: true,
        installed: true,
        removable: false,
      });
    }
    books.push({
      id: 'all',
      name: 'ECDICT 全量词库',
      description: '已同步/导入的完整 ECDICT 词典',
      category: '自定义',
      difficulty: 'advanced',
      total: ecdictEntries.length,
      sizeLabel: '已安装',
      source: 'ecdict',
      available: true,
      installed: true,
      removable: false,
    });
  }

  // 4. 我的生词本
  books.push({
    id: 'starred',
    name: '我的生词本',
    description: '手动星标收藏的重点生词',
    category: '自定义',
    difficulty: 'intermediate',
    total: 0,
    source: 'starred',
    available: true,
    installed: true,
    removable: false,
  });

  return books;
}

/**
 * On-demand download & install a single exam wordbook (.zip) from open-source kajweb/dict.
 */
export async function installVocabBook(bookId: string): Promise<{
  ok: boolean;
  message: string;
  status?: EcdictStatus;
}> {
  const def = DICT_MASTER_BOOKS.find((b) => b.id === bookId);
  if (!def) {
    return { ok: false, message: '未找到该词书的在线安装源' };
  }
  const destPath = path.join(getBooksInstallDir(), def.file);
  const urls = [
    `https://cdn.jsdelivr.net/gh/kajweb/dict@master/book/${def.file}`,
    `https://raw.githubusercontent.com/kajweb/dict/master/book/${def.file}`,
  ];

  let lastErr = '';
  for (const url of urls) {
    try {
      await downloadUrlToFile(url, destPath);
      bookCache.delete(def.id);
      const entries = loadDictMasterBook(def);
      if (entries.length > 0) {
        const status = await ensureEcdictLoaded();
        return {
          ok: true,
          message: `已安装「${def.name}」（共 ${entries.length.toLocaleString()} 词）`,
          status,
        };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    ok: false,
    message: `安装「${def.name}」失败（${lastErr || '网络异常'}），请稍后重试`,
  };
}

/**
 * Uninstall an on-demand downloaded wordbook to free disk space.
 */
export async function uninstallVocabBook(bookId: string): Promise<{
  ok: boolean;
  message: string;
  status?: EcdictStatus;
}> {
  const def = DICT_MASTER_BOOKS.find((b) => b.id === bookId);
  if (!def) {
    return { ok: false, message: '该词书不支持卸载' };
  }
  const installedPath = path.join(getBooksInstallDir(), def.file);
  try {
    if (fs.existsSync(installedPath)) {
      fs.unlinkSync(installedPath);
    }
    bookCache.delete(def.id);
    const status = await ensureEcdictLoaded();
    return {
      ok: true,
      message: `已卸载「${def.name}」`,
      status,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '卸载失败',
    };
  }
}

export async function ensureEcdictLoaded(): Promise<EcdictStatus> {
  if (!ecdictLoadPromise && ecdictEntries.length === 0) {
    const meta = readMeta();
    if (meta) {
      ecdictLoadPromise = loadCsvFile(meta.filePath, meta.source).finally(() => {
        ecdictLoadPromise = null;
      });
    }
  }
  if (ecdictLoadPromise) {
    await ecdictLoadPromise;
  }

  // Pre-warm essential-advanced if present so instant lookup works immediately
  if (!bookCache.has('essential-advanced')) {
    loadEssentialAdvancedBook();
  }

  const books = buildBookCatalog();
  const installedBooksTotal = books.reduce(
    (sum, b) => (b.id !== 'starred' && b.installed ? sum + b.total : sum),
    0
  );
  const totalWords = Math.max(globalWordIndex.size, ecdictEntries.length, installedBooksTotal);

  return {
    loaded: books.some((b) => b.installed && b.id !== 'starred'),
    source: ecdictSource,
    filePath: ecdictFilePath,
    totalWords,
    tagCounts: ecdictTagCounts,
    books,
  };
}

/**
 * Lazily index all installed local dict-master books so global search finds any exam/common word instantly.
 */
function ensureAllInstalledBooksIndexed(): void {
  if (allInstalledBooksIndexed) return;
  allInstalledBooksIndexed = true;
  if (!bookCache.has('essential-advanced')) {
    loadEssentialAdvancedBook();
  }
  for (const def of DICT_MASTER_BOOKS) {
    if (!bookCache.has(def.id) && resolveDictMasterZipPath(def.file)) {
      loadDictMasterBook(def);
    }
  }
}

function downloadUrlToFile(url: string, destPath: string, redirects = 5): Promise<void> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.get(
      url,
      {
        headers: { 'User-Agent': 'MemFloat-Desktop/1.0' },
        timeout: 90000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirects <= 0) {
            reject(new Error('重定向次数过多'));
            return;
          }
          const nextUrl = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, url).toString();
          downloadUrlToFile(nextUrl, destPath, redirects - 1).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`HTTP ${status}`));
          return;
        }
        const tempPath = `${destPath}.downloading`;
        const out = fs.createWriteStream(tempPath);
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => {
            try {
              fs.renameSync(tempPath, destPath);
              resolve();
            } catch (err) {
              reject(err);
            }
          });
        });
        out.on('error', (err) => {
          try {
            fs.unlinkSync(tempPath);
          } catch {
            // ignore
          }
          reject(err);
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('下载超时')));
    req.on('error', reject);
  });
}

export async function downloadEcdictMini(): Promise<{
  ok: boolean;
  message: string;
  status?: EcdictStatus;
}> {
  const destPath = path.join(getEcdictDir(), 'ecdict.csv');
  let lastErr = '';

  for (const url of ECDICT_URLS) {
    try {
      await downloadUrlToFile(url, destPath);
      await loadCsvFile(destPath, 'downloaded');
      if (ecdictEntries.length > 0) {
        writeMeta({
          source: 'downloaded',
          filePath: destPath,
          updatedAt: Date.now(),
        });
        const status = await ensureEcdictLoaded();
        return {
          ok: true,
          message: `已同步 ECDICT 词库（共 ${ecdictEntries.length.toLocaleString()} 词）`,
          status,
        };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    ok: false,
    message: `在线同步失败（${lastErr || '网络不可用'}），也可点「导入 CSV」加载本地 ecdict.csv`,
  };
}

export async function importLocalEcdictCsv(filePath: string): Promise<{
  ok: boolean;
  message: string;
  status?: EcdictStatus;
}> {
  try {
    if (!fs.existsSync(filePath)) {
      return { ok: false, message: '文件不存在' };
    }
    await loadCsvFile(filePath, 'imported');
    if (ecdictEntries.length === 0) {
      return {
        ok: false,
        message: '未识别到有效的 ECDICT 词条，请确认选择的是 ecdict.csv / stardict.csv',
      };
    }
    writeMeta({
      source: 'imported',
      filePath,
      updatedAt: Date.now(),
    });
    const status = await ensureEcdictLoaded();
    return {
      ok: true,
      message: `已导入本地 ECDICT 词库（共 ${ecdictEntries.length.toLocaleString()} 词）`,
      status,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '导入词典失败',
    };
  }
}

export async function queryEcdictBook(
  rawBook: string,
  limit = 10000,
  offset = 0
): Promise<{ entries: VocabEntry[]; total: number }> {
  await ensureEcdictLoaded();
  ensureVocabBundleLoaded();

  const book = rawBook === 'ky' ? 'kaoyan' : rawBook === 'gk' ? 'gaozhong' : rawBook;

  const preloaded = bookCache.get(book);
  if (preloaded && preloaded.length > 0) {
    return { entries: preloaded.slice(offset, offset + limit), total: preloaded.length };
  }

  if (book === 'essential-advanced') {
    const list = loadEssentialAdvancedBook();
    return { entries: list.slice(offset, offset + limit), total: list.length };
  }

  const dmDef = DICT_MASTER_BOOKS.find((b) => b.id === book);
  if (dmDef) {
    const dmList = loadDictMasterBook(dmDef);
    if (dmList.length > 0) {
      return { entries: dmList.slice(offset, offset + limit), total: dmList.length };
    }
    // Fallback to ECDICT tag if zip missing
    if (ecdictEntries.length > 0) {
      const filtered = ecdictEntries.filter((e) => e.tags.includes(dmDef.ecdictTag));
      return { entries: filtered.slice(offset, offset + limit), total: filtered.length };
    }
    return { entries: [], total: 0 };
  }

  if (ecdictEntries.length > 0) {
    let filtered: VocabEntry[];
    if (book === 'all') {
      filtered = ecdictEntries;
    } else if (book === 'oxford') {
      filtered = ecdictEntries.filter((e) => e.oxford);
    } else {
      filtered = ecdictEntries.filter((e) => e.tags.includes(book));
    }
    return { entries: filtered.slice(offset, offset + limit), total: filtered.length };
  }

  return { entries: [], total: 0 };
}

export async function searchEcdict(query: string, limit = 35): Promise<VocabEntry[]> {
  await ensureEcdictLoaded();
  ensureAllInstalledBooksIndexed();

  const pool = globalWordIndex.size > 0 ? Array.from(globalWordIndex.values()) : ecdictEntries;
  if (pool.length === 0) return [];

  const q = query.trim().toLowerCase();
  if (!q) return pool.slice(0, limit);

  const exact: VocabEntry[] = [];
  const prefix: VocabEntry[] = [];
  const contains: VocabEntry[] = [];

  for (const entry of pool) {
    const w = entry.word.toLowerCase();
    if (w === q) {
      exact.push(entry);
    } else if (w.startsWith(q)) {
      if (prefix.length < limit) prefix.push(entry);
    } else if (w.includes(q) || entry.translation.toLowerCase().includes(q)) {
      if (contains.length < limit) contains.push(entry);
    }
  }

  return [...exact, ...prefix, ...contains].slice(0, limit);
}

export async function lookupEcdictWords(words: string[]): Promise<VocabEntry[]> {
  await ensureEcdictLoaded();
  ensureAllInstalledBooksIndexed();

  const out: VocabEntry[] = [];
  for (const w of words) {
    const key = w.trim().toLowerCase();
    const hit = globalWordIndex.get(key) || ecdictWordMap.get(key);
    if (hit) out.push(hit);
  }
  return out;
}
