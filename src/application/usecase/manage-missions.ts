import { DEMO_MAX_OPEN_MISSIONS, isDemoCompany } from '@/domain/company'
import { normalizeItems } from '@/domain/report'
import {
  isSeededMissionId,
  judgeMissionChange,
  judgeMissionClose,
  judgeMissionDraft,
  type Mission,
  type MissionChangeError,
  type MissionDraft,
  type MissionDraftError,
} from '@/domain/mission'
import type {
  AssignmentRepository,
  MissionRepository,
  VenueRepository,
} from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
import type { Clock, IdGenerator } from '../ports'

// 入力されたチェックシートと撮る場所を、保存する形に整える
function tidy(draft: MissionDraft): MissionDraft {
  return {
    ...draft,
    checklist: normalizeItems(draft.checklist),
    photoSpots: normalizeItems(draft.photoSpots),
  }
}

// 企業側: 登録済みの店舗を選んで案件を掲載する
export class CreateMission {
  constructor(
    private readonly missions: MissionRepository,
    private readonly venues: VenueRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(input: {
    companyId: string
    venueId: string
    draft: MissionDraft
  }): Promise<Result<Mission, MissionDraftError | 'NOT_FOUND' | 'DEMO_LIMIT'>> {
    const venue = await this.venues.findById(input.venueId)
    // ほかの企業の店舗は、無いものとして扱う
    if (!venue || venue.companyId !== input.companyId) return err('NOT_FOUND')
    const now = this.clock.now()
    const draft = tidy(input.draft)
    const problem = judgeMissionDraft(draft, now)
    if (problem) return err(problem)
    // 見本の企業はだれでも入れるので、同時に掲載できる数を限る（自動で補充した案件は数えない）
    if (isDemoCompany(input.companyId)) {
      const open = (await this.missions.listNotEnded(now)).filter(
        (m) => m.companyId === input.companyId && !isSeededMissionId(m.id),
      )
      if (open.length >= DEMO_MAX_OPEN_MISSIONS) return err('DEMO_LIMIT')
    }
    const mission: Mission = {
      ...draft,
      id: this.ids.next(),
      companyName: venue.name,
      area: venue.area,
      address: venue.address,
      nearestStation: venue.nearestStation,
      walkMinutes: venue.walkMinutes,
      lat: venue.lat,
      lng: venue.lng,
      // 到着確認コードは推測できない値にする
      checkinCode: this.ids.next().replace(/-/g, '').slice(0, 6).toUpperCase(),
      companyId: input.companyId,
      closedAt: null,
      revision: 0,
    }
    await this.missions.addMissing([mission])
    return ok(mission)
  }
}

// 企業側: 応募が入る前の案件の内容を変える（場所は変えられない）
export class UpdateMission {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    companyId: string
    missionId: string
    draft: MissionDraft
  }): Promise<Result<Mission, MissionDraftError | MissionChangeError | 'NOT_FOUND'>> {
    const now = this.clock.now()
    const mission = await this.missions.findById(input.missionId)
    if (!mission || mission.companyId !== input.companyId) return err('NOT_FOUND')
    const counts = await this.assignments.countByMissions([mission.id])
    const blocked = judgeMissionChange(mission, counts.get(mission.id) ?? 0, now)
    if (blocked) return err(blocked)
    const draft = tidy(input.draft)
    const problem = judgeMissionDraft(draft, now)
    if (problem) return err(problem)
    const next: Mission = { ...mission, ...draft, revision: mission.revision + 1 }
    // 確認のあとに応募が入っていたら、置き換えずに失敗として返す
    return (await this.missions.replaceIfNoApplicants(next)) ? ok(next) : err('HAS_APPLICANTS')
  }
}

// 企業側: 募集を締め切る（応募済みの人の予定は残る）
export class CloseMission {
  constructor(
    private readonly missions: MissionRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    companyId: string
    missionId: string
  }): Promise<Result<Mission, 'NOT_FOUND' | 'SEEDED_MISSION' | 'ENDED' | 'CLOSED'>> {
    const now = this.clock.now()
    const mission = await this.missions.findById(input.missionId)
    if (!mission || mission.companyId !== input.companyId) return err('NOT_FOUND')
    const blocked = judgeMissionClose(mission, now)
    if (blocked) return err(blocked)
    if (!(await this.missions.close(mission.id, now))) return err('CLOSED')
    return ok({ ...mission, closedAt: now })
  }
}
