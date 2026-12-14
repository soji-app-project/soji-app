import { holdsSeat, type Assignment } from '@/domain/assignment'
import { overlapsInTime, type Mission } from '@/domain/mission'
import type { AssignmentRepository, MissionRepository } from '@/domain/repositories'

export interface ApplicationFacts {
  appliedCount: number
  // 同じ案件への、このワーカーの過去の応募
  previous: Assignment | null
  hasTimeOverlap: boolean
}

// 応募できるかの判定に要る事実を集める（判定そのものはドメインの judgeApplication が行う）
export async function loadApplicationFacts(
  repos: { missions: MissionRepository; assignments: AssignmentRepository },
  workerId: string,
  mission: Mission,
): Promise<ApplicationFacts> {
  const [counts, mine] = await Promise.all([
    repos.assignments.countByMissions([mission.id]),
    repos.assignments.findByWorker(workerId),
  ])
  // これから働く予定（応募済み・作業中）の別の案件と時間が重なるかを見る
  const upcoming = mine.filter(
    (a) => a.missionId !== mission.id && (a.status === 'applied' || a.status === 'working'),
  )
  const others = await repos.missions.findByIds(upcoming.map((a) => a.missionId))
  return {
    appliedCount: counts.get(mission.id) ?? 0,
    previous:
      mine.find((a) => a.missionId === mission.id && holdsSeat(a.status)) ??
      mine.find((a) => a.missionId === mission.id) ??
      null,
    hasTimeOverlap: others.some((other) => overlapsInTime(mission, other)),
  }
}
