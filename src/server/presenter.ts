import type { SiteMission } from '@/application/usecase/list-site-missions'
import type {
  AssignmentDto,
  CompanyDto,
  MissionDto,
  SiteMissionDto,
  VenueDto,
} from '@/contract/api'
import { autoApprovalDueAt, type Assignment } from '@/domain/assignment'
import type { Company } from '@/domain/company'
import type { Mission } from '@/domain/mission'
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
  }
}

export function toSiteMissionDto(site: SiteMission): SiteMissionDto {
  return {
    ...toMissionDto(site.mission, site.appliedCount),
    checkinCode: site.mission.checkinCode,
    favoriteCount: site.favoriteCount,
    crew: site.crew.map(({ assignment, worker }) => ({
      assignment: toAssignmentDto(assignment),
      workerName: worker.name,
      workerRank: worker.rank,
    })),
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
    cancelKind: assignment.cancelKind,
  }
}
