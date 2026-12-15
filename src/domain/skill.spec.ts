import { describe, expect, it } from 'vitest'
import { EXPERIENCE_FULL_COUNT, isValidRating, summarizeSkill } from './skill'

const rated = (speed: number, care: number, skill: number) => ({
  status: 'approved' as const,
  cancelKind: null,
  rating: { speed, care, skill },
})
const plain = (status: 'approved' | 'completed' | 'no_show' | 'applied' | 'working') => ({
  status,
  cancelKind: null,
  rating: null,
})

describe('isValidRating', () => {
  it('正常系: 3 つとも 1〜5 の整数の場合、true を返すこと', () => {
    expect(isValidRating({ speed: 1, care: 5, skill: 3 })).toBe(true)
  })

  it('異常系: 0・6・小数が混じる場合、false を返すこと', () => {
    expect(isValidRating({ speed: 0, care: 5, skill: 3 })).toBe(false)
    expect(isValidRating({ speed: 1, care: 6, skill: 3 })).toBe(false)
    expect(isValidRating({ speed: 1, care: 5, skill: 2.5 })).toBe(false)
  })
})

describe('summarizeSkill', () => {
  it('境界値: 記録が無い場合、評価と信頼は null、経験は 0 になること', () => {
    expect(summarizeSkill([])).toEqual({
      speed: null,
      care: null,
      skill: null,
      trust: null,
      experience: 0,
      ratedCount: 0,
    })
  })

  it('正常系: 評価が付いた記録がある場合、軸ごとの平均を小数 1 桁で返すこと', () => {
    const profile = summarizeSkill([rated(5, 4, 3), rated(4, 4, 4), rated(4, 5, 3)])

    expect(profile).toMatchObject({ speed: 4.3, care: 4.3, skill: 3.3, ratedCount: 3 })
  })

  it('正常系: 評価が付かずに確定した記録は、評価の平均に数えず、経験には数えること', () => {
    const profile = summarizeSkill([rated(5, 5, 5), plain('approved'), plain('completed')])

    expect(profile.speed).toBe(5)
    expect(profile.ratedCount).toBe(1)
    expect(profile.experience).toBe(0.8)
  })

  it('正常系: 無断欠勤と直前の取り消しがある場合、守った割合に 5 を掛けた値を信頼にすること', () => {
    const profile = summarizeSkill([
      plain('approved'),
      plain('approved'),
      plain('approved'),
      plain('no_show'),
      { status: 'cancelled', cancelKind: 'late', rating: null },
    ])

    expect(profile.trust).toBe(3)
  })

  it('境界値: 無料の期限内の取り消しと、これからの予定は、信頼に数えないこと', () => {
    const profile = summarizeSkill([
      plain('approved'),
      { status: 'cancelled', cancelKind: 'free', rating: null },
      plain('applied'),
      plain('working'),
    ])

    expect(profile.trust).toBe(5)
  })

  it('境界値: 終えた件数が満点の件数ちょうど・それを超える場合、経験は 5 になること', () => {
    const full = Array.from({ length: EXPERIENCE_FULL_COUNT }, () => plain('approved'))

    expect(summarizeSkill(full).experience).toBe(5)
    expect(summarizeSkill([...full, plain('approved')]).experience).toBe(5)
  })
})
