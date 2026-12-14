import type { AssignmentDto, MissionDto, SiteMissionDto } from '@/contract/api'
import { autoApprovalDueAt, type Assignment } from '@/domain/assignment'
import type { Mission } from '@/domain/mission'

// ワーカー向けの形には到着確認コードを含めない
export function toMissionDto(mission: Mission, appliedCount: number): MissionDto {
  return {
    id: mission.id,
    companyName: mission.companyName,
    siteName: mission.siteName,
    title: mission.title,
    description: mission.description,
    area: mission.area,
    nearestStation: mission.nearestStation,
    walkMinutes: mission.walkMinutes,
    rewardYen: mission.rewardYen,
    requiredRank: mission.requiredRank,
    startsAt: mission.startsAt,
    endsAt: mission.endsAt,
    capacity: mission.capacity,
    appliedCount,
  }
}

export function toSiteMissionDto(mission: Mission, appliedCount: number): SiteMissionDto {
  return { ...toMissionDto(mission, appliedCount), checkinCode: mission.checkinCode }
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
  }
}
