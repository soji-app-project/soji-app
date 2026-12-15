import { eq, inArray, sql } from 'drizzle-orm'
import type { PhotoRepository } from '@/domain/repositories'
import { isPhotoKind, type Photo } from '@/domain/report'
import type { Db } from '@/infra/db/client'
import { assignmentPhotos } from '@/infra/db/schema'

// 一覧では画像そのものを読まない（大きいので、1 枚ずつ取り出す）
const META = {
  id: assignmentPhotos.id,
  assignmentId: assignmentPhotos.assignmentId,
  kind: assignmentPhotos.kind,
  spot: assignmentPhotos.spot,
  contentType: assignmentPhotos.contentType,
  bytes: assignmentPhotos.bytes,
  createdAt: assignmentPhotos.createdAt,
}

function toPhoto(row: Omit<typeof assignmentPhotos.$inferSelect, 'data'>): Photo {
  if (!isPhotoKind(row.kind)) throw new Error(`unknown photo kind: ${row.kind}`)
  return { ...row, kind: row.kind }
}

// D1 は ArrayBuffer を BLOB として受け取る
const toBuffer = (data: Uint8Array): ArrayBuffer =>
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer

// D1 は 1 文の変数の数に上限があるので、ID は分けて引く
const CHUNK = 80

export class D1PhotoRepository implements PhotoRepository {
  constructor(private readonly db: Db) {}

  async putAtSpot(photo: Photo, data: Uint8Array): Promise<boolean> {
    // 作業中であることの確認と、入れる・置き換えるを 1 文で行う
    const result = await this.db.run(sql`
      INSERT INTO assignment_photos (id, assignment_id, kind, spot, content_type, bytes, data, created_at)
      SELECT ${photo.id}, ${photo.assignmentId}, ${photo.kind}, ${photo.spot},
             ${photo.contentType}, ${photo.bytes}, ${toBuffer(data)}, ${photo.createdAt}
      WHERE EXISTS (
        SELECT 1 FROM assignments WHERE id = ${photo.assignmentId} AND status = 'working'
      )
      ON CONFLICT (assignment_id, kind, spot) DO UPDATE SET
        id = excluded.id, content_type = excluded.content_type, bytes = excluded.bytes,
        data = excluded.data, created_at = excluded.created_at
    `)
    return result.meta.changes > 0
  }

  async addIssue(photo: Photo, data: Uint8Array, maxCount: number): Promise<boolean> {
    // 作業中であること・枚数の上限の確認と、追加を 1 文で行う
    const result = await this.db.run(sql`
      INSERT INTO assignment_photos (id, assignment_id, kind, spot, content_type, bytes, data, created_at)
      SELECT ${photo.id}, ${photo.assignmentId}, 'issue', NULL,
             ${photo.contentType}, ${photo.bytes}, ${toBuffer(data)}, ${photo.createdAt}
      WHERE EXISTS (
        SELECT 1 FROM assignments WHERE id = ${photo.assignmentId} AND status = 'working'
      )
      AND (
        SELECT count(*) FROM assignment_photos
        WHERE assignment_id = ${photo.assignmentId} AND kind = 'issue'
      ) < ${maxCount}
    `)
    return result.meta.changes > 0
  }

  async totalBytes(): Promise<number> {
    const row = await this.db
      .select({ total: sql<number>`coalesce(sum(${assignmentPhotos.bytes}), 0)` })
      .from(assignmentPhotos)
      .get()
    return row?.total ?? 0
  }

  async listByAssignments(assignmentIds: string[]): Promise<Photo[]> {
    const photos: Photo[] = []
    for (let i = 0; i < assignmentIds.length; i += CHUNK) {
      const rows = await this.db
        .select(META)
        .from(assignmentPhotos)
        .where(inArray(assignmentPhotos.assignmentId, assignmentIds.slice(i, i + CHUNK)))
      photos.push(...rows.map(toPhoto))
    }
    return photos.sort((a, b) => a.createdAt - b.createdAt)
  }

  async findWithData(id: string): Promise<{ photo: Photo; data: Uint8Array } | null> {
    const row = await this.db
      .select()
      .from(assignmentPhotos)
      .where(eq(assignmentPhotos.id, id))
      .get()
    if (!row) return null
    const { data, ...meta } = row
    // D1 は BLOB を数の配列や ArrayBuffer で返すことがあるので、どれでも Uint8Array にそろえる
    const raw = data as unknown as ArrayBuffer | ArrayLike<number>
    return {
      photo: toPhoto(meta),
      data: raw instanceof ArrayBuffer ? new Uint8Array(raw) : Uint8Array.from(raw),
    }
  }
}
