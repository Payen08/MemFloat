import { MaterialDocument, MaterialUnit, SourceType } from '../types';

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Split a paragraph into sentences (supports Chinese and English punctuation).
 */
export function splitIntoSentences(text: string): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const matches = cleaned.match(/[^。！？；.!?\n]+[。！？；.!?]?/g);
  if (!matches) return [cleaned];

  return matches
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Extract heuristic keywords locally (works offline for Keyword Mode).
 */
export function extractLocalKeywords(text: string, maxCount = 6): string[] {
  const candidates: string[] = [];

  // 1. Quoted terms or bold markdown terms
  const quoted = text.match(/[「『“"]([^「」『』“”"\n]{2,12})[」』”"]|\*\*([^*]{2,16})\*\*/g);
  if (quoted) {
    for (const q of quoted) {
      const clean = q.replace(/[「」『』“”"*]/g, '').trim();
      if (clean.length >= 2 && !candidates.includes(clean)) {
        candidates.push(clean);
      }
    }
  }

  // 2. Chinese 2-5 char segments or English words >= 5 chars
  const stripped = text.replace(/[*#`]/g, '');
  const segments = stripped.split(/[，。、！？；：,.!?;:（）()\[\]\s]+/).filter(Boolean);
  for (const seg of segments) {
    if (candidates.length >= maxCount) break;
    const isAscii = /^[A-Za-z0-9-]+$/.test(seg);
    if (isAscii) {
      if (seg.length >= 5 && !candidates.includes(seg)) {
        candidates.push(seg);
      }
    } else if (seg.length >= 2 && seg.length <= 6 && !candidates.includes(seg)) {
      candidates.push(seg);
    } else if (seg.length > 6) {
      // Pick core middle/front 3-4 character phrase
      const sub = seg.slice(0, 4);
      if (!candidates.includes(sub)) candidates.push(sub);
    }
  }

  return candidates.slice(0, maxCount);
}

/**
 * Generate a local outline summary from sentences.
 */
export function buildLocalOutline(heading: string, sentences: string[]): string {
  if (sentences.length === 0) return heading;
  const bullets = sentences.slice(0, 4).map((s, idx) => {
    const trimmed = s.length > 26 ? `${s.slice(0, 26)}…` : s;
    return `${idx + 1}. ${trimmed}`;
  });
  return bullets.join('\n');
}

/**
 * Generate a simple local mnemonic (readable keyword chain / sentence anchors).
 */
export function buildLocalMnemonic(sentences: string[], keywords: string[]): string {
  if (keywords.length >= 2) {
    const cues = keywords
      .map((k) => {
        const trimmed = k.trim();
        if (!trimmed) return '';
        // Never chop English words into 2-letter fragments
        if (/^[A-Za-z0-9'-]+$/.test(trimmed)) return trimmed;
        return trimmed.length <= 4 ? trimmed : trimmed.slice(0, 2);
      })
      .filter(Boolean);
    if (cues.length >= 2) {
      return `【本地提示】关键词串联：${cues.join(' → ')}`;
    }
  }
  const heads = sentences
    .slice(0, 5)
    .map((s) => {
      const clean = s.replace(/^[\d.、\s]+/, '').trim();
      if (/^[A-Za-z]/.test(clean)) {
        return clean.split(/\s+/).slice(0, 2).join(' ');
      }
      return clean.slice(0, 4);
    })
    .filter(Boolean)
    .join(' · ');
  return heads ? `【本地提示】句首定位：${heads}` : '【本地提示】先理解逻辑主干，再逐句复述。';
}

/**
 * Parse raw text/markdown/document into structured MaterialUnits.
 */
export function parseContentToUnits(rawContent: string, fallbackTitle = '正文'): MaterialUnit[] {
  const normalized = rawContent.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const units: MaterialUnit[] = [];

  let currentHeading = fallbackTitle;
  let buffer: string[] = [];

  const flushBuffer = () => {
    const text = buffer.join('\n').trim();
    if (!text) return;
    const sentences = splitIntoSentences(text);
    const keywords = extractLocalKeywords(text);
    const outline = buildLocalOutline(currentHeading, sentences);
    const mnemonic = buildLocalMnemonic(sentences, keywords);

    units.push({
      id: generateId('unit'),
      heading: currentHeading,
      text,
      sentences,
      keywords,
      outline,
      mnemonic,
      mastery: 'unlearned',
      errorCount: 0,
      reviewCount: 0,
    });
    buffer = [];
  };

  const majorHeadingRegex =
    /^(#{1,3}\s+.+|第[一二三四五六七八九十百0-9]+[章节篇条部分套题][^\n]*|[一二三四五六七八九十]+、[^\n]{1,36})$/;
  const subHeadingRegex =
    /^(#{4,6}\s+.+|[0-9]{1,3}[、.．)）]\s*[^\n]{1,36}|[（(][一二三四五六七八九十0-9]{1,3}[)）]\s*[^\n]{1,36}|\*\*[^*\n]{1,32}\*\*)$/;

  let majorHeading = '';

  const isHeadingLine = (line: string): 'major' | 'sub' | null => {
    if (line.length > 48) return null;
    const stripped = line.replace(/^#{1,6}\s+/, '').replace(/^\*\*|\*\*$/g, '').trim();
    // If line contains sentence-ending punctuation with substantial text, it's body prose, not a title
    if (/[。！？!?]/.test(stripped) && stripped.length > 18) return null;
    if (majorHeadingRegex.test(line)) return 'major';
    if (subHeadingRegex.test(line)) return 'sub';
    return null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      // Blank line separates paragraphs into distinct units
      flushBuffer();
      continue;
    }

    const headingKind = isHeadingLine(line);
    if (headingKind) {
      flushBuffer();
      const cleanTitle = line.replace(/^#{1,6}\s+/, '').replace(/^\*\*|\*\*$/g, '').trim();
      if (headingKind === 'major') {
        majorHeading = cleanTitle;
        currentHeading = cleanTitle;
      } else {
        currentHeading = majorHeading ? `${majorHeading} · ${cleanTitle}` : cleanTitle;
      }
    } else {
      buffer.push(line);
    }
  }
  flushBuffer();

  // If the entire text became 1 giant unit (> 320 chars), split by 3 sentences per unit
  if (units.length === 1 && units[0].text.length > 320 && units[0].sentences.length > 4) {
    const big = units[0];
    const chunked: MaterialUnit[] = [];
    for (let i = 0; i < big.sentences.length; i += 3) {
      const slice = big.sentences.slice(i, i + 3);
      const chunkText = slice.join('');
      const keywords = extractLocalKeywords(chunkText);
      const heading = `${big.heading}（${chunked.length + 1}）`;
      chunked.push({
        id: generateId('unit'),
        heading,
        text: chunkText,
        sentences: slice,
        keywords,
        outline: buildLocalOutline(heading, slice),
        mnemonic: buildLocalMnemonic(slice, keywords),
        mastery: 'unlearned',
        errorCount: 0,
        reviewCount: 0,
      });
    }
    return chunked;
  }

  return units.map((u, idx) => ({
    ...u,
    heading: u.heading === fallbackTitle && units.length > 1 ? `${fallbackTitle} · 第 ${idx + 1} 段` : u.heading,
  }));
}

export function createDocumentFromText(
  title: string,
  rawContent: string,
  category = '默认分类',
  sourceType: SourceType = 'text',
  sourceFilePath?: string
): MaterialDocument {
  const cleanTitle = title.trim() || '未命名资料';
  const units = parseContentToUnits(rawContent, cleanTitle);
  const now = Date.now();
  return {
    id: generateId('doc'),
    title: cleanTitle,
    category,
    sourceType,
    sourceFilePath,
    lastSyncedAt: sourceFilePath ? now : undefined,
    rawContent,
    units: units.length > 0
      ? units
      : [
          {
            id: generateId('unit'),
            heading: cleanTitle,
            text: rawContent.trim() || '（空内容）',
            sentences: [rawContent.trim() || '（空内容）'],
            keywords: [],
            outline: cleanTitle,
            mnemonic: '',
            mastery: 'unlearned',
            errorCount: 0,
            reviewCount: 0,
          },
        ],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Re-parse updated file content while preserving mastery progress & AI caches on matched units.
 */
export function mergeUpdatedDocument(
  doc: MaterialDocument,
  newRawContent: string
): MaterialDocument {
  const nextUnits = parseContentToUnits(newRawContent, doc.title);
  if (nextUnits.length === 0) return doc;

  const byExactText = new Map<string, MaterialUnit>();
  const byHeading = new Map<string, MaterialUnit>();
  for (const oldUnit of doc.units) {
    byExactText.set(oldUnit.text.trim(), oldUnit);
    if (!byHeading.has(oldUnit.heading.trim())) {
      byHeading.set(oldUnit.heading.trim(), oldUnit);
    }
  }

  const mergedUnits: MaterialUnit[] = nextUnits.map((u) => {
    const exact = byExactText.get(u.text.trim());
    const matched = exact || byHeading.get(u.heading.trim());
    if (!matched) return u;

    return {
      ...u,
      id: matched.id,
      mastery: matched.mastery,
      errorCount: matched.errorCount,
      reviewCount: matched.reviewCount,
      lastReviewedAt: matched.lastReviewedAt,
      nextReviewAt: matched.nextReviewAt,
      explanation: exact ? matched.explanation : u.explanation,
      mnemonic: exact && matched.mnemonic ? matched.mnemonic : u.mnemonic,
      keywordLinks: exact ? matched.keywordLinks : undefined,
      knowledgeExpand: exact ? matched.knowledgeExpand : undefined,
    };
  });

  const now = Date.now();
  return {
    ...doc,
    rawContent: newRawContent,
    units: mergedUnits,
    lastSyncedAt: now,
    updatedAt: now,
  };
}
