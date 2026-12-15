import { STAMINA_INITIAL } from '@/domain/admin'
import type { WorkerRepository } from '@/domain/repositories'
import type { Worker } from '@/domain/worker'
import type { Clock, IdGenerator } from '../ports'

// 本人確認を入れるまでの仮の入り口: ID が無い・見つからない訪問者にお試しワーカーを発行する
export class EnsureWorker {
  constructor(
    private readonly workers: WorkerRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(workerId: string | undefined): Promise<Worker> {
    if (workerId) {
      const found = await this.workers.findById(workerId)
      if (found) return found
    }
    const id = this.ids.next()
    const worker: Worker = {
      id,
      name: `ワーカー-${id.slice(0, 4).toUpperCase()}`,
      rank: 'B',
      stamina: STAMINA_INITIAL,
      kycStatus: 'none',
      createdAt: this.clock.now(),
    }
    await this.workers.save(worker)
    return worker
  }
}
