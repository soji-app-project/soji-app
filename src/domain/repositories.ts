import type { Assignment, AssignmentStatus } from './assignment'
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
  findByMissions(missionIds: string[]): Promise<Assignment[]>
  // 案件ごとの、枠を使っている応募の数（取り消したものは数えない）
  countByMissions(missionIds: string[]): Promise<Map<string, number>>
  // 定員に空きがあり、同じワーカーの応募が無いときだけ登録する
  // （同時に来た応募で定員を超えないよう、実装は判定と登録を分けずに行う）
  addIfVacant(assignment: Assignment, capacity: number): Promise<AddAssignmentResult>
  // 記録の状態が from のままのときだけ next で置き換える（置き換えたら true）
  // 読み出してから保存するまでのあいだに別の操作が入っていたら、置き換えずに false を返す
  transition(next: Assignment, from: AssignmentStatus): Promise<boolean>
  // 案件の終了後も見続ける必要がある応募（作業中・承認待ち）
  findUnsettled(): Promise<Assignment[]>
}

export type AddAssignmentResult = 'ADDED' | 'FULL' | 'ALREADY_APPLIED'

export interface WorkerRepository {
  findById(id: string): Promise<Worker | null>
  findByIds(ids: string[]): Promise<Worker[]>
  save(worker: Worker): Promise<void>
}
