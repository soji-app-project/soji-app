import type { Clock, IdGenerator } from '@/application/ports'
import { holdsSeat, type Assignment, type AssignmentStatus } from '@/domain/assignment'
import type { Mission } from '@/domain/mission'
import type {
  AddAssignmentResult,
  AssignmentRepository,
  MissionRepository,
  WorkerRepository,
} from '@/domain/repositories'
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

  async addMissing(missions: Mission[]): Promise<void> {
    for (const m of missions) if (!this.items.has(m.id)) this.items.set(m.id, m)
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

  async addIfVacant(assignment: Assignment, capacity: number): Promise<AddAssignmentResult> {
    if (await this.findByWorkerAndMission(assignment.workerId, assignment.missionId))
      return 'ALREADY_APPLIED'
    const counts = await this.countByMissions([assignment.missionId])
    if ((counts.get(assignment.missionId) ?? 0) >= capacity) return 'FULL'
    this.items.set(assignment.id, assignment)
    return 'ADDED'
  }

  async transition(next: Assignment, from: AssignmentStatus): Promise<boolean> {
    if (this.items.get(next.id)?.status !== from) return false
    this.items.set(next.id, next)
    return true
  }

  async findUnsettled(): Promise<Assignment[]> {
    return [...this.items.values()].filter(
      (a) => a.status === 'working' || a.status === 'completed',
    )
  }
}

export class InMemoryWorkerRepository implements WorkerRepository {
  readonly items = new Map<string, Worker>()

  constructor(initial: Worker[] = []) {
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
