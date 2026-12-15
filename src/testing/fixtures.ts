import type { Assignment } from '@/domain/assignment'
import type { Mission } from '@/domain/mission'
import type { Worker } from '@/domain/worker'

// テストの基準時刻（2026-12-14 12:00 JST）
export const NOW = Date.UTC(2026, 11, 14, 3, 0, 0)
export const MINUTE = 60_000
export const HOUR = 60 * MINUTE

export function buildMission(overrides: Partial<Mission> = {}): Mission {
  return {
    id: 'mission-1',
    companyName: 'テストホテル',
    siteName: '本館',
    title: '客室清掃',
    description: '客室の清掃',
    area: '新宿',
    address: '東京都新宿区新宿 3-1-1 テストビル 2 階',
    nearestStation: '新宿',
    walkMinutes: 5,
    lat: 35.69,
    lng: 139.7,
    rewardYen: 6000,
    requiredRank: 'B',
    startsAt: NOW + 2 * HOUR,
    endsAt: NOW + 5 * HOUR,
    capacity: 2,
    checkinCode: 'ABC123',
    companyId: null,
    closedAt: null,
    revision: 0,
    transportKind: 'none',
    transportYen: 0,
    checklist: [],
    photoSpots: [],
    floorAreaM2: null,
    ...overrides,
  }
}

export function buildWorker(overrides: Partial<Worker> = {}): Worker {
  return {
    id: 'worker-1',
    name: 'テスト太郎',
    rank: 'B',
    stamina: 100,
    kycStatus: 'none',
    createdAt: NOW - HOUR,
    ...overrides,
  }
}

export function buildAssignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    id: 'assignment-1',
    missionId: 'mission-1',
    workerId: 'worker-1',
    status: 'applied',
    appliedAt: NOW - HOUR,
    checkedInAt: null,
    checkedOutAt: null,
    approvedAt: null,
    outcome: null,
    payYen: null,
    transportYen: null,
    checked: null,
    dirtLevel: null,
    rating: null,
    adminNote: null,
    cancelledAt: null,
    cancelKind: null,
    ...overrides,
  }
}
