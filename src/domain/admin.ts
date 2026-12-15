import type { Assignment, AssignmentStatus } from './assignment'
import type { Mission } from './mission'

// ---- スタミナ（無断欠勤を防ぐための持ち点。没収と付与は運営が記録つきで行う） ----
export const STAMINA_MAX = 100
export const STAMINA_INITIAL = 100
// 1 回の操作で動かせる幅
export const STAMINA_MAX_CHANGE = 100
export const MAX_NOTE_LENGTH = 200

// no_show: 無断欠勤 / late_cancel: 直前の取り消し / substitute_bonus: 代打のボーナス / manual: そのほか
export const STAMINA_REASONS = ['no_show', 'late_cancel', 'substitute_bonus', 'manual'] as const
export type StaminaReason = (typeof STAMINA_REASONS)[number]

export function isStaminaReason(value: string): value is StaminaReason {
  return (STAMINA_REASONS as readonly string[]).includes(value)
}

export type StaminaChangeError = 'STAMINA_CHANGE_OUT_OF_RANGE' | 'NOTE_TOO_LONG'

// スタミナを動かせるか（動かせれば null）。0 の変更と、幅を超える変更は受け付けない
export function judgeStaminaChange(delta: number, note: string): StaminaChangeError | null {
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > STAMINA_MAX_CHANGE)
    return 'STAMINA_CHANGE_OUT_OF_RANGE'
  if (note.length > MAX_NOTE_LENGTH) return 'NOTE_TOO_LONG'
  return null
}

// 残りが少ないと見なす境目（画面で目立たせる）
export const STAMINA_LOW_BELOW = 50
export function isLowStamina(stamina: number): boolean {
  return stamina < STAMINA_LOW_BELOW
}

// 動かしたあとのスタミナ（0 から上限のあいだに収める）
export function staminaAfter(current: number, delta: number): number {
  return Math.min(STAMINA_MAX, Math.max(0, current + delta))
}

// ---- 本人確認（eKYC の事業者とつなぐまでは、運営が結果を手で記録する） ----
// none: 未提出 / pending: 確認中 / verified: 確認済み / rejected: 不備あり
export const KYC_STATUSES = ['none', 'pending', 'verified', 'rejected'] as const
export type KycStatus = (typeof KYC_STATUSES)[number]

export function isKycStatus(value: string): value is KycStatus {
  return (KYC_STATUSES as readonly string[]).includes(value)
}

// ---- 全体の集計 ----
export interface Overview {
  // 応募の状態ごとの件数
  assignments: Record<AssignmentStatus, number>
  // 確定した報酬・交通費の合計と、その和
  confirmedPayYen: number
  confirmedTransportYen: number
  confirmedTotalYen: number
}

export function summarizeOverview(
  assignments: Pick<Assignment, 'status' | 'payYen' | 'transportYen'>[],
): Overview {
  const counts: Record<AssignmentStatus, number> = {
    applied: 0,
    working: 0,
    completed: 0,
    approved: 0,
    cancelled: 0,
    no_show: 0,
  }
  for (const a of assignments) counts[a.status] += 1
  const approved = assignments.filter((a) => a.status === 'approved')
  const confirmedPayYen = approved.reduce((sum, a) => sum + (a.payYen ?? 0), 0)
  const confirmedTransportYen = approved.reduce((sum, a) => sum + (a.transportYen ?? 0), 0)
  return {
    assignments: counts,
    confirmedPayYen,
    confirmedTransportYen,
    confirmedTotalYen: confirmedPayYen + confirmedTransportYen,
  }
}

// ---- 見積もりのための記録（広さ・汚れ具合・かかった時間） ----
export interface EstimateRecord {
  assignmentId: string
  missionTitle: string
  area: string
  floorAreaM2: number | null
  plannedMinutes: number
  // 到着から退勤までの分（退勤していなければ null）
  workedMinutes: number | null
  dirtLevel: number | null
  rewardYen: number
  payYen: number | null
  outcome: string | null
  checklistCount: number
  photoSpotCount: number
}

export function toEstimateRecord(
  mission: Mission,
  assignment: Pick<
    Assignment,
    'id' | 'checkedInAt' | 'checkedOutAt' | 'dirtLevel' | 'payYen' | 'outcome'
  >,
): EstimateRecord {
  const worked =
    assignment.checkedInAt !== null && assignment.checkedOutAt !== null
      ? Math.round((assignment.checkedOutAt - assignment.checkedInAt) / 60_000)
      : null
  return {
    assignmentId: assignment.id,
    missionTitle: mission.title,
    area: mission.area,
    floorAreaM2: mission.floorAreaM2,
    plannedMinutes: Math.round((mission.endsAt - mission.startsAt) / 60_000),
    workedMinutes: worked,
    dirtLevel: assignment.dirtLevel,
    rewardYen: mission.rewardYen,
    payYen: assignment.payYen,
    outcome: assignment.outcome,
    checklistCount: mission.checklist.length,
    photoSpotCount: mission.photoSpots.length,
  }
}

// CSV の 1 マス。表計算ソフトで式として動かないよう、式の始まりになる文字には ' を付ける
export function csvCell(value: string | number | null): string {
  if (value === null) return ''
  const text = String(value)
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const ESTIMATE_COLUMNS: { header: string; pick: (r: EstimateRecord) => string | number | null }[] =
  [
    { header: '応募ID', pick: (r) => r.assignmentId },
    { header: '案件', pick: (r) => r.missionTitle },
    { header: 'エリア', pick: (r) => r.area },
    { header: '広さ(m2)', pick: (r) => r.floorAreaM2 },
    { header: '予定(分)', pick: (r) => r.plannedMinutes },
    { header: '実績(分)', pick: (r) => r.workedMinutes },
    { header: '汚れ具合(1-3)', pick: (r) => r.dirtLevel },
    { header: '報酬(円)', pick: (r) => r.rewardYen },
    { header: '支払額(円)', pick: (r) => r.payYen },
    { header: '申告', pick: (r) => r.outcome },
    { header: 'チェック項目数', pick: (r) => r.checklistCount },
    { header: '写真の場所の数', pick: (r) => r.photoSpotCount },
  ]

export function estimateCsv(records: EstimateRecord[]): string {
  const lines = [
    ESTIMATE_COLUMNS.map((c) => csvCell(c.header)).join(','),
    ...records.map((r) => ESTIMATE_COLUMNS.map((c) => csvCell(c.pick(r))).join(',')),
  ]
  return `${lines.join('\r\n')}\r\n`
}
