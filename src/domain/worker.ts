import type { KycStatus } from './admin'
import type { Rank } from './rank'

export interface Worker {
  id: string
  name: string
  rank: Rank
  // 無断欠勤を防ぐための持ち点（0〜100。運営が記録つきで増減する）
  stamina: number
  // 本人確認の状態（運営が記録する）
  kycStatus: KycStatus
  createdAt: number
}
