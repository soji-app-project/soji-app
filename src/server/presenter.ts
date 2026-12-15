import type { AdminOverview } from '@/application/usecase/admin'
import type { SiteMission } from '@/application/usecase/list-site-missions'
import type {
  AdminOverviewDto,
  AssignmentDto,
  CompanyDto,
  MessageDto,
  MissionDto,
  PhotoDto,
  SiteMissionDto,
  StatementDto,
  VenueDto,
} from '@/contract/api'
import type { Statement } from '@/application/usecase/company-workers'
import { autoApprovalDueAt, totalPayYen, type Assignment } from '@/domain/assignment'
import type { Message } from '@/domain/chat'
import { isDemoCompany, type Company } from '@/domain/company'
import type { Mission } from '@/domain/mission'
import type { Photo } from '@/domain/report'
import type { Venue } from '@/domain/venue'

// ワーカー向けの形には到着確認コードを含めない
export function toMissionDto(mission: Mission, appliedCount: number): MissionDto {
  return {
    id: mission.id,
    companyName: mission.companyName,
    siteName: mission.siteName,
    title: mission.title,
    description: mission.description,
    area: mission.area,
    address: mission.address,
    nearestStation: mission.nearestStation,
    walkMinutes: mission.walkMinutes,
    lat: mission.lat,
    lng: mission.lng,
    rewardYen: mission.rewardYen,
    requiredRank: mission.requiredRank,
    startsAt: mission.startsAt,
    endsAt: mission.endsAt,
    capacity: mission.capacity,
    appliedCount,
    closedAt: mission.closedAt,
    revision: mission.revision,
    transportKind: mission.transportKind,
    transportYen: mission.transportYen,
    checklist: mission.checklist,
    photoSpots: mission.photoSpots,
    floorAreaM2: mission.floorAreaM2,
    sharedDemo: isDemoCompany(mission.companyId),
  }
}

export function toSiteMissionDto(site: SiteMission, unread: Map<string, number>): SiteMissionDto {
  return {
    ...toMissionDto(site.mission, site.appliedCount),
    checkinCode: site.mission.checkinCode,
    favoriteCount: site.favoriteCount,
    offerCount: site.offerCount,
    crew: site.crew.map(({ assignment, worker, photos, favoriteWorker }) => ({
      assignment: toAssignmentDto(assignment),
      workerName: worker.name,
      workerRank: worker.rank,
      photos: photos.map(toPhotoDto),
      favoriteWorker,
      unreadCount: unread.get(assignment.id) ?? 0,
    })),
  }
}

export function toPhotoDto(photo: Photo): PhotoDto {
  return { id: photo.id, kind: photo.kind, spot: photo.spot, createdAt: photo.createdAt }
}

export function toMessageDto(message: Message): MessageDto {
  return {
    id: message.id,
    sender: message.sender,
    kind: message.kind,
    category: message.category,
    body: message.body,
    photoId: message.photoId,
    createdAt: message.createdAt,
  }
}

// 明細は、返す項目をここで選ぶ（ワーカーの ID などを外に出さない）
export function toStatementDto(statement: Statement): StatementDto {
  return {
    ...statement.yearMonth,
    lines: statement.lines.map((line) => ({
      assignmentId: line.assignmentId,
      approvedAt: line.approvedAt,
      missionTitle: line.missionTitle,
      venueName: line.venueName,
      workerName: line.workerName,
      partial: line.partial,
      payYen: line.payYen,
      transportYen: line.transportYen,
      totalYen: totalPayYen(line),
    })),
    total: statement.total,
  }
}

export function toCompanyDto(company: Company): CompanyDto {
  return { id: company.id, name: company.name, email: company.email }
}

export function toVenueDto(venue: Venue): VenueDto {
  return {
    id: venue.id,
    name: venue.name,
    address: venue.address,
    area: venue.area,
    nearestStation: venue.nearestStation,
    walkMinutes: venue.walkMinutes,
    lat: venue.lat,
    lng: venue.lng,
  }
}

export function toAssignmentDto(assignment: Assignment): AssignmentDto {
  return {
    id: assignment.id,
    missionId: assignment.missionId,
    status: assignment.status,
    appliedAt: assignment.appliedAt,
    checkedInAt: assignment.checkedInAt,
    checkedOutAt: assignment.checkedOutAt,
    approvedAt: assignment.approvedAt,
    autoApprovalDueAt: autoApprovalDueAt(assignment),
    outcome: assignment.outcome,
    payYen: assignment.payYen,
    transportYen: assignment.transportYen,
    checked: assignment.checked,
    dirtLevel: assignment.dirtLevel,
    rating: assignment.rating,
    cancelKind: assignment.cancelKind,
  }
}

export function toAdminOverviewDto(o: AdminOverview): AdminOverviewDto {
  return {
    workerCount: o.workerCount,
    companyCount: o.companyCount,
    missionCount: o.missionCount,
    scannedCount: o.scannedCount,
    scanLimit: o.scanLimit,
    statusCounts: o.overview.assignments,
    confirmedPayYen: o.overview.confirmedPayYen,
    confirmedTransportYen: o.overview.confirmedTransportYen,
    confirmedTotalYen: o.overview.confirmedTotalYen,
    workers: o.workers.map((w) => ({
      id: w.id,
      name: w.name,
      rank: w.rank,
      stamina: w.stamina,
      kycStatus: w.kycStatus,
      createdAt: w.createdAt,
    })),
    // パスワードに関わる値は出さない
    companies: o.companies.map((c) => ({
      id: c.id,
      name: c.name,
      email: c.email,
      createdAt: c.createdAt,
    })),
    // 到着確認コードなど、案件のほかの値は出さない
    assignments: o.assignments.map(({ assignment, mission, workerName }) => ({
      id: assignment.id,
      missionTitle: mission.title,
      siteName: mission.siteName,
      startsAt: mission.startsAt,
      workerId: assignment.workerId,
      workerName,
      status: assignment.status,
      payYen: assignment.payYen,
      transportYen: assignment.transportYen,
      adminNote: assignment.adminNote,
    })),
    staminaLogs: o.staminaLogs.map((l) => ({
      id: l.id,
      workerName: l.workerName,
      delta: l.delta,
      reason: l.reason,
      note: l.note,
      createdAt: l.createdAt,
    })),
  }
}
