import { CancelAssignment } from '@/application/usecase/cancel-assignment'
import { ReviewAssignment } from '@/application/usecase/review-assignment'
import { ApplyToMission } from '@/application/usecase/apply-to-mission'
import { CheckIn } from '@/application/usecase/check-in'
import { CheckOut } from '@/application/usecase/check-out'
import { EnsureWorker } from '@/application/usecase/ensure-worker'
import { GetWorkerProfile } from '@/application/usecase/get-worker-profile'
import { GetMissionDetail } from '@/application/usecase/get-mission-detail'
import { ListMyAssignments } from '@/application/usecase/list-my-assignments'
import { ListSiteMissions } from '@/application/usecase/list-site-missions'
import { ReplenishDemoMissions } from '@/application/usecase/replenish-demo-missions'
import { SearchMissions } from '@/application/usecase/search-missions'
import { D1AssignmentRepository } from '@/gateway/assignment-repository'
import { D1MissionRepository } from '@/gateway/mission-repository'
import { D1WorkerRepository } from '@/gateway/worker-repository'
import { createDb } from '@/infra/db/client'
import { systemClock, uuidGenerator } from '@/infra/system'
import type { Env } from './env'

// 依存の組み立てはここだけで行う（ユースケースは具象クラスを知らない）
export function createContainer(env: Env) {
  const db = createDb(env.DB)
  const missions = new D1MissionRepository(db)
  const assignments = new D1AssignmentRepository(db)
  const workers = new D1WorkerRepository(db)
  const clock = systemClock
  const ids = uuidGenerator
  const listMyAssignments = new ListMyAssignments(missions, assignments, clock)
  return {
    getWorkerProfile: new GetWorkerProfile(listMyAssignments),
    ensureWorker: new EnsureWorker(workers, clock, ids),
    searchMissions: new SearchMissions(missions, assignments, clock),
    getMissionDetail: new GetMissionDetail(missions, assignments, workers, clock),
    applyToMission: new ApplyToMission(missions, assignments, workers, clock, ids),
    listMyAssignments,
    checkIn: new CheckIn(missions, assignments, clock),
    checkOut: new CheckOut(missions, assignments, clock),
    cancelAssignment: new CancelAssignment(missions, assignments, clock),
    reviewAssignment: new ReviewAssignment(missions, assignments, clock),
    listSiteMissions: new ListSiteMissions(missions, assignments, workers, clock),
    replenishDemoMissions: new ReplenishDemoMissions(missions, clock, ids),
  }
}

export type Container = ReturnType<typeof createContainer>
