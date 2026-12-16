import {
  approve,
  approveAsPartial,
  settle,
  type Assignment,
  type ReviewError,
} from '@/domain/assignment'
import type { AssignmentRepository, MissionRepository } from '@/domain/repositories'
import { err, type Result } from '@/domain/result'
import type { Rating } from '@/domain/skill'
import type { Clock } from '../ports'

// 企業側: 退勤した作業を確かめて確定する
// - approve: 内容を認める（額はそのまま）
// - partial: 作業が終わっていないと判断し、働いた時間のぶんの額にする
export class ReviewAssignment {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    assignmentId: string
    decision: 'approve' | 'partial'
    // 操作している企業（どの企業のものでもない案件を扱う運営の画面からは null）
    companyId: string | null
    // 承認のときに付ける評価（付けなくてもよい）
    rating?: Rating | null
  }): Promise<Result<Assignment, ReviewError | 'NOT_FOUND'>> {
    const found = await this.assignments.findById(input.assignmentId)
    if (!found) return err('NOT_FOUND')
    const mission = await this.missions.findById(found.missionId)
    // ほかの企業の案件は、無いものとして扱う
    if (!mission || mission.companyId !== input.companyId) return err('NOT_FOUND')
    const now = this.clock.now()
    // 自動確定の時刻を過ぎていれば、先に確定として扱う（過ぎたあとは変えられない）
    const assignment = settle(found, mission, now)
    const result =
      input.decision === 'approve'
        ? approve(assignment, now, input.rating ?? null)
        : approveAsPartial(assignment, mission, now, input.rating ?? null)
    if (!result.ok) {
      if (assignment !== found) await this.assignments.transition(assignment, found.status)
      return result
    }
    // 判定のあとにワーカー側の読み出しで自動確定していたら、保存せずに失敗として返す
    const saved = await this.assignments.transition(result.value, 'completed')
    return saved ? result : err('INVALID_STATUS')
  }
}
