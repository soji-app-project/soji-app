import { meetsRank, type Rank } from './rank'

// 清掃の案件（時刻はすべてエポックミリ秒）
export interface Mission {
  id: string
  companyName: string
  siteName: string
  title: string
  description: string
  area: string
  nearestStation: string
  walkMinutes: number
  rewardYen: number
  requiredRank: Rank
  startsAt: number
  endsAt: number
  capacity: number
  // 現場の QR に埋め込む到着確認コード
  checkinCode: string
}

export interface MissionFilter {
  area?: string
  minRewardYen?: number
  maxWalkMinutes?: number
  // このランクのワーカーが応募できる案件だけに絞る
  workerRank?: Rank
}

export function matchesFilter(mission: Mission, filter: MissionFilter): boolean {
  if (filter.area !== undefined && mission.area !== filter.area) return false
  if (filter.minRewardYen !== undefined && mission.rewardYen < filter.minRewardYen) return false
  if (filter.maxWalkMinutes !== undefined && mission.walkMinutes > filter.maxWalkMinutes)
    return false
  if (filter.workerRank !== undefined && !meetsRank(filter.workerRank, mission.requiredRank))
    return false
  return true
}

// 応募を受け付けるのは開始時刻まで
export function isOpenForApplication(mission: Mission, now: number): boolean {
  return now < mission.startsAt
}
