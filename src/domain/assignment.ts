import { isOpenForApplication, transportPayYen, type Mission } from './mission'
import { meetsRank } from './rank'
import { judgeDoneReport, normalizeChecked, type Photo, type ReportError } from './report'
import { isValidRating, type Rating } from './skill'
import { err, ok, type Result } from './result'
import type { Worker } from './worker'

// applied: 応募済み → working: 到着して作業中 → completed: 退勤済み（承認待ち）→ approved: 確定
// cancelled: ワーカーが取り消した / no_show: 到着しないまま案件が終わった
export type AssignmentStatus =
  'applied' | 'working' | 'completed' | 'approved' | 'cancelled' | 'no_show'

// done: 作業をやり切った / partial: 途中で終えた
export type WorkOutcome = 'done' | 'partial'

// free: 無料の期限内の取り消し / late: 直前の取り消し（記録に残る）
export type CancelKind = 'free' | 'late'

// ワーカー 1 人が案件 1 件を受けた記録
export interface Assignment {
  id: string
  missionId: string
  workerId: string
  status: AssignmentStatus
  appliedAt: number
  checkedInAt: number | null
  checkedOutAt: number | null
  approvedAt: number | null
  outcome: WorkOutcome | null
  // 支払う額（退勤のときに決まる。企業が未達と判断すれば変わる）
  payYen: number | null
  // 支払う交通費（退勤のときに決まる。途中で終えても現場に来たぶんは変わらない）
  transportYen: number | null
  // 退勤のときにチェックが入っていた、チェックシートの項目の番号（退勤前は null）
  checked: number[] | null
  // 現場の汚れ具合の申告（1: 軽い / 2: ふつう / 3: ひどい。申告が無ければ null）
  dirtLevel: number | null
  // 企業が承認のときに付けた評価（付けなければ null）
  rating: Rating | null
  // 運営がトラブルの対応のために残すメモ（ワーカーにも企業にも見せない）
  adminNote: string | null
  cancelledAt: number | null
  cancelKind: CancelKind | null
}

// 到着の受け付けは開始 30 分前から
export const CHECKIN_OPENS_BEFORE_MS = 30 * 60_000
// 退勤から 15 分たっても企業が承認しなければ自動で確定する
export const AUTO_APPROVE_AFTER_MS = 15 * 60_000
// 開始の 24 時間前までは記録に残らずに取り消せる
export const FREE_CANCEL_BEFORE_MS = 24 * 60 * 60_000

// 定員と時間の重なりを数えるときに「枠を使っている」とみなす状態
export function holdsSeat(status: AssignmentStatus): boolean {
  return status !== 'cancelled'
}

export type ApplyError =
  'ALREADY_APPLIED' | 'WITHDRAWN' | 'CLOSED' | 'RANK_TOO_LOW' | 'TIME_OVERLAP' | 'FULL'

export function judgeApplication(input: {
  worker: Worker
  mission: Mission
  appliedCount: number
  // 同じ案件への、このワーカーの過去の応募の状態（無ければ null）
  previousStatus: AssignmentStatus | null
  // これから働く予定の別の案件と時間が重なるか
  hasTimeOverlap: boolean
  now: number
}): Result<void, ApplyError> {
  const { worker, mission, appliedCount, previousStatus, hasTimeOverlap, now } = input
  // 応募済み・取り消し済みの人には、締め切り後でもその旨を伝える
  if (previousStatus === 'cancelled') return err('WITHDRAWN')
  if (previousStatus !== null) return err('ALREADY_APPLIED')
  if (!isOpenForApplication(mission, now)) return err('CLOSED')
  if (!meetsRank(worker.rank, mission.requiredRank)) return err('RANK_TOO_LOW')
  if (hasTimeOverlap) return err('TIME_OVERLAP')
  if (appliedCount >= mission.capacity) return err('FULL')
  return ok(undefined)
}

export function createAssignment(input: {
  id: string
  missionId: string
  workerId: string
  now: number
}): Assignment {
  return {
    id: input.id,
    missionId: input.missionId,
    workerId: input.workerId,
    status: 'applied',
    appliedAt: input.now,
    checkedInAt: null,
    checkedOutAt: null,
    approvedAt: null,
    outcome: null,
    payYen: null,
    transportYen: null,
    checked: null,
    dirtLevel: null,
    rating: null,
    adminNote: null,
    cancelledAt: null,
    cancelKind: null,
  }
}

export type CancelError = 'INVALID_STATUS' | 'TOO_LATE'

// いま取り消すとどの扱いになるか（開始後は取り消せないので null）
export function cancelKindAt(mission: Mission, now: number): CancelKind | null {
  if (now >= mission.startsAt) return null
  return now <= mission.startsAt - FREE_CANCEL_BEFORE_MS ? 'free' : 'late'
}

export function cancel(
  assignment: Assignment,
  mission: Mission,
  now: number,
): Result<Assignment, CancelError> {
  if (assignment.status !== 'applied') return err('INVALID_STATUS')
  const kind = cancelKindAt(mission, now)
  if (kind === null) return err('TOO_LATE')
  return ok({ ...assignment, status: 'cancelled', cancelledAt: now, cancelKind: kind })
}

export type CheckInError = 'INVALID_STATUS' | 'WRONG_CODE' | 'TOO_EARLY' | 'ENDED'

// 到着確認コードは前後の空白と大文字・小文字の違いを無視して比べる
export function normalizeCheckinCode(code: string): string {
  return code.trim().toUpperCase()
}

export function checkIn(
  assignment: Assignment,
  mission: Mission,
  code: string,
  now: number,
): Result<Assignment, CheckInError> {
  if (assignment.status !== 'applied') return err('INVALID_STATUS')
  // 受付時間の外ではコードが合っているかを答えない（時間外に総当たりで探らせないため）
  if (now < mission.startsAt - CHECKIN_OPENS_BEFORE_MS) return err('TOO_EARLY')
  if (now >= mission.endsAt) return err('ENDED')
  if (normalizeCheckinCode(code) !== normalizeCheckinCode(mission.checkinCode))
    return err('WRONG_CODE')
  return ok({ ...assignment, status: 'working', checkedInAt: now })
}

// 途中で終えたときの額: 報酬を予定の時間で割った時給で、働いた時間のぶんを払う
// （働いた時間に数えるのは、開始から終了までのあいだの、到着から退勤まで。1 円未満は切り捨て）
export function partialPayYen(
  mission: Pick<Mission, 'rewardYen' | 'startsAt' | 'endsAt'>,
  checkedInAt: number,
  checkedOutAt: number,
): number {
  const scheduledMs = mission.endsAt - mission.startsAt
  if (scheduledMs <= 0) return 0
  const from = Math.max(checkedInAt, mission.startsAt)
  const to = Math.min(checkedOutAt, mission.endsAt)
  const workedMs = Math.max(0, to - from)
  return Math.floor((mission.rewardYen * workedMs) / scheduledMs)
}

// やり切ったときは、早く終わっても報酬の全額（成果に対する報酬のため）
export function payYenFor(
  outcome: WorkOutcome,
  mission: Mission,
  checkedInAt: number,
  checkedOutAt: number,
): number {
  return outcome === 'done' ? mission.rewardYen : partialPayYen(mission, checkedInAt, checkedOutAt)
}

export type CheckOutError = 'INVALID_STATUS' | ReportError

export const DIRT_LEVELS = [1, 2, 3] as const

// 退勤のときにワーカーが出す報告
export interface CheckOutReport {
  // 実費の交通費として申告する額（一律・なしの案件では使わない）
  transportClaimYen?: number
  // チェックを入れた項目の番号
  checked?: number[]
  // これまでに送った写真
  photos?: Pick<Photo, 'kind' | 'spot'>[]
  dirtLevel?: number | null
}

export function checkOut(
  assignment: Assignment,
  mission: Mission,
  outcome: WorkOutcome,
  now: number,
  report: CheckOutReport = {},
): Result<Assignment, CheckOutError> {
  if (assignment.status !== 'working' || assignment.checkedInAt === null)
    return err('INVALID_STATUS')
  const checked = normalizeChecked(mission.checklist.length, report.checked ?? [])
  // 「すべてやり切った」は、チェックシートと写真がそろっているときだけ申告できる
  if (outcome === 'done') {
    const problem = judgeDoneReport({
      checklist: mission.checklist,
      photoSpots: mission.photoSpots,
      checked,
      photos: report.photos ?? [],
    })
    if (problem) return err(problem)
  }
  const dirtLevel = report.dirtLevel ?? null
  return ok({
    ...assignment,
    status: 'completed',
    checkedOutAt: now,
    outcome,
    payYen: payYenFor(outcome, mission, assignment.checkedInAt, now),
    transportYen: transportPayYen(mission, report.transportClaimYen ?? 0),
    checked,
    dirtLevel:
      dirtLevel !== null && (DIRT_LEVELS as readonly number[]).includes(dirtLevel)
        ? dirtLevel
        : null,
  })
}

// 自動確定の時刻（退勤前は null）
export function autoApprovalDueAt(assignment: Assignment): number | null {
  if (assignment.status !== 'completed' || assignment.checkedOutAt === null) return null
  return assignment.checkedOutAt + AUTO_APPROVE_AFTER_MS
}

export type ReviewError = 'INVALID_STATUS'

// 企業が内容を認めて確定する
// （評価は付けても付けなくてもよい。1〜5 の整数でない評価は付けない）
export function approve(
  assignment: Assignment,
  now: number,
  rating: Rating | null = null,
): Result<Assignment, ReviewError> {
  if (assignment.status !== 'completed') return err('INVALID_STATUS')
  return ok({
    ...assignment,
    status: 'approved',
    approvedAt: now,
    rating: rating && isValidRating(rating) ? rating : null,
  })
}

// 写真を送れるのは、到着してから退勤するまで
export function canAddPhoto(assignment: Pick<Assignment, 'status'>): boolean {
  return assignment.status === 'working'
}

// 企業が「作業が終わっていない」と判断して、働いた時間のぶんの額で確定する
export function approveAsPartial(
  assignment: Assignment,
  mission: Mission,
  now: number,
  rating: Rating | null = null,
): Result<Assignment, ReviewError> {
  if (
    assignment.status !== 'completed' ||
    assignment.checkedInAt === null ||
    assignment.checkedOutAt === null
  )
    return err('INVALID_STATUS')
  return ok({
    ...assignment,
    status: 'approved',
    approvedAt: now,
    outcome: 'partial',
    payYen: partialPayYen(mission, assignment.checkedInAt, assignment.checkedOutAt),
    rating: rating && isValidRating(rating) ? rating : null,
  })
}

// 時間の経過で決まる状態に進めて返す（変わらなければ同じものを返す）
// - 退勤から 15 分たった承認待ち → 確定
// - 到着しないまま案件が終わった応募 → 無断欠勤
export function settle(assignment: Assignment, mission: Mission, now: number): Assignment {
  const dueAt = autoApprovalDueAt(assignment)
  if (dueAt !== null && now >= dueAt)
    return { ...assignment, status: 'approved', approvedAt: dueAt }
  if (assignment.status === 'applied' && now >= mission.endsAt)
    return { ...assignment, status: 'no_show' }
  return assignment
}

export interface WorkRecord {
  // 退勤まで終えた件数（確定前を含む）
  completedCount: number
  // そのうち企業の承認を待っている件数
  pendingCount: number
  // 確定した報酬の合計（承認待ちの分は含めない）
  confirmedRewardYen: number
  // 確定した交通費の合計（報酬とは別に数える）
  confirmedTransportYen: number
  // 直前の取り消しの回数
  lateCancelCount: number
  // 無断欠勤の回数
  noShowCount: number
}

export function summarizeWorkRecord(assignments: Assignment[]): WorkRecord {
  const by = (status: AssignmentStatus): Assignment[] =>
    assignments.filter((a) => a.status === status)
  return {
    completedCount: by('completed').length + by('approved').length,
    pendingCount: by('completed').length,
    confirmedRewardYen: by('approved').reduce((sum, a) => sum + (a.payYen ?? 0), 0),
    confirmedTransportYen: by('approved').reduce((sum, a) => sum + (a.transportYen ?? 0), 0),
    lateCancelCount: by('cancelled').filter((a) => a.cancelKind === 'late').length,
    noShowCount: by('no_show').length,
  }
}

// 支払う額の合計（報酬 + 交通費）
export function totalPayYen(assignment: Pick<Assignment, 'payYen' | 'transportYen'>): number {
  return (assignment.payYen ?? 0) + (assignment.transportYen ?? 0)
}

// 支払いが確定した時刻（確定していなければ null）。退勤から 15 分たった承認待ちは、確定として扱う
export function confirmedAt(assignment: Assignment, mission: Mission, now: number): number | null {
  const settled = settle(assignment, mission, now)
  return settled.status === 'approved' ? settled.approvedAt : null
}
