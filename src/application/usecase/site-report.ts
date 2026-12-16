import { canAddPhoto } from '@/domain/assignment'
import type {
  AssignmentRepository,
  MissionRepository,
  PhotoRepository,
} from '@/domain/repositories'
import {
  detectImageType,
  judgePhotoAdd,
  MAX_ISSUE_PHOTOS,
  type Photo,
  type PhotoAddError,
  type PhotoKind,
} from '@/domain/report'
import { err, ok, type Result } from '@/domain/result'
import type { Clock, IdGenerator } from '../ports'

// ワーカー側: 現場で撮った写真を、作業中の応募に付ける
export class AddPhoto {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly photos: PhotoRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(input: {
    workerId: string
    assignmentId: string
    kind: PhotoKind
    // 企業が決めた「撮る場所」の番号（報告用の写真は null）
    spot: number | null
    contentType: string
    data: Uint8Array
  }): Promise<Result<Photo, PhotoAddError | 'NOT_FOUND' | 'INVALID_STATUS'>> {
    const assignment = await this.assignments.findById(input.assignmentId)
    if (!assignment || assignment.workerId !== input.workerId) return err('NOT_FOUND')
    if (!canAddPhoto(assignment)) return err('INVALID_STATUS')
    const mission = await this.missions.findById(assignment.missionId)
    if (!mission) return err('NOT_FOUND')
    const existing = await this.photos.listByAssignments([assignment.id])
    const problem = judgePhotoAdd({
      kind: input.kind,
      spot: input.spot,
      spotCount: mission.photoSpots.length,
      contentType: input.contentType,
      detectedType: detectImageType(input.data),
      bytes: input.data.byteLength,
      issueCount: existing.filter((p) => p.kind === 'issue').length,
      totalBytes: await this.photos.totalBytes(),
    })
    if (problem) return err(problem)
    const photo: Photo = {
      id: this.ids.next(),
      assignmentId: assignment.id,
      kind: input.kind,
      spot: input.spot,
      contentType: input.contentType,
      bytes: input.data.byteLength,
      createdAt: this.clock.now(),
    }
    // 作業中であること（と報告用の枚数）は、保存と同じ文でもう一度確かめる
    const saved =
      input.spot === null
        ? await this.photos.addIssue(photo, input.data, MAX_ISSUE_PHOTOS)
        : await this.photos.putAtSpot(photo, input.data)
    if (saved) return ok(photo)
    const now = await this.assignments.findById(assignment.id)
    return err(now && canAddPhoto(now) ? 'TOO_MANY_PHOTOS' : 'INVALID_STATUS')
  }
}

// 写真を見られるのは、撮った本人と、その案件を掲載した企業だけ
// （viewer.companyId に null を渡すと、運営として、どの企業のものでもない案件の写真だけを見られる）
export type PhotoViewer = { workerId: string } | { companyId: string | null }

export class GetPhoto {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly photos: PhotoRepository,
  ) {}

  async execute(
    photoId: string,
    viewer: PhotoViewer,
  ): Promise<{ photo: Photo; data: Uint8Array } | null> {
    const found = await this.photos.findWithData(photoId)
    if (!found) return null
    const assignment = await this.assignments.findById(found.photo.assignmentId)
    if (!assignment) return null
    if ('workerId' in viewer) return assignment.workerId === viewer.workerId ? found : null
    const mission = await this.missions.findById(assignment.missionId)
    return mission && mission.companyId === viewer.companyId ? found : null
  }
}
