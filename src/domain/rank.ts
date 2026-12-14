// スキルランク（左ほど低い）
export const RANKS = ['C', 'B', 'A', 'S'] as const
export type Rank = (typeof RANKS)[number]

export function isRank(value: string): value is Rank {
  return (RANKS as readonly string[]).includes(value)
}

// ワーカーのランクが案件の必要ランク以上か
export function meetsRank(workerRank: Rank, requiredRank: Rank): boolean {
  return RANKS.indexOf(workerRank) >= RANKS.indexOf(requiredRank)
}
