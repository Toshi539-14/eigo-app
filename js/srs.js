// 単語の間隔反復（SRS）。SM-2 を簡単にしたもの。
// grade: 0 = 忘れた, 1 = あやしい, 2 = 覚えた
import { today, addDays } from './store.js';

export function review(card, grade, now = today()) {
  const c = { iv: 0, ef: 2.5, reps: 0, lapses: 0, first: now, ...card };
  if (grade === 0) {
    c.reps = 0;
    c.lapses += 1;
    c.ef = Math.max(1.3, c.ef - 0.2);
    c.iv = 1;
  } else if (grade === 1) {
    c.ef = Math.max(1.3, c.ef - 0.15);
    c.iv = c.reps === 0 ? 1 : Math.max(2, Math.round(c.iv * 1.2));
    c.reps += 1;
  } else {
    c.iv = c.reps === 0 ? 1 : c.reps === 1 ? 3 : Math.round(c.iv * c.ef);
    c.reps += 1;
  }
  c.due = addDays(now, c.iv);
  c.last = Date.now();
  return c;
}

// 覚え具合の目安
export function stage(card) {
  if (!card) return 'new';
  if (card.iv >= 21) return 'mature';   // 定着
  if (card.iv >= 4) return 'young';     // 覚えかけ
  return 'learning';                     // 学習中
}
