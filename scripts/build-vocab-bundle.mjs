#!/usr/bin/env node
/**
 * 将 Learn-More-main/public/ 下的 12 本词书合并去重，生成超轻量单一文件：
 *   resources/vocab/vocab-bundle.json.gz (~3-5 MB)
 *
 * 借鉴 TypeWords 架构：
 *   - dict: 去重后的统一词条字典（优先保留带词根助记、真题例句的字段）
 *   - books: 每本词书仅存元数据 + 单词 key 数组（零重复存储）
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LEARN_MORE_PUBLIC = path.join(ROOT, 'Learn-More-main', 'public');
const OUT_DIR = path.join(ROOT, 'resources', 'vocab');
const OUT_FILE = path.join(OUT_DIR, 'vocab-bundle.json.gz');

const DICT_MASTER_BOOKS = [
  {
    id: 'kaoyan',
    name: '考研核心词汇',
    description: '考研大纲核心词，含真题例句、词根助记与派生词',
    file: '1521164658897_KaoYan_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    tag: 'ky',
  },
  {
    id: 'cet4',
    name: '大学四级 CET-4',
    description: '大学英语四级核心词汇与高频例句',
    file: '1521164643060_CET4_3.zip',
    category: '考试词汇',
    difficulty: 'intermediate',
    tag: 'cet4',
  },
  {
    id: 'cet6',
    name: '大学六级 CET-6',
    description: '大学英语六级核心词汇与真题搭配',
    file: '1521164633851_CET6_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    tag: 'cet6',
  },
  {
    id: 'ielts',
    name: '雅思 IELTS 词汇',
    description: '雅思阅读、写作与听力核心学术词汇',
    file: '1521164666922_IELTS_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    tag: 'ielts',
  },
  {
    id: 'toefl',
    name: '托福 TOEFL 词汇',
    description: '托福高频学科与核心词汇',
    file: '1521164667985_TOEFL_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    tag: 'toefl',
  },
  {
    id: 'gre',
    name: 'GRE 核心词汇',
    description: 'GRE 进阶学术与填空高频词',
    file: '1521164677706_GRE_3.zip',
    category: '考试词汇',
    difficulty: 'expert',
    tag: 'gre',
  },
  {
    id: 'sat',
    name: 'SAT 核心词汇',
    description: 'SAT 学术阅读核心词书',
    file: '1521164636496_SAT_3.zip',
    category: '考试词汇',
    difficulty: 'expert',
    tag: 'sat',
  },
  {
    id: 'gmat',
    name: 'GMAT 核心词汇',
    description: 'GMAT 商科与逻辑核心词汇',
    file: '1521164672691_GMAT_3.zip',
    category: '考试词汇',
    difficulty: 'expert',
    tag: 'gmat',
  },
  {
    id: 'bec',
    name: 'BEC 商务英语',
    description: '剑桥商务英语中高级核心词汇',
    file: '1521164649506_BEC_3.zip',
    category: '考试词汇',
    difficulty: 'advanced',
    tag: 'bec',
  },
  {
    id: 'gaozhong',
    name: '高中核心词汇',
    description: '高考英语必考大纲核心词',
    file: '1521164679263_GaoZhong_3.zip',
    category: '基础教材',
    difficulty: 'intermediate',
    tag: 'gk',
  },
  {
    id: 'chuzhong',
    name: '初中核心词汇',
    description: '中考英语基础核心词汇',
    file: '1521164652700_ChuZhong_3.zip',
    category: '基础教材',
    difficulty: 'beginner',
    tag: 'zk',
  },
];

function extractJsonFromZip(zipPath) {
  const buf = fs.readFileSync(zipPath);
  if (buf.length < 22) return null;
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
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue;
    const lhNameLen = buf.readUInt16LE(localOffset + 26);
    const lhExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
    const compSlice = buf.subarray(dataStart, dataStart + compSize);
    if (method === 0) return compSlice.toString('utf-8');
    if (method === 8) return zlib.inflateRawSync(compSlice).toString('utf-8');
  }
  return null;
}

/**
 * Compact dictionary storage:
 * dict[lowercaseWord] = {
 *   w: word, p: phonetic, t: translation, d?: definition,
 *   m?: memory, e?: example, ph?: phrases[], dr?: derivedWords[], tg?: tags[]
 * }
 */
const dict = Object.create(null);
const books = [];

function mergeEntry(entry, tag) {
  const key = entry.w.toLowerCase();
  const prev = dict[key];
  if (!prev) {
    const clean = { w: entry.w, p: entry.p || '', t: entry.t };
    if (entry.d) clean.d = entry.d;
    if (entry.m) clean.m = entry.m;
    if (entry.e) clean.e = entry.e;
    if (entry.ph?.length) clean.ph = entry.ph;
    if (entry.dr?.length) clean.dr = entry.dr;
    if (tag) clean.tg = [tag];
    dict[key] = clean;
    return key;
  }

  // Merge richer fields without overwriting existing high-quality data
  if (!prev.p && entry.p) prev.p = entry.p;
  if (!prev.d && entry.d) prev.d = entry.d;
  if (!prev.m && entry.m) prev.m = entry.m;
  if (!prev.e && entry.e) prev.e = entry.e;
  if ((!prev.ph || prev.ph.length === 0) && entry.ph?.length) prev.ph = entry.ph;
  if ((!prev.dr || prev.dr.length === 0) && entry.dr?.length) prev.dr = entry.dr;
  if (tag) {
    prev.tg = prev.tg || [];
    if (!prev.tg.includes(tag)) prev.tg.push(tag);
  }
  return key;
}

// 1. Load essential-advanced-words.json (highest quality: 词根记忆 + 考研真题例句)
const essentialPath = path.join(LEARN_MORE_PUBLIC, 'essential-advanced-words.json');
if (fs.existsSync(essentialPath)) {
  const raw = JSON.parse(fs.readFileSync(essentialPath, 'utf-8'));
  const wordKeys = [];
  const seen = new Set();
  for (const item of raw) {
    const word = (item['单词'] || '').trim();
    if (!word) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const phonetic = (item['音标'] || '').replace(/^\[|\]$/g, '').replace(/\s+/g, '').trim();
    const pos = (item['词性'] || '').trim();
    const cn = (item['中文释义'] || '').trim();
    const dr = Array.isArray(item['派生词'])
      ? item['派生词']
          .map((d) => {
            const dw = (d['单词'] || '').trim();
            const dpos = (d['词性'] || '').trim();
            const dcn = (d['中文释义'] || '').trim();
            return dw ? `${dw}${dpos ? ` ${dpos}` : ''}${dcn ? ` ${dcn}` : ''}` : '';
          })
          .filter(Boolean)
          .slice(0, 4)
      : [];

    mergeEntry(
      {
        w: word,
        p: phonetic,
        t: pos ? `${pos} ${cn}` : cn,
        m: (item['记忆'] || '').trim() || undefined,
        e: (item['例句'] || '').trim() || undefined,
        dr,
      },
      'ky'
    );
    wordKeys.push(key);
  }
  books.push({
    id: 'essential-advanced',
    name: '必学进阶词',
    description: '考研高频核心词，含词根助记、历年真题例句与派生词',
    category: '核心词书',
    difficulty: 'advanced',
    words: wordKeys,
  });
  console.log(`[Bundle] 必学进阶词: ${wordKeys.length} 词`);
}

// 2. Load 11 dict-master exam books
for (const def of DICT_MASTER_BOOKS) {
  const zipPath = path.join(LEARN_MORE_PUBLIC, 'dict-master', 'book', def.file);
  if (!fs.existsSync(zipPath)) {
    console.warn(`[Bundle] 跳过不存在的词书: ${def.file}`);
    continue;
  }
  const jsonText = extractJsonFromZip(zipPath);
  if (!jsonText) continue;

  const wordKeys = [];
  const seen = new Set();
  for (const line of jsonText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      const wd = parsed.content?.word;
      const word = (wd?.wordHead || '').trim();
      const c = wd?.content;
      if (!word || !c) continue;
      const key = word.toLowerCase();
      if (seen.has(key)) continue;

      const transLines = [];
      const defLines = [];
      if (Array.isArray(c.trans)) {
        for (const t of c.trans) {
          if (t.tranCn) transLines.push(t.pos ? `${t.pos}. ${t.tranCn}` : t.tranCn);
          if (t.tranOther && defLines.length < 2) {
            defLines.push(t.pos ? `${t.pos}. ${t.tranOther}` : t.tranOther);
          }
        }
      }
      if (transLines.length === 0) continue;
      seen.add(key);

      const exLines = [];
      if (Array.isArray(c.realExamSentence?.sentences)) {
        for (const s of c.realExamSentence.sentences.slice(0, 1)) {
          if (s.sContent) exLines.push(`${s.sContent}（真题）`);
        }
      }
      if (exLines.length === 0 && Array.isArray(c.sentence?.sentences)) {
        for (const s of c.sentence.sentences.slice(0, 1)) {
          if (s.sContent) exLines.push(s.sCn ? `${s.sContent}\n${s.sCn}` : s.sContent);
        }
      }

      const ph = Array.isArray(c.phrase?.phrases)
        ? c.phrase.phrases
            .slice(0, 3)
            .map((p) => (p.pContent ? `${p.pContent}${p.pCn ? ` ${p.pCn}` : ''}` : ''))
            .filter(Boolean)
        : [];

      const dr = [];
      if (Array.isArray(c.relWord?.rels)) {
        for (const rel of c.relWord.rels) {
          for (const w of (rel.words || []).slice(0, 2)) {
            if (w.hwd && dr.length < 4) {
              dr.push(w.tran ? `${w.hwd} ${w.tran.trim()}` : w.hwd);
            }
          }
        }
      }

      mergeEntry(
        {
          w: word,
          p: (c.usphone || c.ukphone || '').trim(),
          t: transLines.join('\n'),
          d: defLines.join('\n') || undefined,
          m: c.remMethod?.val?.trim() || undefined,
          e: exLines.join('\n') || undefined,
          ph,
          dr,
        },
        def.tag
      );
      wordKeys.push(key);
    } catch {
      // skip
    }
  }

  books.push({
    id: def.id,
    name: def.name,
    description: def.description,
    category: def.category,
    difficulty: def.difficulty,
    words: wordKeys,
  });
  console.log(`[Bundle] ${def.name}: ${wordKeys.length} 词`);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const payload = JSON.stringify({ version: 1, books, dict });
const gz = zlib.gzipSync(Buffer.from(payload, 'utf-8'), { level: 9 });
fs.writeFileSync(OUT_FILE, gz);

const rawMB = (Buffer.byteLength(payload, 'utf-8') / 1024 / 1024).toFixed(2);
const gzMB = (gz.length / 1024 / 1024).toFixed(2);
console.log(
  `\n✅ 已生成去重压缩词库: ${path.relative(ROOT, OUT_FILE)}\n` +
    `   共 ${books.length} 本词书 · ${Object.keys(dict).length.toLocaleString()} 个独立单词\n` +
    `   原始 JSON: ${rawMB} MB -> Gzip 压缩后: ${gzMB} MB`
);
