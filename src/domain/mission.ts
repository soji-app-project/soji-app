import { distanceKm, isWithinBounds, type GeoBounds, type GeoPoint } from './geo'
import { meetsRank, type Rank } from './rank'

// 清掃の案件（時刻はすべてエポックミリ秒）
export interface Mission {
  id: string
  companyName: string
  siteName: string
  title: string
  description: string
  area: string
  // 建物名と階まで含めた住所（地図で現場を探すときの検索語になる）
  address: string
  nearestStation: string
  walkMinutes: number
  // 現場の位置
  lat: number
  lng: number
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
  // 地図の表示範囲に入る案件だけに絞る
  bounds?: GeoBounds
  // ある地点から半径 radiusKm 以内の案件だけに絞る
  near?: { center: GeoPoint; radiusKm: number }
}

export function matchesFilter(mission: Mission, filter: MissionFilter): boolean {
  if (filter.area !== undefined && mission.area !== filter.area) return false
  if (filter.minRewardYen !== undefined && mission.rewardYen < filter.minRewardYen) return false
  if (filter.maxWalkMinutes !== undefined && mission.walkMinutes > filter.maxWalkMinutes)
    return false
  if (filter.workerRank !== undefined && !meetsRank(filter.workerRank, mission.requiredRank))
    return false
  if (filter.bounds !== undefined && !isWithinBounds(mission, filter.bounds)) return false
  if (filter.near !== undefined && distanceKm(filter.near.center, mission) > filter.near.radiusKm)
    return false
  return true
}

// 2 つの案件の時間帯が重なるか（片方の終了ともう片方の開始が同じ時刻なら重ならない）
export function overlapsInTime(a: Mission, b: Mission): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt
}

// 応募を受け付けるのは開始時刻まで
export function isOpenForApplication(mission: Mission, now: number): boolean {
  return now < mission.startsAt
}
