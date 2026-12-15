import type { Assignment } from './assignment'

// 企業が承認のときに付ける評価（各 1〜5）
export interface Rating {
  speed: number
  care: number
  skill: number
}

export const RATING_MIN = 1
export const RATING_MAX = 5

export function isValidRating(rating: Rating): boolean {
  return [rating.speed, rating.care, rating.skill].every(
    (v) => Number.isInteger(v) && v >= RATING_MIN && v <= RATING_MAX,
  )
}

// 経験の軸が満点になる件数
export const EXPERIENCE_FULL_COUNT = 20

// プロフィールの能力グラフ。各軸は 0〜5（まだ材料が無い軸は null）
export interface SkillProfile {
  // 企業の評価の平均
  speed: number | null
  care: number | null
  skill: number | null
  // 約束を守った割合（退勤まで終えた件数 ÷ それに直前の取り消しと無断欠勤を足した件数）× 5
  trust: number | null
  // 退勤まで終えた件数（EXPERIENCE_FULL_COUNT 件で満点）
  experience: number
  // 評価が付いた件数
  ratedCount: number
}

const round1 = (value: number): number => Math.round(value * 10) / 10

const average = (values: number[]): number | null =>
  values.length === 0 ? null : round1(values.reduce((sum, v) => sum + v, 0) / values.length)

export function summarizeSkill(
  assignments: Pick<Assignment, 'status' | 'cancelKind' | 'rating'>[],
): SkillProfile {
  const ratings = assignments.flatMap((a) => (a.rating ? [a.rating] : []))
  const finished = assignments.filter(
    (a) => a.status === 'completed' || a.status === 'approved',
  ).length
  const broken = assignments.filter(
    (a) => a.status === 'no_show' || (a.status === 'cancelled' && a.cancelKind === 'late'),
  ).length
  return {
    speed: average(ratings.map((r) => r.speed)),
    care: average(ratings.map((r) => r.care)),
    skill: average(ratings.map((r) => r.skill)),
    trust: finished + broken === 0 ? null : round1((finished / (finished + broken)) * 5),
    experience: round1(Math.min(1, finished / EXPERIENCE_FULL_COUNT) * 5),
    ratedCount: ratings.length,
  }
}
