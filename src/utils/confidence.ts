// src/utils/confidence.ts
// ─────────────────────────────────────────────────────────────────────────────
// Логика «Светофора» (Traffic Light) — в одном месте для всего приложения.
// Её используют бейдж ConfidenceBadge, фильтры и счётчики в таблице валидации,
// поэтому пороги гарантированно одинаковые везде.
// ─────────────────────────────────────────────────────────────────────────────

export type ConfidenceLevel = 'high' | 'medium' | 'low'

/** Порог «зелёного» уровня: совпадает с MATCH_AUTO_THRESHOLD на сервере (>= 0.85) */
export const HIGH_THRESHOLD = 0.85
/** Порог «жёлтого» уровня: совпадает с MATCH_REVIEW_THRESHOLD на сервере (>= 0.70) */
export const MEDIUM_THRESHOLD = 0.70

/**
 * Определяет цвет светофора по уверенности модели (от 0 до 1).
 *   >= 85%  → 'high'   (зелёный, AUTO)
 *   70–85%  → 'medium' (жёлтый, NEEDS_REVIEW)
 *   < 70%   → 'low'    (красный, UNMATCHED), а также если кандидат не найден (null)
 */
export function getConfidenceLevel(score?: number | null): ConfidenceLevel {
  if (score == null) return 'low'
  if (score >= HIGH_THRESHOLD) return 'high'
  if (score >= MEDIUM_THRESHOLD) return 'medium'
  return 'low'
}

/** Перевод уверенности в проценты для отображения: 0.923 → "92%" */
export function formatPercent(score?: number | null): string {
  return score == null ? '—' : `${Math.round(score * 100)}%`
}

