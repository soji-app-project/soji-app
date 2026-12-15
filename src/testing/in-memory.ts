import type { Clock, IdGenerator, PasswordHasher, SessionTokens } from '@/application/ports'
import { holdsSeat, type Assignment, type AssignmentStatus } from '@/domain/assignment'
import { staminaAfter, type KycStatus } from '@/domain/admin'
import type { ChatSide, Message } from '@/domain/chat'
import type { Rank } from '@/domain/rank'
import type { Company, CompanySession } from '@/domain/company'
import type { Mission } from '@/domain/mission'
import type {
  AddAssignmentResult,
  AssignmentRepository,
  CompanyRepository,
  CompanySessionRepository,
  FavoriteRepository,
  FavoriteWorkerRepository,
  MessageRepository,
  MissionRepository,
  OfferRepository,
  PhotoRepository,
  StaminaLog,
  StaminaLogRepository,
  VenueRepository,
  WorkerRepository,
} from '@/domain/repositories'
import type { Photo } from '@/domain/report'
import type { Venue } from '@/domain/venue'
import type { Worker } from '@/domain/worker'

// ユースケースのテストで使う、メモリ上のリポジトリ（モックではなく動く実装）
export class InMemoryMissionRepository implements MissionRepository {
  readonly items = new Map<string, Mission>()

  constructor(initial: Mission[] = []) {
    for (const m of initial) this.items.set(m.id, m)
  }

  async listNotEnded(now: number): Promise<Mission[]> {
    return [...this.items.values()]
      .filter((m) => m.endsAt > now)
      .sort((a, b) => a.startsAt - b.startsAt)
  }

  async findById(id: string): Promise<Mission | null> {
    return this.items.get(id) ?? null
  }

  async findByIds(ids: string[]): Promise<Mission[]> {
    return ids.flatMap((id) => this.items.get(id) ?? [])
  }

  async listByCompany(companyId: string): Promise<Mission[]> {
    return [...this.items.values()]
      .filter((m) => m.companyId === companyId)
      .sort((a, b) => a.startsAt - b.startsAt)
  }

  async count(): Promise<number> {
    return this.items.size
  }

  async addMissing(missions: Mission[]): Promise<void> {
    for (const m of missions) if (!this.items.has(m.id)) this.items.set(m.id, m)
  }

  // 応募の有無は、テストの側で hasApplicants に入れて知らせる
  readonly hasApplicants = new Set<string>()

  async replaceIfNoApplicants(mission: Mission): Promise<boolean> {
    if (!this.items.has(mission.id) || this.hasApplicants.has(mission.id)) return false
    this.items.set(mission.id, mission)
    return true
  }

  async close(id: string, closedAt: number): Promise<boolean> {
    const found = this.items.get(id)
    if (!found || found.closedAt !== null) return false
    this.items.set(id, { ...found, closedAt })
    return true
  }
}

export class InMemoryCompanyRepository implements CompanyRepository {
  readonly items = new Map<string, Company>()

  async findById(id: string): Promise<Company | null> {
    return this.items.get(id) ?? null
  }

  async findByEmail(email: string): Promise<Company | null> {
    return [...this.items.values()].find((c) => c.email === email) ?? null
  }

  async listRecent(limit: number): Promise<Company[]> {
    return [...this.items.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
  }

  async count(): Promise<number> {
    return this.items.size
  }

  async add(company: Company): Promise<boolean> {
    if (await this.findByEmail(company.email)) return false
    this.items.set(company.id, company)
    return true
  }

  async save(company: Company): Promise<void> {
    this.items.set(company.id, company)
  }

  async saveIfLoginStateIs(
    next: Company,
    previous: Pick<Company, 'failedLogins' | 'lockedUntil'>,
  ): Promise<boolean> {
    const found = this.items.get(next.id)
    if (
      !found ||
      found.failedLogins !== previous.failedLogins ||
      found.lockedUntil !== previous.lockedUntil
    )
      return false
    this.items.set(next.id, next)
    return true
  }
}

export class InMemoryCompanySessionRepository implements CompanySessionRepository {
  readonly items = new Map<string, CompanySession>()

  async add(session: CompanySession): Promise<void> {
    this.items.set(session.tokenHash, session)
  }

  async findByTokenHash(tokenHash: string): Promise<CompanySession | null> {
    return this.items.get(tokenHash) ?? null
  }

  async remove(tokenHash: string): Promise<void> {
    this.items.delete(tokenHash)
  }
}

export class InMemoryVenueRepository implements VenueRepository {
  readonly items = new Map<string, Venue>()

  constructor(initial: Venue[] = []) {
    for (const v of initial) this.items.set(v.id, v)
  }

  async add(venue: Venue): Promise<void> {
    if (!this.items.has(venue.id)) this.items.set(venue.id, venue)
  }

  async findById(id: string): Promise<Venue | null> {
    return this.items.get(id) ?? null
  }

  async listByCompany(companyId: string): Promise<Venue[]> {
    return [...this.items.values()].filter((v) => v.companyId === companyId)
  }
}

// テスト用: 計算の重いハッシュの代わりに、読める形で持つ
export const plainHasher: PasswordHasher = {
  hash: async (password) => ({ hash: `hash:${password}`, salt: 'salt' }),
  verify: async (password, hash) => hash === `hash:${password}`,
}

export class SequentialTokens implements SessionTokens {
  private n = 0
  async issue(): Promise<{ token: string; tokenHash: string }> {
    this.n += 1
    const token = `token-${this.n}`
    return { token, tokenHash: `hashed:${token}` }
  }
  async hashOf(token: string): Promise<string> {
    return `hashed:${token}`
  }
}

export class InMemoryAssignmentRepository implements AssignmentRepository {
  readonly items = new Map<string, Assignment>()

  constructor(initial: Assignment[] = []) {
    for (const a of initial) this.items.set(a.id, a)
  }

  async findById(id: string): Promise<Assignment | null> {
    return this.items.get(id) ?? null
  }

  async findByWorker(workerId: string): Promise<Assignment[]> {
    return [...this.items.values()].filter((a) => a.workerId === workerId)
  }

  async findByWorkerAndMission(workerId: string, missionId: string): Promise<Assignment | null> {
    return (
      [...this.items.values()].find((a) => a.workerId === workerId && a.missionId === missionId) ??
      null
    )
  }

  async findByMissions(missionIds: string[]): Promise<Assignment[]> {
    return [...this.items.values()].filter((a) => missionIds.includes(a.missionId))
  }

  async countByMissions(missionIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>()
    for (const a of this.items.values()) {
      if (missionIds.includes(a.missionId) && holdsSeat(a.status))
        counts.set(a.missionId, (counts.get(a.missionId) ?? 0) + 1)
    }
    return counts
  }

  async addIfVacant(
    assignment: Assignment,
    { capacity }: Pick<Mission, 'capacity' | 'revision'>,
  ): Promise<AddAssignmentResult> {
    if (await this.findByWorkerAndMission(assignment.workerId, assignment.missionId))
      return 'ALREADY_APPLIED'
    const counts = await this.countByMissions([assignment.missionId])
    if ((counts.get(assignment.missionId) ?? 0) >= capacity) return 'FULL'
    this.items.set(assignment.id, assignment)
    return 'ADDED'
  }

  async transition(next: Assignment, from: AssignmentStatus): Promise<boolean> {
    const current = this.items.get(next.id)
    if (current?.status !== from) return false
    // 運営のメモは setAdminNote だけが書く
    this.items.set(next.id, { ...next, adminNote: current.adminNote })
    return true
  }

  async findUnsettled(): Promise<Assignment[]> {
    return [...this.items.values()].filter(
      (a) => a.status === 'working' || a.status === 'completed',
    )
  }

  async listRecent(limit: number): Promise<Assignment[]> {
    return [...this.items.values()].sort((a, b) => b.appliedAt - a.appliedAt).slice(0, limit)
  }

  async setAdminNote(id: string, note: string | null): Promise<boolean> {
    const found = this.items.get(id)
    if (!found) return false
    this.items.set(id, { ...found, adminNote: note })
    return true
  }
}

export class InMemoryWorkerRepository implements WorkerRepository {
  readonly items = new Map<string, Worker>()

  constructor(
    initial: Worker[] = [],
    private readonly logs?: InMemoryStaminaLogRepository,
  ) {
    for (const w of initial) this.items.set(w.id, w)
  }

  async findById(id: string): Promise<Worker | null> {
    return this.items.get(id) ?? null
  }

  async findByIds(ids: string[]): Promise<Worker[]> {
    return ids.flatMap((id) => this.items.get(id) ?? [])
  }

  async save(worker: Worker): Promise<void> {
    this.items.set(worker.id, worker)
  }

  async listRecent(limit: number): Promise<Worker[]> {
    return [...this.items.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
  }

  async count(): Promise<number> {
    return this.items.size
  }

  async changeStamina(log: StaminaLog): Promise<number | null> {
    const found = this.items.get(log.workerId)
    if (!found) return null
    const stamina = staminaAfter(found.stamina, log.delta)
    this.items.set(log.workerId, { ...found, stamina })
    this.logs?.items.push(log)
    return stamina
  }

  async setRank(id: string, rank: Rank): Promise<boolean> {
    const found = this.items.get(id)
    if (found) this.items.set(id, { ...found, rank })
    return found !== undefined
  }

  async setKycStatus(id: string, status: KycStatus): Promise<boolean> {
    const found = this.items.get(id)
    if (found) this.items.set(id, { ...found, kycStatus: status })
    return found !== undefined
  }
}

export class FixedClock implements Clock {
  constructor(public current: number) {}
  now(): number {
    return this.current
  }
}

export class SequentialIds implements IdGenerator {
  private n = 0
  constructor(private readonly prefix = 'id') {}
  next(): string {
    this.n += 1
    return `${this.prefix}-${this.n}`
  }
}

export class InMemoryFavoriteRepository implements FavoriteRepository {
  // 「ワーカー ID と案件 ID」の組
  readonly items = new Set<string>()

  async add(workerId: string, missionId: string): Promise<void> {
    this.items.add(`${workerId}\n${missionId}`)
  }

  async remove(workerId: string, missionId: string): Promise<void> {
    this.items.delete(`${workerId}\n${missionId}`)
  }

  async listMissionIds(workerId: string): Promise<string[]> {
    return [...this.items].flatMap((key) => {
      const [worker, mission] = key.split('\n')
      return worker === workerId && mission ? [mission] : []
    })
  }

  async countByMissions(missionIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>()
    for (const key of this.items) {
      const mission = key.split('\n')[1]
      if (mission && missionIds.includes(mission))
        counts.set(mission, (counts.get(mission) ?? 0) + 1)
    }
    return counts
  }
}

export class InMemoryPhotoRepository implements PhotoRepository {
  readonly items = new Map<string, { photo: Photo; data: Uint8Array }>()

  // 作業中かどうかは、応募のリポジトリを渡したときだけ確かめる
  constructor(private readonly assignments?: InMemoryAssignmentRepository) {}

  private isWorking(assignmentId: string): boolean {
    return !this.assignments || this.assignments.items.get(assignmentId)?.status === 'working'
  }

  async putAtSpot(photo: Photo, data: Uint8Array): Promise<boolean> {
    if (!this.isWorking(photo.assignmentId)) return false
    for (const [id, { photo: old }] of this.items) {
      if (
        old.assignmentId === photo.assignmentId &&
        old.kind === photo.kind &&
        old.spot === photo.spot
      )
        this.items.delete(id)
    }
    this.items.set(photo.id, { photo, data })
    return true
  }

  async addIssue(photo: Photo, data: Uint8Array, maxCount: number): Promise<boolean> {
    if (!this.isWorking(photo.assignmentId)) return false
    const issues = [...this.items.values()].filter(
      (i) => i.photo.assignmentId === photo.assignmentId && i.photo.kind === 'issue',
    )
    if (issues.length >= maxCount) return false
    this.items.set(photo.id, { photo, data })
    return true
  }

  async listByAssignments(assignmentIds: string[]): Promise<Photo[]> {
    return [...this.items.values()]
      .map((item) => item.photo)
      .filter((photo) => assignmentIds.includes(photo.assignmentId))
  }

  async findWithData(id: string): Promise<{ photo: Photo; data: Uint8Array } | null> {
    return this.items.get(id) ?? null
  }

  async totalBytes(): Promise<number> {
    return [...this.items.values()].reduce((sum, item) => sum + item.photo.bytes, 0)
  }
}

export class InMemoryMessageRepository implements MessageRepository {
  readonly items: Message[] = []
  readonly reads = new Map<string, number>()

  constructor(private readonly assignments: InMemoryAssignmentRepository) {}

  async addIfOpen(
    message: Message,
    openStatuses: readonly AssignmentStatus[],
    maxCount: number,
  ): Promise<boolean> {
    const status = this.assignments.items.get(message.assignmentId)?.status
    if (!status || !openStatuses.includes(status)) return false
    if (this.items.filter((m) => m.assignmentId === message.assignmentId).length >= maxCount)
      return false
    this.items.push(message)
    return true
  }

  async listByAssignments(assignmentIds: string[]): Promise<Message[]> {
    return this.items
      .filter((m) => assignmentIds.includes(m.assignmentId))
      .sort((a, b) => a.createdAt - b.createdAt)
  }

  async markRead(assignmentId: string, side: ChatSide, readAt: number): Promise<void> {
    const key = `${assignmentId}\n${side}`
    this.reads.set(key, Math.max(this.reads.get(key) ?? 0, readAt))
  }

  async readTimes(assignmentIds: string[], side: ChatSide): Promise<Map<string, number>> {
    const times = new Map<string, number>()
    for (const id of assignmentIds) {
      const at = this.reads.get(`${id}\n${side}`)
      if (at !== undefined) times.set(id, at)
    }
    return times
  }
}

export class InMemoryFavoriteWorkerRepository implements FavoriteWorkerRepository {
  readonly items = new Set<string>()

  async addIfRoom(
    companyId: string,
    workerId: string,
    _createdAt: number,
    maxCount: number,
  ): Promise<boolean> {
    const key = `${companyId}\n${workerId}`
    if (this.items.has(key)) return true
    if ((await this.listWorkerIds(companyId)).length >= maxCount) return false
    this.items.add(key)
    return true
  }

  async remove(companyId: string, workerId: string): Promise<void> {
    this.items.delete(`${companyId}\n${workerId}`)
  }

  async listWorkerIds(companyId: string): Promise<string[]> {
    return [...this.items].flatMap((key) => {
      const [company, worker] = key.split('\n')
      return company === companyId && worker ? [worker] : []
    })
  }
}

export class InMemoryOfferRepository implements OfferRepository {
  readonly items = new Set<string>()

  constructor(private readonly favoriteWorkers?: InMemoryFavoriteWorkerRepository) {}

  // テストで、オファーが届いている状態を直接作る
  give(missionId: string, workerId: string): void {
    this.items.add(`${missionId}\n${workerId}`)
  }

  async addForFavorites(companyId: string, missionId: string): Promise<number> {
    const before = this.items.size
    for (const workerId of (await this.favoriteWorkers?.listWorkerIds(companyId)) ?? [])
      this.give(missionId, workerId)
    return this.items.size - before
  }

  async listMissionIds(workerId: string): Promise<string[]> {
    return [...this.items].flatMap((key) => {
      const [mission, worker] = key.split('\n')
      return worker === workerId && mission ? [mission] : []
    })
  }

  async countByMissions(missionIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>()
    for (const key of this.items) {
      const mission = key.split('\n')[0]
      if (mission && missionIds.includes(mission))
        counts.set(mission, (counts.get(mission) ?? 0) + 1)
    }
    return counts
  }
}

export class InMemoryStaminaLogRepository implements StaminaLogRepository {
  readonly items: StaminaLog[] = []

  async listRecent(limit: number): Promise<StaminaLog[]> {
    return [...this.items].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
  }
}
