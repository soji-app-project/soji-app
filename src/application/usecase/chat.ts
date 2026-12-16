import {
  canSendMessage,
  countUnread,
  judgeMessage,
  MAX_MESSAGES_PER_THREAD,
  readUpTo,
  sendableStatuses,
  type ChatSide,
  type IrregularCategory,
  type Message,
  type MessageError,
  type MessageKind,
} from '@/domain/chat'
import { settle, type Assignment } from '@/domain/assignment'
import type {
  AssignmentRepository,
  MessageRepository,
  MissionRepository,
  PhotoRepository,
} from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
import type { Clock, IdGenerator } from '../ports'

// やり取りに加われるのは、応募した本人と、その案件を掲載した企業だけ
// （companyId に null を渡すと、運営として、どの企業のものでもない案件のやり取りだけを扱える）
export type ChatParty = { workerId: string } | { companyId: string | null }

const sideOf = (party: ChatParty): ChatSide => ('workerId' in party ? 'worker' : 'company')

type Repos = { missions: MissionRepository; assignments: AssignmentRepository }

// その人が加われる応募を求める（加われなければ null）
// 時間の経過で決まる状態（自動の確定・無断欠勤）は、進めて保存してから返す
async function findForParty(
  repos: Repos,
  assignmentId: string,
  party: ChatParty,
  now: number,
): Promise<Assignment | null> {
  const found = await repos.assignments.findById(assignmentId)
  if (!found) return null
  const mission = await repos.missions.findById(found.missionId)
  if (!mission) return null
  const allowed =
    'workerId' in party ? found.workerId === party.workerId : mission.companyId === party.companyId
  if (!allowed) return null
  const settled = settle(found, mission, now)
  if (settled === found) return found
  // 保存できなかったときは、別の操作が先に状態を変えているので読み直す
  return (await repos.assignments.transition(settled, found.status))
    ? settled
    : repos.assignments.findById(assignmentId)
}

export interface Thread {
  messages: Message[]
  // いま連絡を送れるか（確定・取り消しのあとは読むだけ）
  canSend: boolean
}

// やり取りを読む（読んだ時刻を記録し、相手からの未読を 0 にする）
export class ReadThread {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly messages: MessageRepository,
    private readonly clock: Clock,
  ) {}

  async execute(assignmentId: string, party: ChatParty): Promise<Thread | null> {
    const assignment = await findForParty(
      { missions: this.missions, assignments: this.assignments },
      assignmentId,
      party,
      this.clock.now(),
    )
    if (!assignment) return null
    const messages = await this.messages.listByAssignments([assignment.id])
    const upTo = readUpTo(messages, sideOf(party))
    if (upTo !== null) await this.messages.markRead(assignment.id, sideOf(party), upTo)
    return { messages, canSend: canSendMessage(assignment.status) }
  }
}

export class PostMessage {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly messages: MessageRepository,
    private readonly photos: PhotoRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(input: {
    assignmentId: string
    party: ChatParty
    kind: MessageKind
    category: IrregularCategory | null
    body: string
    // 一緒に送る報告用の写真（先に送っておいたもの）
    photoId: string | null
  }): Promise<Result<Message, MessageError | 'NOT_FOUND'>> {
    const now = this.clock.now()
    const assignment = await findForParty(
      { missions: this.missions, assignments: this.assignments },
      input.assignmentId,
      input.party,
      now,
    )
    if (!assignment) return err('NOT_FOUND')
    const sender = sideOf(input.party)
    // 付ける写真は、この応募の報告用の写真であること
    if (input.photoId !== null) {
      const photos = await this.photos.listByAssignments([assignment.id])
      if (!photos.some((p) => p.id === input.photoId && p.kind === 'issue'))
        return err('BAD_REQUEST')
    }
    const problem = judgeMessage({
      status: assignment.status,
      sender,
      kind: input.kind,
      category: input.category,
      body: input.body,
      hasPhoto: input.photoId !== null,
    })
    if (problem) return err(problem)
    const message: Message = {
      id: this.ids.next(),
      assignmentId: assignment.id,
      sender,
      kind: input.kind,
      category: input.category,
      body: input.body.trim(),
      photoId: input.photoId,
      createdAt: now,
    }
    // 状態と数は、保存と同じ文でもう一度確かめる
    const saved = await this.messages.addIfOpen(
      message,
      sendableStatuses(input.kind),
      MAX_MESSAGES_PER_THREAD,
    )
    if (saved) return ok(message)
    const current = await this.assignments.findById(assignment.id)
    return err(current && canSendMessage(current.status) ? 'THREAD_FULL' : 'CHAT_CLOSED')
  }
}

// 応募ごとの、まだ読んでいない連絡の数（一覧に印を出すのに使う）
export class CountUnread {
  constructor(private readonly messages: MessageRepository) {}

  async execute(assignmentIds: string[], side: ChatSide): Promise<Map<string, number>> {
    const [messages, readTimes] = await Promise.all([
      this.messages.listByAssignments(assignmentIds),
      this.messages.readTimes(assignmentIds, side),
    ])
    return new Map(
      assignmentIds.map((id) => [
        id,
        countUnread(
          messages.filter((m) => m.assignmentId === id),
          side,
          readTimes.get(id) ?? null,
        ),
      ]),
    )
  }
}
