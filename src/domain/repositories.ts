import type { Assignment } from './assignment'
import type { Mission } from './mission'
import type { Worker } from './worker'

export interface MissionRepository {
  // 終了時刻が now より後の案件を開始の早い順に返す
  listNotEnded(now: number): Promise<Mission[]>
  findById(id: string): Promise<Mission | null>
  findByIds(ids: string[]): Promise<Mission[]>
  // 同じ ID の案件がすでにあれば、その案件は入れずに残す
  addMissing(missions: Mission[]): Promise<void>
}

export interface AssignmentRepository {
  findById(id: string): Promise<Assignment | null>
  findByWorker(workerId: string): Promise<Assignment[]>
  findByWorkerAndMission(workerId: string, missionId: string): Promise<Assignment | null>
  countByMissions(missionIds: string[]): Promise<Map<string, number>>
  // 定員に空きがあり、同じワーカーの応募が無いときだけ登録する
  // （同時に来た応募で定員を超えないよう、実装は判定と登録を分けずに行う）
  addIfVacant(assignment: Assignment, capacity: number): Promise<AddAssignmentResult>
  save(assignment: Assignment): Promise<void>
}

export type AddAssignmentResult = 'ADDED' | 'FULL' | 'ALREADY_APPLIED'

export interface WorkerRepository {
  findById(id: string): Promise<Worker | null>
  save(worker: Worker): Promise<void>
}
