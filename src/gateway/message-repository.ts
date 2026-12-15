import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import {
  isChatSide,
  isIrregularCategory,
  isMessageKind,
  type ChatSide,
  type Message,
} from '@/domain/chat'
import type { AssignmentStatus } from '@/domain/assignment'
import type { MessageRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { messageReads, messages } from '@/infra/db/schema'

// D1 は 1 文の変数の数に上限があるので、ID は分けて引く
const CHUNK = 80

function toMessage(row: typeof messages.$inferSelect): Message {
  if (!isChatSide(row.sender)) throw new Error(`unknown sender: ${row.sender}`)
  if (!isMessageKind(row.kind)) throw new Error(`unknown message kind: ${row.kind}`)
  if (row.category !== null && !isIrregularCategory(row.category))
    throw new Error(`unknown category: ${row.category}`)
  return { ...row, sender: row.sender, kind: row.kind, category: row.category }
}

export class D1MessageRepository implements MessageRepository {
  constructor(private readonly db: Db) {}

  async addIfOpen(
    message: Message,
    openStatuses: readonly AssignmentStatus[],
    maxCount: number,
  ): Promise<boolean> {
    // 応募の状態・連絡の数の確認と追加を 1 文で行う（確定と同時に来た連絡を入れないように）
    const statuses = sql.join(
      openStatuses.map((s) => sql`${s}`),
      sql`, `,
    )
    const result = await this.db.run(sql`
      INSERT INTO messages (id, assignment_id, sender, kind, category, body, photo_id, created_at)
      SELECT ${message.id}, ${message.assignmentId}, ${message.sender}, ${message.kind},
             ${message.category}, ${message.body}, ${message.photoId}, ${message.createdAt}
      WHERE EXISTS (
        SELECT 1 FROM assignments
        WHERE id = ${message.assignmentId} AND status IN (${statuses})
      )
      AND (
        SELECT count(*) FROM messages WHERE assignment_id = ${message.assignmentId}
      ) < ${maxCount}
    `)
    return result.meta.changes > 0
  }

  async listByAssignments(assignmentIds: string[]): Promise<Message[]> {
    const found: Message[] = []
    for (let i = 0; i < assignmentIds.length; i += CHUNK) {
      const rows = await this.db
        .select()
        .from(messages)
        .where(inArray(messages.assignmentId, assignmentIds.slice(i, i + CHUNK)))
        .orderBy(asc(messages.createdAt))
      found.push(...rows.map(toMessage))
    }
    return found.sort((a, b) => a.createdAt - b.createdAt)
  }

  async markRead(assignmentId: string, side: ChatSide, readAt: number): Promise<void> {
    // いまの記録より新しいときだけ書く（開いているだけでは書き込まない）
    await this.db.run(sql`
      INSERT INTO message_reads (assignment_id, side, read_at)
      VALUES (${assignmentId}, ${side}, ${readAt})
      ON CONFLICT (assignment_id, side) DO UPDATE SET read_at = excluded.read_at
      WHERE excluded.read_at > message_reads.read_at
    `)
  }

  async readTimes(assignmentIds: string[], side: ChatSide): Promise<Map<string, number>> {
    const times = new Map<string, number>()
    for (let i = 0; i < assignmentIds.length; i += CHUNK) {
      const rows = await this.db
        .select()
        .from(messageReads)
        .where(
          and(
            inArray(messageReads.assignmentId, assignmentIds.slice(i, i + CHUNK)),
            eq(messageReads.side, side),
          ),
        )
      for (const row of rows) times.set(row.assignmentId, row.readAt)
    }
    return times
  }
}
