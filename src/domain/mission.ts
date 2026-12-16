import { distanceKm, isWithinBounds, type GeoBounds, type GeoPoint } from './geo'
import { meetsRank, type Rank } from './rank'
import { judgeReportPlan, type ReportPlanError } from './report'

// 交通費の出し方。none: 出さない / flat: 一律の額 / capped: 実費を上限まで
export const TRANSPORT_KINDS = ['none', 'flat', 'capped'] as const
export type TransportKind = (typeof TRANSPORT_KINDS)[number]

export function isTransportKind(value: string): value is TransportKind {
  return (TRANSPORT_KINDS as readonly string[]).includes(value)
}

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
  // 掲載した企業（どの企業のものでもない案件は null。見本の案件は見本の企業）
  companyId: string | null
  // 企業が募集を締め切った時刻（締め切っていなければ null）
  closedAt: number | null
  // 交通費の出し方と額（flat は一律の額、capped は実費の上限。none のときは 0）
  transportKind: TransportKind
  transportYen: number
  // 完了チェックシートの項目（退勤までにワーカーがチェックする）
  checklist: string[]
  // 作業前と作業後の写真を撮る場所
  photoSpots: string[]
  // 清掃する範囲の広さ（平方メートル。分からなければ null。見積もりのための記録に使う）
  floorAreaM2: number | null
  // 内容の版。企業が内容を変えるたびに 1 つ進む（応募した人が見ていた内容と同じかを確かめるのに使う）
  revision: number
}

export interface MissionFilter {
  area?: string
  // 駅名・エリア・住所（都道府県を含む）・店舗名・作業名のどれかに含まれる語（空白で区切ると、すべてを含むものに絞る）
  keyword?: string
  minRewardYen?: number
  maxWalkMinutes?: number
  // このランクのワーカーが応募できる案件だけに絞る
  workerRank?: Rank
  // 地図の表示範囲に入る案件だけに絞る
  bounds?: GeoBounds
  // ある地点から半径 radiusKm 以内の案件だけに絞る
  near?: { center: GeoPoint; radiusKm: number }
}

// 全角・半角と大文字・小文字の違いを無視して比べるための形にする
function normalizeText(text: string): string {
  return text.normalize('NFKC').toLowerCase()
}

// 検索語を、比べる語の並びにする（「新宿駅」は駅名の「新宿」に当たるよう、末尾の「駅」を外す）
export function keywordTerms(keyword: string): string[] {
  return normalizeText(keyword)
    .split(/\s+/)
    .map((term) => (term.length > 1 && term.endsWith('駅') ? term.slice(0, -1) : term))
    .filter((term) => term !== '')
}

export function matchesKeyword(
  mission: Pick<
    Mission,
    'area' | 'address' | 'nearestStation' | 'companyName' | 'siteName' | 'title'
  >,
  keyword: string,
): boolean {
  const haystack = normalizeText(
    [
      mission.area,
      mission.address,
      mission.nearestStation,
      mission.companyName,
      mission.siteName,
      mission.title,
    ].join('\n'),
  )
  return keywordTerms(keyword).every((term) => haystack.includes(term))
}

export function matchesFilter(mission: Mission, filter: MissionFilter): boolean {
  if (filter.area !== undefined && mission.area !== filter.area) return false
  if (filter.keyword !== undefined && !matchesKeyword(mission, filter.keyword)) return false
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
  transportKind: TransportKind
  transportYen: number
  checklist: string[]
  photoSpots: string[]
  floorAreaM2: number | null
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
// 交通費の額（一律の額・実費の上限）の上限
export const MAX_TRANSPORT_YEN = 5000
// 広さの上限（平方メートル）
export const MAX_FLOOR_AREA_M2 = 100_000

// その時間帯の案件に付けられる報酬の下限（1 円未満は切り上げ）
export function minimumRewardYen(startsAt: number, endsAt: number): number {
  return Math.ceil((MIN_HOURLY_YEN * (endsAt - startsAt)) / HOUR_MS)
}

export type MissionDraftError =
  | 'START_TOO_SOON'
  | 'DURATION_OUT_OF_RANGE'
  | 'REWARD_BELOW_MINIMUM'
  | 'CAPACITY_OUT_OF_RANGE'
  | 'TRANSPORT_OUT_OF_RANGE'
  | 'FLOOR_AREA_OUT_OF_RANGE'
  | ReportPlanError

// 登録・変更の内容が決まりに合っているか（合っていれば null）
export function judgeMissionDraft(draft: MissionDraft, now: number): MissionDraftError | null {
  if (draft.startsAt < now + MISSION_LEAD_MS) return 'START_TOO_SOON'
  const duration = draft.endsAt - draft.startsAt
  if (duration < MISSION_MIN_MS || duration > MISSION_MAX_MS) return 'DURATION_OUT_OF_RANGE'
  if (draft.rewardYen < minimumRewardYen(draft.startsAt, draft.endsAt))
    return 'REWARD_BELOW_MINIMUM'
  if (draft.capacity < MISSION_MIN_CAPACITY || draft.capacity > MISSION_MAX_CAPACITY)
    return 'CAPACITY_OUT_OF_RANGE'
  // 交通費を出すなら 1 円以上・上限以内。出さないなら額は 0（下限の判定に交通費は含めない）
  const transportOk =
    draft.transportKind === 'none'
      ? draft.transportYen === 0
      : draft.transportYen >= 1 && draft.transportYen <= MAX_TRANSPORT_YEN
  if (!transportOk) return 'TRANSPORT_OUT_OF_RANGE'
  if (
    draft.floorAreaM2 !== null &&
    (!Number.isInteger(draft.floorAreaM2) ||
      draft.floorAreaM2 < 1 ||
      draft.floorAreaM2 > MAX_FLOOR_AREA_M2)
  )
    return 'FLOOR_AREA_OUT_OF_RANGE'
  return judgeReportPlan(draft)
}

// 退勤のときに決まる交通費。一律ならその額、実費なら申告した額を上限まで
export function transportPayYen(
  mission: Pick<Mission, 'transportKind' | 'transportYen'>,
  claimedYen: number,
): number {
  if (mission.transportKind === 'none') return 0
  if (mission.transportKind === 'flat') return mission.transportYen
  return Math.min(Math.max(0, Math.floor(claimedYen)), mission.transportYen)
}

// 自動で補充する見本の案件の ID の先頭（企業が登録した案件の ID は UUID なので重ならない）
export const SEEDED_MISSION_ID_PREFIX = 'demo-'

export function isSeededMissionId(missionId: string): boolean {
  return missionId.startsWith(SEEDED_MISSION_ID_PREFIX)
}

export type MissionChangeError = 'SEEDED_MISSION' | 'ENDED' | 'CLOSED' | 'HAS_APPLICANTS'

// 企業が内容を変更できるか。応募した人がいる案件は、条件を後から変えられない
// 自動で補充する見本の案件は、だれでも入れる見本の企業の持ち物なので、変更も締め切りもできない
// （お試しの人が到着確認を試せる案件を、ほかの人が無くせないようにする）
export function judgeMissionChange(
  mission: Pick<Mission, 'id' | 'startsAt' | 'closedAt'>,
  appliedCount: number,
  now: number,
): MissionChangeError | null {
  if (isSeededMissionId(mission.id)) return 'SEEDED_MISSION'
  if (now >= mission.startsAt) return 'ENDED'
  if (mission.closedAt !== null) return 'CLOSED'
  if (appliedCount > 0) return 'HAS_APPLICANTS'
  return null
}

// 企業が募集を締め切れるか（締め切っても、応募済みの人の予定はそのまま残る）
export function judgeMissionClose(
  mission: Pick<Mission, 'id' | 'startsAt' | 'closedAt'>,
  now: number,
): 'SEEDED_MISSION' | 'ENDED' | 'CLOSED' | null {
  if (isSeededMissionId(mission.id)) return 'SEEDED_MISSION'
  if (now >= mission.startsAt) return 'ENDED'
  if (mission.closedAt !== null) return 'CLOSED'
  return null
}

// 企業からオファーが届いている案件を先に並べる（それぞれの中の順番は変えない）
export function offeredFirst<T extends { id: string }>(
  missions: T[],
  offeredIds: Set<string>,
): T[] {
  return [
    ...missions.filter((m) => offeredIds.has(m.id)),
    ...missions.filter((m) => !offeredIds.has(m.id)),
  ]
}
