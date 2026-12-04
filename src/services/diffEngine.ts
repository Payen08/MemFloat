import { DiffResult, DiffToken } from '../types';

const PUNCTUATION_REGEX = /[\s*`#_~，。、！？；：“”‘’（）()【】\[\]《》<>.,!?;:'"—\-…·]/g;

function normalizeForCompare(str: string, ignorePunctuation: boolean): string {
  if (!ignorePunctuation) return str.replace(/\s+/g, '');
  return str.replace(PUNCTUATION_REGEX, '').toLowerCase();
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

  const exp = normalizeForCompare(alignedExpected, ignorePunctuation);
  const act = normalizeForCompare(actualRaw, ignorePunctuation);

  const m = exp.length;
  const n = act.length;

  if (m === 0) {
    return {
      tokens: act ? [{ type: 'extra', text: act }] : [],
      accuracy: act ? 0 : 100,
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
      if (exp[i] === act[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  // Backtrack to raw operations
  const rawOps: Array<{ op: 'equal' | 'missing' | 'extra'; char: string }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (exp[i] === act[j]) {
      rawOps.push({ op: 'equal', char: exp[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ op: 'missing', char: exp[i] });
      i++;
    } else {
      rawOps.push({ op: 'extra', char: act[j] });
      j++;
    }
  }
  while (i < m) rawOps.push({ op: 'missing', char: exp[i++] });
  while (j < n) rawOps.push({ op: 'extra', char: act[j++] });

  // Merge consecutive ops and pair adjacent missing+extra into "wrong"
  const tokens: DiffToken[] = [];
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
        buf += rawOps[idx].char;
        equalCount++;
        idx++;
      }
      tokens.push({ type: 'equal', text: buf });
    } else {
      let missBuf = '';
      let extraBuf = '';
      while (idx < rawOps.length && rawOps[idx].op !== 'equal') {
        if (rawOps[idx].op === 'missing') {
          missBuf += rawOps[idx].char;
          missingFreq.set(rawOps[idx].char, (missingFreq.get(rawOps[idx].char) || 0) + 1);
        } else {
          extraBuf += rawOps[idx].char;
          extraFreq.set(rawOps[idx].char, (extraFreq.get(rawOps[idx].char) || 0) + 1);
        }
        idx++;
      }

      if (missBuf && extraBuf) {
        const pairLen = Math.min(missBuf.length, extraBuf.length);
        tokens.push({
          type: 'wrong',
          text: extraBuf.slice(0, pairLen),
          expected: missBuf.slice(0, pairLen),
        });
        wrongCount += pairLen;
        if (missBuf.length > pairLen) {
          const rem = missBuf.slice(pairLen);
          tokens.push({ type: 'missing', text: rem });
          missingCount += rem.length;
        }
        if (extraBuf.length > pairLen) {
          const rem = extraBuf.slice(pairLen);
          tokens.push({ type: 'extra', text: rem });
          extraCount += rem.length;
        }
      } else if (missBuf) {
        tokens.push({ type: 'missing', text: missBuf });
        missingCount += missBuf.length;
      } else if (extraBuf) {
        tokens.push({ type: 'extra', text: extraBuf });
        extraCount += extraBuf.length;
      }
    }
  }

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
