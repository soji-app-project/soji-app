import { describe, expect, it } from 'vitest'
import { AUTO_APPROVE_AFTER_MS } from '@/domain/assignment'
import { buildAssignment, buildMission, buildWorker, HOUR, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryCompanyRepository,
  InMemoryMessageRepository,
  InMemoryMissionRepository,
  InMemoryStaminaLogRepository,
  InMemoryWorkerRepository,
  SequentialIds,
} from '@/testing/in-memory'
import {
  Arbitrate,
  ChangeStamina,
  ExportEstimates,
  GetAdminOverview,
  UpdateWorkerStanding,
} from './admin'

function setup() {
  const missions = new InMemoryMissionRepository([
    buildMission({
      id: 'past',
      startsAt: NOW - 5 * HOUR,
      endsAt: NOW - 3 * HOUR,
      floorAreaM2: 120,
    }),
    buildMission({ id: 'next', startsAt: NOW + 2 * HOUR, endsAt: NOW + 4 * HOUR }),
  ])
  const assignments = new InMemoryAssignmentRepository([
    // 退勤から自動確定の時間が過ぎている（保存された状態は承認待ちのまま）
    buildAssignment({
      id: 'a-done',
      missionId: 'past',
      workerId: 'worker-1',
      status: 'completed',
      appliedAt: NOW - 6 * HOUR,
      checkedInAt: NOW - 5 * HOUR,
      checkedOutAt: NOW - AUTO_APPROVE_AFTER_MS - 1,
      payYen: 3000,
      transportYen: 500,
      dirtLevel: 2,
    }),
    // 来ないまま案件が終わった
    buildAssignment({
      id: 'a-absent',
      missionId: 'past',
      workerId: 'worker-2',
      appliedAt: NOW - 7 * HOUR,
    }),
    buildAssignment({ id: 'a-next', missionId: 'next', workerId: 'worker-1', appliedAt: NOW }),
  ])
  const staminaLogs = new InMemoryStaminaLogRepository()
  const workers = new InMemoryWorkerRepository(
    [
      buildWorker({ id: 'worker-1', name: '一郎', createdAt: NOW - 2 * HOUR }),
      buildWorker({ id: 'worker-2', name: '二郎', createdAt: NOW - HOUR, stamina: 20 }),
    ],
    staminaLogs,
  )
  const companies = new InMemoryCompanyRepository()
  const messages = new InMemoryMessageRepository(assignments)
  const clock = new FixedClock(NOW)
  return { missions, assignments, workers, companies, staminaLogs, messages, clock }
}

describe('GetAdminOverview', () => {
  it('正常系: 時間で決まる状態（自動確定・無断欠勤）を反映して、件数と確定した額を出すこと', async () => {
    const s = setup()
    const usecase = new GetAdminOverview(
      s.missions,
      s.assignments,
      s.workers,
      s.companies,
      s.staminaLogs,
      s.clock,
    )

    const result = await usecase.execute()

    expect(result.overview.assignments).toMatchObject({ approved: 1, no_show: 1, applied: 1 })
    expect(result.overview.confirmedTotalYen).toBe(3500)
    expect([result.workerCount, result.missionCount, result.scannedCount]).toEqual([2, 2, 3])
    // 一覧は新しい順
    expect(result.assignments.map((a) => a.assignment.id)).toEqual(['a-next', 'a-done', 'a-absent'])
    expect(result.assignments.map((a) => a.workerName)).toEqual(['一郎', '一郎', '二郎'])
    expect(result.workers.map((w) => w.id)).toEqual(['worker-2', 'worker-1'])
  })
})

describe('ChangeStamina', () => {
  const build = (s: ReturnType<typeof setup>) =>
    new ChangeStamina(s.workers, s.clock, new SequentialIds('log'))

  it('正常系: 没収した場合、スタミナが減り、理由つきの記録が残ること', async () => {
    const s = setup()

    const result = await build(s).execute({
      workerId: 'worker-1',
      delta: -30,
      reason: 'no_show',
      note: ' 無断欠勤 ',
    })

    expect(result).toEqual({ ok: true, value: { stamina: 70 } })
    expect(s.staminaLogs.items).toEqual([
      {
        id: 'log-1',
        workerId: 'worker-1',
        delta: -30,
        reason: 'no_show',
        note: '無断欠勤',
        createdAt: NOW,
      },
    ])
  })

  it('境界値: 0 を下回る没収・100 を上回る付与は、端に収めること', async () => {
    const s = setup()

    const floor = await build(s).execute({
      workerId: 'worker-2',
      delta: -50,
      reason: 'manual',
      note: '',
    })
    const ceil = await build(s).execute({
      workerId: 'worker-1',
      delta: 10,
      reason: 'substitute_bonus',
      note: '',
    })

    expect(floor).toEqual({ ok: true, value: { stamina: 0 } })
    expect(ceil).toEqual({ ok: true, value: { stamina: 100 } })
  })

  it('異常系: 0 の変更・幅を超える変更・長すぎるメモ・いないワーカーへの変更は、スタミナを変えず記録も残さないこと', async () => {
    const s = setup()

    const zero = await build(s).execute({
      workerId: 'worker-1',
      delta: 0,
      reason: 'manual',
      note: '',
    })
    const nobody = await build(s).execute({
      workerId: 'none',
      delta: -10,
      reason: 'manual',
      note: '',
    })

    const over = await build(s).execute({
      workerId: 'worker-1',
      delta: -101,
      reason: 'manual',
      note: '',
    })
    const long = await build(s).execute({
      workerId: 'worker-1',
      delta: -10,
      reason: 'manual',
      note: 'あ'.repeat(201),
    })

    expect(zero).toEqual({ ok: false, error: 'STAMINA_CHANGE_OUT_OF_RANGE' })
    expect(over).toEqual({ ok: false, error: 'STAMINA_CHANGE_OUT_OF_RANGE' })
    expect(long).toEqual({ ok: false, error: 'NOTE_TOO_LONG' })
    expect((await s.workers.findById('worker-1'))?.stamina).toBe(100)
    expect(nobody).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(s.staminaLogs.items).toEqual([])
  })
})

describe('UpdateWorkerStanding', () => {
  it('正常系: 本人確認の状態とランクだけを書き換えること', async () => {
    const s = setup()
    const usecase = new UpdateWorkerStanding(s.workers)

    await usecase.setKycStatus('worker-2', 'verified')
    await usecase.setRank('worker-2', 'S')
    const missing = await usecase.setRank('none', 'S')

    expect(await s.workers.findById('worker-2')).toMatchObject({
      kycStatus: 'verified',
      rank: 'S',
      stamina: 20,
    })
    expect(missing).toEqual({ ok: false, error: 'NOT_FOUND' })
  })
})

describe('Arbitrate', () => {
  it('正常系: メモを残せて、からにすると消えること', async () => {
    const s = setup()
    const usecase = new Arbitrate(s.assignments, s.messages)

    await usecase.setNote('a-done', ' 返金を検討 ')
    const saved = (await s.assignments.findById('a-done'))?.adminNote
    await usecase.setNote('a-done', '  ')

    expect(saved).toBe('返金を検討')
    expect((await s.assignments.findById('a-done'))?.adminNote).toBeNull()
  })

  it('異常系: 長すぎるメモ・無い応募は断ること', async () => {
    const s = setup()
    const usecase = new Arbitrate(s.assignments, s.messages)

    expect(await usecase.setNote('a-done', 'あ'.repeat(200))).toEqual({ ok: true, value: null })
    expect(await usecase.setNote('a-done', 'あ'.repeat(201))).toEqual({
      ok: false,
      error: 'NOTE_TOO_LONG',
    })
    expect(await usecase.setNote('none', 'x')).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await usecase.readMessages('none')).toBeNull()
  })
})

describe('ExportEstimates', () => {
  it('正常系: 退勤まで終えた応募だけを、広さ・汚れ具合・実績の時間つきで書き出すこと', async () => {
    const s = setup()

    const csv = await new ExportEstimates(s.missions, s.assignments, s.clock).execute()

    const lines = csv.trim().split('\r\n')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('a-done')
    expect(lines[1]).toContain(',120,')
  })
})
