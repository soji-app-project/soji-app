import type { Assignment, AssignmentStatus } from './assignment'
import type { KycStatus, StaminaReason } from './admin'
import type { ChatSide, Message } from './chat'
import type { Company, CompanySession } from './company'
import type { Mission } from './mission'
import type { Rank } from './rank'
import type { Photo } from './report'
import type { Venue } from './venue'
import type { Worker } from './worker'

export interface MissionRepository {
  // 終了時刻が now より後の案件を開始の早い順に返す
  listNotEnded(now: number): Promise<Mission[]>
  findById(id: string): Promise<Mission | null>
  findByIds(ids: string[]): Promise<Mission[]>
  count(): Promise<number>
  // その企業が掲載した案件のすべて（終わったものを含む）
  listByCompany(companyId: string): Promise<Mission[]>
  // 同じ ID の案件がすでにあれば、その案件は入れずに残す
  addMissing(missions: Mission[]): Promise<void>
  // 枠を使っている応募が 1 件も無く、締め切られていないときだけ、入力できる項目と版を置き換える（置き換えたら true）
  // （確認から保存までのあいだに応募が入っても、応募した人の条件が変わらないようにする）
  replaceIfNoApplicants(mission: Mission): Promise<boolean>
  // 締め切られていないときだけ締め切る（締め切ったら true）
  close(id: string, closedAt: number): Promise<boolean>
}

export interface CompanyRepository {
  findById(id: string): Promise<Company | null>
  findByEmail(email: string): Promise<Company | null>
  // 登録の新しい順に、limit 社まで
  listRecent(limit: number): Promise<Company[]>
  count(): Promise<number>
  // 同じメールアドレスの企業がすでにあれば登録せずに false を返す
  add(company: Company): Promise<boolean>
  save(company: Company): Promise<void>
  // ログインの失敗の記録が previous のままのときだけ next で置き換える（置き換えたら true）
  // （同時に来た失敗を数え損ねないようにする）
  saveIfLoginStateIs(
    next: Company,
    previous: Pick<Company, 'failedLogins' | 'lockedUntil'>,
  ): Promise<boolean>
}

export interface CompanySessionRepository {
  add(session: CompanySession): Promise<void>
  findByTokenHash(tokenHash: string): Promise<CompanySession | null>
  remove(tokenHash: string): Promise<void>
}

export interface VenueRepository {
  // 同じ ID の店舗がすでにあれば、入れずに残す
  add(venue: Venue): Promise<void>
  findById(id: string): Promise<Venue | null>
  listByCompany(companyId: string): Promise<Venue[]>
}

export interface AssignmentRepository {
  findById(id: string): Promise<Assignment | null>
  findByWorker(workerId: string): Promise<Assignment[]>
  findByWorkerAndMission(workerId: string, missionId: string): Promise<Assignment | null>
  findByMissions(missionIds: string[]): Promise<Assignment[]>
  // 案件ごとの、枠を使っている応募の数（取り消したものは数えない）
  countByMissions(missionIds: string[]): Promise<Map<string, number>>
  // 定員に空きがあり、同じワーカーの応募が無く、案件が判定のときの版のまま締め切られていないときだけ登録する
  // （同時に来た応募や内容の変更で決まりが破れないよう、実装は判定と登録を分けずに行う）
  addIfVacant(
    assignment: Assignment,
    judged: Pick<Mission, 'capacity' | 'revision'>,
  ): Promise<AddAssignmentResult>
  // 記録の状態が from のままのときだけ next で置き換える（置き換えたら true）
  // 読み出してから保存するまでのあいだに別の操作が入っていたら、置き換えずに false を返す
  transition(next: Assignment, from: AssignmentStatus): Promise<boolean>
  // 案件の終了後も見続ける必要がある応募（作業中・承認待ち）
  findUnsettled(): Promise<Assignment[]>
  // 応募の新しい順に、limit 件まで
  listRecent(limit: number): Promise<Assignment[]>
  // 運営のメモだけを書き換える（見つかれば true）
  setAdminNote(id: string, note: string | null): Promise<boolean>
}

// 現場で撮った写真（記録と画像そのもの）
// 足す 2 つの操作は、応募が作業中のままであることの確認と保存を分けずに行う（保存したら true）
export interface PhotoRepository {
  // 場所つきの写真を入れる。同じ応募・種類・場所の写真がすでにあれば、それを置き換える
  putAtSpot(photo: Photo, data: Uint8Array): Promise<boolean>
  // 報告用の写真を足す。報告用の写真がすでに maxCount 枚あれば足さない
  addIssue(photo: Photo, data: Uint8Array, maxCount: number): Promise<boolean>
  listByAssignments(assignmentIds: string[]): Promise<Photo[]>
  findWithData(id: string): Promise<{ photo: Photo; data: Uint8Array } | null>
  // 保存している写真の合計の大きさ
  totalBytes(): Promise<number>
}

// 企業がお気に入りに登録したワーカー
export interface FavoriteWorkerRepository {
  // すでに maxCount 人いれば登録しない（登録した・すでに登録済みなら true）
  addIfRoom(
    companyId: string,
    workerId: string,
    createdAt: number,
    maxCount: number,
  ): Promise<boolean>
  remove(companyId: string, workerId: string): Promise<void>
  listWorkerIds(companyId: string): Promise<string[]>
}

// 企業がワーカーに出した、案件へのオファー
export interface OfferRepository {
  // その企業のお気に入りのワーカーの全員に出す。まだ出していない相手にだけ出し、新しく出した数を返す
  // （お気に入りの読み出しと追加を分けずに行う）
  addForFavorites(companyId: string, missionId: string, createdAt: number): Promise<number>
  // そのワーカーに届いているオファーの案件
  listMissionIds(workerId: string): Promise<string[]>
  countByMissions(missionIds: string[]): Promise<Map<string, number>>
}

// ワーカーと企業のやり取り
export interface MessageRepository {
  // 応募の状態が openStatuses のどれかで、連絡の数が maxCount より少ないときだけ追加する（追加したら true）
  addIfOpen(
    message: Message,
    openStatuses: readonly AssignmentStatus[],
    maxCount: number,
  ): Promise<boolean>
  // 古い順に返す
  listByAssignments(assignmentIds: string[]): Promise<Message[]>
  // 「ここまで読んだ」時刻を進める（いまの記録より新しいときだけ書く）
  markRead(assignmentId: string, side: ChatSide, readAt: number): Promise<void>
  readTimes(assignmentIds: string[], side: ChatSide): Promise<Map<string, number>>
}

// ワーカーが案件に付けた「お気に入り」
export interface FavoriteRepository {
  add(workerId: string, missionId: string, createdAt: number): Promise<void>
  remove(workerId: string, missionId: string): Promise<void>
  listMissionIds(workerId: string): Promise<string[]>
  // 案件ごとの、お気に入りに入れている人数
  countByMissions(missionIds: string[]): Promise<Map<string, number>>
}

export type AddAssignmentResult = 'ADDED' | 'FULL' | 'ALREADY_APPLIED' | 'CHANGED' | 'CLOSED'

export interface WorkerRepository {
  findById(id: string): Promise<Worker | null>
  findByIds(ids: string[]): Promise<Worker[]>
  save(worker: Worker): Promise<void>
  // 登録の新しい順に、limit 人まで
  listRecent(limit: number): Promise<Worker[]>
  count(): Promise<number>
  // スタミナを log.delta だけ動かし（0 から上限のあいだに収める）、同時に記録を残す
  // 動かしたあとの値を返す（ワーカーがいなければ何もせず null）
  changeStamina(log: StaminaLog): Promise<number | null>
  // ランクと本人確認の状態だけを書き換える（見つかれば true）
  setRank(id: string, rank: Rank): Promise<boolean>
  setKycStatus(id: string, status: KycStatus): Promise<boolean>
}

// スタミナを増減した記録
export interface StaminaLog {
  id: string
  workerId: string
  delta: number
  reason: StaminaReason
  note: string
  createdAt: number
}

export interface StaminaLogRepository {
  // 新しい順に、limit 件まで
  listRecent(limit: number): Promise<StaminaLog[]>
}
