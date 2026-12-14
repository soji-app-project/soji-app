import type { Rank } from './rank'

export interface Worker {
  id: string
  name: string
  rank: Rank
  createdAt: number
}
