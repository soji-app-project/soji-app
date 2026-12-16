import {
  Arbitrate,
  ChangeStamina,
  ExportEstimates,
  GetAdminOverview,
  UpdateWorkerStanding,
} from '@/application/usecase/admin'
import { CancelAssignment } from '@/application/usecase/cancel-assignment'
import {
  AuthenticateCompany,
  EnterDemoCompany,
  LoginCompany,
  LogoutCompany,
  RegisterCompany,
} from '@/application/usecase/company-account'
import { CloseMission, CreateMission, UpdateMission } from '@/application/usecase/manage-missions'
import { ListFavorites, SetFavorite } from '@/application/usecase/favorite-missions'
import { AddPhoto, GetPhoto } from '@/application/usecase/site-report'
import { CountUnread, PostMessage, ReadThread } from '@/application/usecase/chat'
import { D1MessageRepository } from '@/gateway/message-repository'
import { GetStatement, SendOffers, SetFavoriteWorker } from '@/application/usecase/company-workers'
import { D1FavoriteWorkerRepository, D1OfferRepository } from '@/gateway/offer-repository'
import { D1FavoriteRepository } from '@/gateway/favorite-repository'
import { D1PhotoRepository } from '@/gateway/photo-repository'
import { CreateVenue, ListVenues } from '@/application/usecase/manage-venues'
import { ReviewAssignment } from '@/application/usecase/review-assignment'
import { ApplyToMission } from '@/application/usecase/apply-to-mission'
import { CheckIn } from '@/application/usecase/check-in'
import { CheckOut } from '@/application/usecase/check-out'
import { EnsureWorker } from '@/application/usecase/ensure-worker'
import { GetWorkerProfile } from '@/application/usecase/get-worker-profile'
import { GetMissionDetail } from '@/application/usecase/get-mission-detail'
import { ListMyAssignments } from '@/application/usecase/list-my-assignments'
import { ListSiteMissions } from '@/application/usecase/list-site-missions'
import { ReplenishDemoMissions } from '@/application/usecase/replenish-demo-missions'
import { SearchMissions } from '@/application/usecase/search-missions'
import { D1AssignmentRepository } from '@/gateway/assignment-repository'
import { D1CompanyRepository, D1CompanySessionRepository } from '@/gateway/company-repository'
import { D1MissionRepository } from '@/gateway/mission-repository'
import { D1VenueRepository } from '@/gateway/venue-repository'
import { D1StaminaLogRepository, D1WorkerRepository } from '@/gateway/worker-repository'
import { pbkdf2Hasher, randomSessionTokens } from '@/infra/crypto'
import { createDb } from '@/infra/db/client'
import { systemClock, uuidGenerator } from '@/infra/system'
import type { Env } from './env'

// 依存の組み立てはここだけで行う（ユースケースは具象クラスを知らない）
export function createContainer(env: Env) {
  const db = createDb(env.DB)
  const missions = new D1MissionRepository(db)
  const assignments = new D1AssignmentRepository(db)
  const workers = new D1WorkerRepository(db)
  const companies = new D1CompanyRepository(db)
  const sessions = new D1CompanySessionRepository(db)
  const venues = new D1VenueRepository(db)
  const favorites = new D1FavoriteRepository(db)
  const photos = new D1PhotoRepository(db)
  const messages = new D1MessageRepository(db)
  const favoriteWorkers = new D1FavoriteWorkerRepository(db)
  const offers = new D1OfferRepository(db)
  const staminaLogs = new D1StaminaLogRepository(db)
  const hasher = pbkdf2Hasher
  const tokens = randomSessionTokens
  const clock = systemClock
  const ids = uuidGenerator
  const listMyAssignments = new ListMyAssignments(missions, assignments, photos, clock)
  return {
    getWorkerProfile: new GetWorkerProfile(listMyAssignments),
    ensureWorker: new EnsureWorker(workers, clock, ids),
    searchMissions: new SearchMissions(missions, assignments, favorites, offers, clock),
    setFavorite: new SetFavorite(missions, favorites, clock),
    listFavorites: new ListFavorites(favorites),
    enterDemoCompany: new EnterDemoCompany(companies, sessions, venues, tokens, clock),
    getMissionDetail: new GetMissionDetail(missions, assignments, workers, clock),
    applyToMission: new ApplyToMission(missions, assignments, workers, clock, ids),
    listMyAssignments,
    checkIn: new CheckIn(missions, assignments, clock),
    checkOut: new CheckOut(missions, assignments, photos, clock),
    addPhoto: new AddPhoto(missions, assignments, photos, clock, ids),
    getPhoto: new GetPhoto(missions, assignments, photos),
    readThread: new ReadThread(missions, assignments, messages, clock),
    postMessage: new PostMessage(missions, assignments, messages, photos, clock, ids),
    countUnread: new CountUnread(messages),
    cancelAssignment: new CancelAssignment(missions, assignments, clock),
    reviewAssignment: new ReviewAssignment(missions, assignments, clock),
    listSiteMissions: new ListSiteMissions(
      missions,
      assignments,
      workers,
      favorites,
      photos,
      favoriteWorkers,
      offers,
      clock,
    ),
    setFavoriteWorker: new SetFavoriteWorker(missions, assignments, favoriteWorkers, clock),
    sendOffers: new SendOffers(missions, favoriteWorkers, offers, clock),
    getStatement: new GetStatement(missions, assignments, workers, clock),
    getAdminOverview: new GetAdminOverview(
      missions,
      assignments,
      workers,
      companies,
      staminaLogs,
      clock,
    ),
    changeStamina: new ChangeStamina(workers, clock, ids),
    updateWorkerStanding: new UpdateWorkerStanding(workers),
    arbitrate: new Arbitrate(assignments, messages),
    exportEstimates: new ExportEstimates(missions, assignments, clock),
    replenishDemoMissions: new ReplenishDemoMissions(missions, companies, venues, clock, ids),
    registerCompany: new RegisterCompany(companies, sessions, hasher, tokens, clock, ids),
    loginCompany: new LoginCompany(companies, sessions, hasher, tokens, clock),
    authenticateCompany: new AuthenticateCompany(
      companies,
      sessions,
      tokens,
      clock,
      env.DEMO_MODE === 'true',
    ),
    logoutCompany: new LogoutCompany(sessions, tokens),
    createVenue: new CreateVenue(venues, clock, ids),
    listVenues: new ListVenues(venues),
    createMission: new CreateMission(missions, venues, clock, ids),
    updateMission: new UpdateMission(missions, assignments, clock),
    closeMission: new CloseMission(missions, clock),
  }
}

export type Container = ReturnType<typeof createContainer>
