import { DiffResult, DiffToken } from '../types';

const NON_RECITABLE_REGEX = /[^\p{L}\p{N}]/gu;

/**
 * 判断字符是否属于需要背诵/核对的正文字符（中英文文字与数字）。
 * 标点、空格、斜杠 `/`、括号、Markdown 符号等一律视为非正文符号。
 * 实时映射与核对对比共用同一套规则，避免一边忽略、一边判漏。
 */
export function isRecitableChar(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch);
}

export function extractRecitableChars(str: string): string[] {
  return Array.from(str).filter(isRecitableChar);
}

function normalizeForCompare(str: string, ignorePunctuation: boolean): string {
  if (!ignorePunctuation) return str.replace(/\s+/g, '');
  return str.replace(NON_RECITABLE_REGEX, '').toLowerCase();
}

function stripMarkdownForDisplay(raw: string): string {
  return raw.replace(/^\s*[-*•]\s+/gm, '').replace(/`/g, '').replace(/\*\*/g, '');
}

interface IndexedChar {
  cmp: string;
  orig: string;
  gapBefore: string;
}

function buildIndexedChars(
  raw: string,
  ignorePunctuation: boolean
): { chars: IndexedChar[]; trailingGap: string } {
  const chars: IndexedChar[] = [];
  let pendingGap = '';

  for (const ch of Array.from(raw)) {
    const keep = ignorePunctuation ? isRecitableChar(ch) : !/\s/.test(ch);
    if (keep) {
      chars.push({
        cmp: ignorePunctuation ? ch.toLowerCase() : ch,
        orig: ch,
        gapBefore: pendingGap,
      });
      pendingGap = '';
    } else {
      pendingGap += ch;
    }
  }
  return { chars, trailingGap: pendingGap };
}

function joinIndexedSpan(chars: IndexedChar[], indices: number[]): string {
  let out = '';
  for (let k = 0; k < indices.length; k++) {
    const item = chars[indices[k]];
    out += k === 0 ? item.orig : item.gapBefore + item.orig;
  }
  return out;
}

/**
 * Align parallel enumeration items (separated by `、`) in expectedRaw to match
 * the order the user wrote them, so swapping e.g. `客观性、普遍性` -> `普遍性、客观性`
 * is NOT penalized as missing + extra.
 */
function alignParallelLists(expectedRaw: string, actualRaw: string): string {
  const cleanActual = normalizeForCompare(actualRaw, true);
  // Match 2+ items separated by `、`
  return expectedRaw.replace(
    /([\u4e00-\u9fa5A-Za-z0-9*`]+(?:、[\u4e00-\u9fa5A-Za-z0-9*`]+)+)/g,
    (match) => {
      const rawItems = match.split('、');
      if (rawItems.length < 2) return match;

      // Separate any leading prefix attached to rawItems[0] (e.g. `联系具有**客观性` or `联系具有客观性`)
      let prefix = '';
      let firstItem = rawItems[0];
      const secondCleanLen = normalizeForCompare(rawItems[1], true).length;

      if (firstItem.includes('**')) {
        const lastBold = firstItem.lastIndexOf('**');
        const before = firstItem.slice(0, lastBold);
        const after = firstItem.slice(lastBold + 2);
        if (after.length > 0) {
          prefix = before;
          firstItem = after;
        }
      } else {
        const firstClean = normalizeForCompare(firstItem, true);
        if (secondCleanLen >= 2 && firstClean.length > secondCleanLen) {
          // Try matching suffix of firstItem with similar length to secondItem
          for (
            let tryLen = Math.min(firstClean.length - 1, secondCleanLen + 2);
            tryLen >= Math.max(2, secondCleanLen - 1);
            tryLen--
          ) {
            const candidate = firstClean.slice(firstClean.length - tryLen);
            if (cleanActual.includes(candidate)) {
              prefix = firstItem.slice(0, firstItem.length - tryLen);
              firstItem = firstItem.slice(firstItem.length - tryLen);
              break;
            }
          }
        }
      }

      const items = [firstItem, ...rawItems.slice(1)];
      const positioned = items.map((item, origIdx) => {
        const cleanItem = normalizeForCompare(item, true);
        const pos = cleanItem ? cleanActual.indexOf(cleanItem) : -1;
        return { item, origIdx, pos };
      });

      const foundCount = positioned.filter((p) => p.pos !== -1).length;
      if (foundCount < 2) return match;

      const found = positioned.filter((p) => p.pos !== -1).sort((a, b) => a.pos - b.pos);
      let fIdx = 0;
      const reordered = positioned.map((p) => (p.pos !== -1 ? found[fIdx++].item : p.item));
      return `${prefix}${reordered.join('、')}`;
    }
  );
}

/**
 * Character-level LCS diff with:
 * 1. Parallel enumeration (`、`) order tolerance
 * 2. Smart transposition/swap deduplication so swapped words aren't double-penalized
 */
export function computeReciteDiff(
  expectedRaw: string,
  actualRaw: string,
  ignorePunctuation = true
): DiffResult {
  const alignedExpected = ignorePunctuation
    ? alignParallelLists(expectedRaw, actualRaw)
    : expectedRaw;

  const displayExpected = ignorePunctuation
    ? stripMarkdownForDisplay(alignedExpected)
    : alignedExpected;

  const expIndexed = buildIndexedChars(displayExpected, ignorePunctuation);
  const actIndexed = buildIndexedChars(actualRaw, ignorePunctuation);
  const exp = expIndexed.chars;
  const act = actIndexed.chars;

  const m = exp.length;
  const n = act.length;

  if (m === 0) {
    const extraText = act.length > 0 ? joinIndexedSpan(act, act.map((_, k) => k)) : '';
    return {
      tokens: extraText ? [{ type: 'extra', text: extraText }] : [],
      accuracy: extraText ? 0 : 100,
      missingCount: 0,
      extraCount: n,
      wrongCount: 0,
      totalExpected: 0,
    };
  }

  // Build DP table for LCS
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (exp[i].cmp === act[j].cmp) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  // Backtrack to raw operations
  const rawOps: Array<
    | { op: 'equal'; expIdx: number; char: string }
    | { op: 'missing'; expIdx: number; char: string }
    | { op: 'extra'; actIdx: number; char: string }
  > = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (exp[i].cmp === act[j].cmp) {
      rawOps.push({ op: 'equal', expIdx: i, char: exp[i].cmp });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ op: 'missing', expIdx: i, char: exp[i].cmp });
      i++;
    } else {
      rawOps.push({ op: 'extra', actIdx: j, char: act[j].cmp });
      j++;
    }
  }
  while (i < m) {
    rawOps.push({ op: 'missing', expIdx: i, char: exp[i].cmp });
    i++;
  }
  while (j < n) {
    rawOps.push({ op: 'extra', actIdx: j, char: act[j].cmp });
    j++;
  }

  // Merge consecutive ops and pair adjacent missing+extra into "wrong",
  // restoring original spacing, punctuation, and casing for readability.
  const tokens: DiffToken[] = [];
  const pushEqual = (text: string) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === 'equal') {
      prev.text += text;
    } else {
      tokens.push({ type: 'equal', text });
    }
  };

  let idx = 0;
  let equalCount = 0;
  let missingCount = 0;
  let extraCount = 0;
  let wrongCount = 0;

  // Also collect all missing/extra chars to detect cross-region transpositions (语序调换)
  const missingFreq = new Map<string, number>();
  const extraFreq = new Map<string, number>();

  while (idx < rawOps.length) {
    const current = rawOps[idx];
    if (current.op === 'equal') {
      let buf = '';
      while (idx < rawOps.length && rawOps[idx].op === 'equal') {
        const op = rawOps[idx] as { op: 'equal'; expIdx: number; char: string };
        buf += exp[op.expIdx].gapBefore + exp[op.expIdx].orig;
        equalCount++;
        idx++;
      }
      pushEqual(buf);
    } else {
      const missIndices: number[] = [];
      const extraIndices: number[] = [];
      while (idx < rawOps.length && rawOps[idx].op !== 'equal') {
        const op = rawOps[idx];
        if (op.op === 'missing') {
          missIndices.push(op.expIdx);
          missingFreq.set(op.char, (missingFreq.get(op.char) || 0) + 1);
        } else if (op.op === 'extra') {
          extraIndices.push(op.actIdx);
          extraFreq.set(op.char, (extraFreq.get(op.char) || 0) + 1);
        }
        idx++;
      }

      if (missIndices.length > 0 && extraIndices.length > 0) {
        pushEqual(exp[missIndices[0]].gapBefore);
        const pairLen = Math.min(missIndices.length, extraIndices.length);
        tokens.push({
          type: 'wrong',
          text: joinIndexedSpan(act, extraIndices.slice(0, pairLen)),
          expected: joinIndexedSpan(exp, missIndices.slice(0, pairLen)),
        });
        wrongCount += pairLen;
        if (missIndices.length > pairLen) {
          pushEqual(exp[missIndices[pairLen]].gapBefore);
          tokens.push({
            type: 'missing',
            text: joinIndexedSpan(exp, missIndices.slice(pairLen)),
          });
          missingCount += missIndices.length - pairLen;
        }
        if (extraIndices.length > pairLen) {
          tokens.push({
            type: 'extra',
            text: joinIndexedSpan(act, extraIndices.slice(pairLen)),
          });
          extraCount += extraIndices.length - pairLen;
        }
      } else if (missIndices.length > 0) {
        pushEqual(exp[missIndices[0]].gapBefore);
        tokens.push({
          type: 'missing',
          text: joinIndexedSpan(exp, missIndices),
        });
        missingCount += missIndices.length;
      } else if (extraIndices.length > 0) {
        tokens.push({
          type: 'extra',
          text: joinIndexedSpan(act, extraIndices),
        });
        extraCount += extraIndices.length;
      }
    }
  }

  pushEqual(expIndexed.trailingGap);

  // Count transposed characters (appeared in both missing & extra -> word-order swap, not true omission)
  let transposedCount = 0;
  for (const [ch, mCnt] of missingFreq.entries()) {
    const eCnt = extraFreq.get(ch) || 0;
    if (eCnt > 0) {
      transposedCount += Math.min(mCnt, eCnt);
    }
  }

  // Effective counts without double-penalizing transpositions
  const effectiveMissing = Math.max(0, missingCount - transposedCount);
  const effectiveExtra = Math.max(0, extraCount - transposedCount);
  const penalty =
    wrongCount +
    effectiveMissing +
    effectiveExtra * 0.4 +
    transposedCount * 0.2;

  const accuracy =
    equalCount === m && extraCount === 0
      ? 100
      : Math.max(0, Math.min(100, Math.round(((m - penalty) / m) * 100)));

  return {
    tokens,
    accuracy,
    missingCount: effectiveMissing,
    extraCount: effectiveExtra,
    wrongCount,
    totalExpected: m,
  };
}
