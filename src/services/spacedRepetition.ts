import { MasteryLevel, MaterialDocument, MaterialUnit } from '../types';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Compute next review timestamp based on mastery level, error history, and review count.
 */
export function scheduleNextReview(
  unit: MaterialUnit,
  newMastery: MasteryLevel,
  hadError = false
): MaterialUnit {
  const now = Date.now();
  const reviewCount = (unit.reviewCount || 0) + 1;
  const errorCount = (unit.errorCount || 0) + (hadError || newMastery === 'unlearned' ? 1 : 0);

  let intervalMs = 10 * MINUTE;
  if (newMastery === 'unlearned') {
    intervalMs = 5 * MINUTE;
  } else if (newMastery === 'unfamiliar') {
    intervalMs = reviewCount <= 1 ? 30 * MINUTE : 4 * HOUR;
  } else {
    // Mastered: adaptive expanding interval (1d -> 3d -> 7d -> 15d -> 30d)
    const steps = [1 * DAY, 3 * DAY, 7 * DAY, 15 * DAY, 30 * DAY];
    const idx = Math.min(steps.length - 1, Math.max(0, reviewCount - 1));
    intervalMs = steps[idx];
  }

  return {
    ...unit,
    mastery: newMastery,
    reviewCount,
    errorCount,
    lastReviewedAt: now,
    nextReviewAt: now + intervalMs,
  };
}

export interface ReviewQueueItem {
  documentId: string;
  documentTitle: string;
  unitIndex: number;
  unit: MaterialUnit;
  priority: number;
  reason: string;
}

/**
 * Build adaptive priority queue for 专项复习 (未掌握 / 易错 / 到期复习).
 */
export function buildAdaptiveReviewQueue(documents: MaterialDocument[]): ReviewQueueItem[] {
  const now = Date.now();
  const items: ReviewQueueItem[] = [];

  for (const doc of documents) {
    doc.units.forEach((unit, unitIndex) => {
      let priority = 0;
      const reasons: string[] = [];

      if (unit.mastery === 'unlearned') {
        priority += 50;
        reasons.push('不会背');
      } else if (unit.mastery === 'unfamiliar') {
        priority += 30;
        reasons.push('不熟悉');
      }

      if (unit.errorCount >= 2) {
        priority += unit.errorCount * 8;
        reasons.push(`易错(${unit.errorCount}次)`);
      }

      if (unit.nextReviewAt && unit.nextReviewAt <= now) {
        priority += 25;
        reasons.push('已到复习时间');
      }

      if (priority > 0) {
        items.push({
          documentId: doc.id,
          documentTitle: doc.title,
          unitIndex,
          unit,
          priority,
          reason: reasons.join(' · '),
        });
      }
    });
  }

  return items.sort((a, b) => b.priority - a.priority);
}
