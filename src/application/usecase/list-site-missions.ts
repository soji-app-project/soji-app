import { holdsSeat, settle, type Assignment } from '@/domain/assignment'
import type { Mission } from '@/domain/mission'
import type {
  AssignmentRepository,
  FavoriteRepository,
  FavoriteWorkerRepository,
  MissionRepository,
  OfferRepository,
  PhotoRepository,
  WorkerRepository,
} from '@/domain/repositories'
import type { Photo } from '@/domain/report'
import type { Worker } from '@/domain/worker'
import type { Clock } from '../ports'

export interface SiteMission {
  mission: Mission
  appliedCount: number
  // お気に入りに入れているワーカーの人数
  favoriteCount: number
  // オファーを出した人数
  offerCount: number
  // この案件に来る・来ている・来たワーカー（取り消した人は含めない）
  crew: {
    assignment: Assignment
    worker: Worker
    photos: Photo[]
    // この企業がお気に入りに登録しているワーカーか
    favoriteWorker: boolean
  }[]
}

// 企業側: 掲載中の案件と、案件ごとのワーカーの状況
// companyId にはログイン中の企業を渡す。null を渡すと、どの企業のものでもない見本の案件だけを返す
export class ListSiteMissions {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly workers: WorkerRepository,
    private readonly favorites: FavoriteRepository,
    private readonly photos: PhotoRepository,
    private readonly favoriteWorkers: FavoriteWorkerRepository,
    private readonly offers: OfferRepository,
    private readonly clock: Clock,
  ) {}

  async execute(companyId: string | null): Promise<SiteMission[]> {
    const now = this.clock.now()
    // 終わっていない案件に加えて、作業中・承認待ちの人が残る案件は終了後も出す
    // （退勤が遅れても、企業が確認できないまま自動で確定しないように）
    const current = await this.missions.listNotEnded(now)
    const unsettled = await this.assignments.findUnsettled()
    const currentIds = new Set(current.map((m) => m.id))
    const lingering = await this.missions.findByIds([
      ...new Set(unsettled.map((a) => a.missionId).filter((id) => !currentIds.has(id))),
    ])
    const missions = [...lingering, ...current]
      .filter((m) => m.companyId === companyId)
      .sort((a, b) => a.startsAt - b.startsAt)
    const all = await this.assignments.findByMissions(missions.map((m) => m.id))
    const workers = await this.workers.findByIds([...new Set(all.map((a) => a.workerId))])
    const photos = await this.photos.listByAssignments(all.map((a) => a.id))
    const favoriteWorkerIds = new Set(
      companyId === null ? [] : await this.favoriteWorkers.listWorkerIds(companyId),
    )
    const offerCounts = await this.offers.countByMissions(missions.map((m) => m.id))
    const favoriteCounts = await this.favorites.countByMissions(missions.map((m) => m.id))
    const workerById = new Map(workers.map((w) => [w.id, w]))
    return missions.map((mission) => {
      const crew = all
        .filter((a) => a.missionId === mission.id && holdsSeat(a.status))
        .flatMap((a) => {
          const worker = workerById.get(a.workerId)
          return worker
            ? [
                {
                  assignment: settle(a, mission, now),
                  worker,
                  photos: photos.filter((p) => p.assignmentId === a.id),
                  favoriteWorker: favoriteWorkerIds.has(worker.id),
                },
              ]
            : []
        })
        .sort((a, b) => a.assignment.appliedAt - b.assignment.appliedAt)
      return {
        mission,
        appliedCount: crew.length,
        favoriteCount: favoriteCounts.get(mission.id) ?? 0,
        offerCount: offerCounts.get(mission.id) ?? 0,
        crew,
      }
    })
  }
}
