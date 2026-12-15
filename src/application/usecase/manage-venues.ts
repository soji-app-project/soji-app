import type { VenueRepository } from '@/domain/repositories'
import type { Venue } from '@/domain/venue'
import type { Clock, IdGenerator } from '../ports'

export type VenueInput = Omit<Venue, 'id' | 'companyId' | 'createdAt'>

// 企業側: 店舗を登録する
export class CreateVenue {
  constructor(
    private readonly venues: VenueRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(companyId: string, input: VenueInput): Promise<Venue> {
    const venue: Venue = {
      ...input,
      id: this.ids.next(),
      companyId,
      createdAt: this.clock.now(),
    }
    await this.venues.add(venue)
    return venue
  }
}

export class ListVenues {
  constructor(private readonly venues: VenueRepository) {}

  execute(companyId: string): Promise<Venue[]> {
    return this.venues.listByCompany(companyId)
  }
}
