import { cancelKindAt, settle, type Assignment, type CancelKind } from '@/domain/assignment'
import type { Mission } from '@/domain/mission'
import type {
  AssignmentRepository,
  MissionRepository,
  PhotoRepository,
} from '@/domain/repositories'
import type { Photo } from '@/domain/report'
import type { Clock } from '../ports'

export interface AssignmentWithMission {
  assignment: Assignment
  mission: Mission
  appliedCount: number
  // いま取り消すとどの扱いになるか（取り消せないときは null）
  cancelKindNow: CancelKind | null
  // 現場で撮った写真
  photos: Photo[]
}

export class ListMyAssignments {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly photos: PhotoRepository,
    private readonly clock: Clock,
  ) {}

  async execute(workerId: string): Promise<AssignmentWithMission[]> {
    const now = this.clock.now()
    const found = await this.assignments.findByWorker(workerId)
    const missions = await this.missions.findByIds([...new Set(found.map((a) => a.missionId))])
    const byId = new Map(missions.map((m) => [m.id, m]))
    const photos = await this.photos.listByAssignments(found.map((a) => a.id))
    const counts = await this.assignments.countByMissions(missions.map((m) => m.id))
    const items = await Promise.all(
      found.map(async (a): Promise<AssignmentWithMission[]> => {
        const mission = byId.get(a.missionId)
        if (!mission) return []
        // 時間の経過で決まる状態（確定・無断欠勤）は、読み出しのときに進めて保存する
        // （保存できなかったときは、別の操作が先に状態を変えているので読み直す）
        const settled = settle(a, mission, now)
        const assignment =
          settled === a || (await this.assignments.transition(settled, a.status))
            ? settled
            : ((await this.assignments.findById(a.id)) ?? settled)
        return [
          {
            assignment,
            mission,
            appliedCount: counts.get(mission.id) ?? 0,
            cancelKindNow: assignment.status === 'applied' ? cancelKindAt(mission, now) : null,
            photos: photos.filter((p) => p.assignmentId === a.id),
          },
        ]
      }),
    )
    return items.flat().sort((a, b) => a.mission.startsAt - b.mission.startsAt)
  }
}
