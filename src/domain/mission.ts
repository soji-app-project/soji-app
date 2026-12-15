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
  // 掲載した企業（見本の案件は null）
  companyId: string | null
  // 企業が募集を締め切った時刻（締め切っていなければ null）
  closedAt: number | null
  // 内容の版。企業が内容を変えるたびに 1 つ進む（応募した人が見ていた内容と同じかを確かめるのに使う）
  revision: number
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

// 応募を受け付けるのは開始時刻まで。企業が募集を締め切ったあとは受け付けない
export function isOpenForApplication(mission: Mission, now: number): boolean {
  return mission.closedAt === null && now < mission.startsAt
}

// 企業が案件を登録・変更するときに入力する内容
export interface MissionDraft {
  // 作業する場所（階・部屋など）
  siteName: string
  title: string
  description: string
  rewardYen: number
  requiredRank: Rank
  startsAt: number
  endsAt: number
  capacity: number
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS

// 開始のどれだけ前までに掲載しなければならないか
export const MISSION_LEAD_MS = HOUR_MS
// 作業時間の下限と上限（6 時間を超えると休憩を挟む決まりになるので、いまは 6 時間まで）
export const MISSION_MIN_MS = 30 * MINUTE_MS
export const MISSION_MAX_MS = 6 * HOUR_MS
// 報酬を時給に直したときの下限（東京都の最低賃金。改定のたびに直す）
export const MIN_HOURLY_YEN = 1226
export const MISSION_MIN_CAPACITY = 1
export const MISSION_MAX_CAPACITY = 20

// その時間帯の案件に付けられる報酬の下限（1 円未満は切り上げ）
export function minimumRewardYen(startsAt: number, endsAt: number): number {
  return Math.ceil((MIN_HOURLY_YEN * (endsAt - startsAt)) / HOUR_MS)
}

export type MissionDraftError =
  'START_TOO_SOON' | 'DURATION_OUT_OF_RANGE' | 'REWARD_BELOW_MINIMUM' | 'CAPACITY_OUT_OF_RANGE'

// 登録・変更の内容が決まりに合っているか（合っていれば null）
export function judgeMissionDraft(draft: MissionDraft, now: number): MissionDraftError | null {
  if (draft.startsAt < now + MISSION_LEAD_MS) return 'START_TOO_SOON'
  const duration = draft.endsAt - draft.startsAt
  if (duration < MISSION_MIN_MS || duration > MISSION_MAX_MS) return 'DURATION_OUT_OF_RANGE'
  if (draft.rewardYen < minimumRewardYen(draft.startsAt, draft.endsAt))
    return 'REWARD_BELOW_MINIMUM'
  if (draft.capacity < MISSION_MIN_CAPACITY || draft.capacity > MISSION_MAX_CAPACITY)
    return 'CAPACITY_OUT_OF_RANGE'
  return null
}

export type MissionChangeError = 'ENDED' | 'CLOSED' | 'HAS_APPLICANTS'

// 企業が内容を変更できるか。応募した人がいる案件は、条件を後から変えられない
export function judgeMissionChange(
  mission: Pick<Mission, 'startsAt' | 'closedAt'>,
  appliedCount: number,
  now: number,
): MissionChangeError | null {
  if (now >= mission.startsAt) return 'ENDED'
  if (mission.closedAt !== null) return 'CLOSED'
  if (appliedCount > 0) return 'HAS_APPLICANTS'
  return null
}

// 企業が募集を締め切れるか（締め切っても、応募済みの人の予定はそのまま残る）
export function judgeMissionClose(
  mission: Pick<Mission, 'startsAt' | 'closedAt'>,
  now: number,
): 'ENDED' | 'CLOSED' | null {
  if (now >= mission.startsAt) return 'ENDED'
  if (mission.closedAt !== null) return 'CLOSED'
  return null
}
