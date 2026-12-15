<script setup lang="ts">
// 運営の管理画面: 全体の数字・ワーカー・企業・応募（トラブルの対応）・見積もり用のデータ
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import type {
  AdminAssignmentDto,
  AdminWorkerDto,
  KycStatusDto,
  MessageDto,
  StaminaReasonDto,
} from '@/contract/api'
import { isLowStamina, MAX_NOTE_LENGTH, STAMINA_MAX, STAMINA_MAX_CHANGE } from '@/domain/admin'
import { RANKS } from '@/domain/rank'
import { api } from '../api/client'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/use-async'
import { formatDay, formatTime, formatYen } from '../lib/format'
import { messageFor } from '../lib/messages'

const route = useRoute()
const siteKey = typeof route.query.key === 'string' ? route.query.key : ''

const TABS = [
  { id: 'overview', label: '全体' },
  { id: 'workers', label: 'ワーカー' },
  { id: 'companies', label: '企業' },
  { id: 'assignments', label: '応募とトラブル' },
  { id: 'data', label: 'データ' },
] as const
type TabId = (typeof TABS)[number]['id']
const tab = ref<TabId>('overview')

// 表示を切り替えたら、前の操作の結果は消す（押していない操作の結果に見えないように）
function selectTab(id: TabId): void {
  tab.value = id
  actionError.value = null
  done.value = null
}

const STATUS_LABEL: Record<string, string> = {
  applied: '応募済み',
  working: '作業中',
  completed: '承認待ち',
  approved: '確定',
  cancelled: '取り消し',
  no_show: '無断欠勤',
}
const STATUS_ORDER = ['applied', 'working', 'completed', 'approved', 'cancelled', 'no_show']
const KYC_LABEL: Record<KycStatusDto, string> = {
  none: '未提出',
  pending: '確認中',
  verified: '確認済み',
  rejected: '不備あり',
}
const REASON_LABEL: Record<StaminaReasonDto, string> = {
  no_show: '無断欠勤',
  late_cancel: '直前の取り消し',
  substitute_bonus: '代打のボーナス',
  manual: 'そのほか',
}
const kycOptions = Object.entries(KYC_LABEL) as [KycStatusDto, string][]
const reasonOptions = Object.entries(REASON_LABEL) as [StaminaReasonDto, string][]

const loaded = useAsync(() => api.adminOverview(siteKey))
const data = computed(() => loaded.data.value)
const actionError = ref<string | null>(null)
const done = ref<string | null>(null)

// 操作を 1 つ実行して、結果を読み直す
const busy = ref(false)
async function act(run: () => Promise<unknown>, message: string): Promise<boolean> {
  // 二度押しで同じ操作が 2 回走らないよう、終わるまで次を受け付けない
  if (busy.value) return false
  busy.value = true
  actionError.value = null
  done.value = null
  try {
    await run()
    await loaded.run()
    done.value = message
    return true
  } catch (e) {
    actionError.value = messageFor(e)
    return false
  } finally {
    busy.value = false
  }
}

// ---- ワーカー ----
const openWorkerId = ref<string | null>(null)
const stamina = reactive({
  direction: 'take' as 'take' | 'give',
  points: 10,
  reason: 'no_show' as StaminaReasonDto,
  note: '',
})

function openWorker(worker: AdminWorkerDto): void {
  openWorkerId.value = openWorkerId.value === worker.id ? null : worker.id
  Object.assign(stamina, { direction: 'take', points: 10, reason: 'no_show', note: '' })
  actionError.value = null
  done.value = null
}

// 代打のボーナスは付与、欠勤と取り消しは没収にそろえる（そのほかは選んだまま）
function onReasonChange(): void {
  if (stamina.reason === 'substitute_bonus') stamina.direction = 'give'
  if (stamina.reason === 'no_show' || stamina.reason === 'late_cancel') stamina.direction = 'take'
}

async function submitStamina(worker: AdminWorkerDto): Promise<void> {
  const delta = stamina.direction === 'take' ? -stamina.points : stamina.points
  const ok = await act(
    () =>
      api.adminChangeStamina(siteKey, worker.id, {
        delta,
        reason: stamina.reason,
        note: stamina.note,
      }),
    `${worker.name} さんのスタミナを ${delta > 0 ? `${delta} 付与` : `${-delta} 没収`}しました`,
  )
  if (ok) stamina.note = ''
}

const setKyc = (worker: AdminWorkerDto, status: string): Promise<boolean> =>
  act(
    () => api.adminSetKyc(siteKey, worker.id, status as KycStatusDto),
    `${worker.name} さんの本人確認を「${KYC_LABEL[status as KycStatusDto]}」にしました`,
  )
const setRank = (worker: AdminWorkerDto, rank: string): Promise<boolean> =>
  act(
    () => api.adminSetRank(siteKey, worker.id, rank),
    `${worker.name} さんのランクを ${rank} にしました`,
  )
async function onSelect(
  e: Event,
  current: string,
  save: (value: string) => Promise<boolean>,
): Promise<void> {
  const select = e.target as HTMLSelectElement
  if (!(await save(select.value))) select.value = current
}

// ---- 応募とトラブル ----
const openAssignmentId = ref<string | null>(null)
const note = ref('')
const messages = ref<MessageDto[] | null>(null)

async function openAssignment(row: AdminAssignmentDto): Promise<void> {
  actionError.value = null
  done.value = null
  if (openAssignmentId.value === row.id) {
    openAssignmentId.value = null
    return
  }
  openAssignmentId.value = row.id
  note.value = row.adminNote ?? ''
  messages.value = null
  try {
    const thread = await api.adminMessages(siteKey, row.id)
    // 待っているあいだに別の応募を開いていたら、古い結果は捨てる
    if (openAssignmentId.value === row.id) messages.value = thread.messages
  } catch (e) {
    if (openAssignmentId.value === row.id) actionError.value = messageFor(e)
  }
}

const saveNote = (row: AdminAssignmentDto): Promise<boolean> =>
  act(() => api.adminSetNote(siteKey, row.id, note.value), 'メモを保存しました')

// ---- データ ----
const downloading = ref(false)
async function downloadCsv(): Promise<void> {
  actionError.value = null
  downloading.value = true
  try {
    const url = URL.createObjectURL(await api.adminEstimatesCsv(siteKey))
    const link = document.createElement('a')
    link.href = url
    link.download = 'soji-estimates.csv'
    link.click()
    // 保存が始まる前に取り消さないよう、少し置いてから片づける
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } catch (e) {
    actionError.value = messageFor(e)
  } finally {
    downloading.value = false
  }
}

onMounted(() => void loaded.run())
</script>

<template>
  <div class="sheet sheet--wide">
    <p class="sheet__brand">SOJI 運営</p>
    <h1 class="sheet__title">運営の管理画面</h1>

    <StateBlock
      :loading="loaded.loading.value && !data"
      :error="data ? null : loaded.error.value"
      @retry="loaded.run()"
    />

    <template v-if="data">
      <div class="tabs" role="tablist" aria-label="表示する内容">
        <button
          v-for="t in TABS"
          :id="`tab-${t.id}`"
          :key="t.id"
          type="button"
          role="tab"
          class="tabs__item cut-line"
          :class="tab === t.id ? 'cut-line--on' : 'cut-line--quiet'"
          :aria-selected="tab === t.id"
          @click="selectTab(t.id)"
        >
          {{ t.label }}
        </button>
      </div>

      <p v-if="actionError" class="notice" role="alert">{{ actionError }}</p>
      <p v-else-if="done" class="donemsg" role="status">{{ done }}</p>

      <section v-if="tab === 'overview'" aria-labelledby="tab-overview">
        <dl class="totals">
          <div>
            <dt>ワーカー</dt>
            <dd>{{ data.workerCount }} 人</dd>
          </div>
          <div>
            <dt>企業</dt>
            <dd>{{ data.companyCount }} 社</dd>
          </div>
          <div>
            <dt>案件</dt>
            <dd>{{ data.missionCount }} 件</dd>
          </div>
          <div class="totals__sum">
            <dt>確定した支払いの合計</dt>
            <dd>{{ formatYen(data.confirmedTotalYen) }}</dd>
          </div>
          <div>
            <dt>うち報酬</dt>
            <dd>{{ formatYen(data.confirmedPayYen) }}</dd>
          </div>
          <div>
            <dt>うち交通費</dt>
            <dd>{{ formatYen(data.confirmedTransportYen) }}</dd>
          </div>
        </dl>
        <p class="hint">
          企業が承認した分と、退勤から 15
          分たって自動で確定した分の合計です。支払いの仕組みとはまだつながっていないため、実際の入出金はここに出ません。
          <template v-if="data.scannedCount >= data.scanLimit">
            応募が多いため、新しい {{ data.scanLimit }} 件だけを集計しています。
          </template>
        </p>

        <h2 class="sub">応募の状態</h2>
        <dl class="totals totals--status">
          <div v-for="status in STATUS_ORDER" :key="status">
            <dt>{{ STATUS_LABEL[status] }}</dt>
            <dd>{{ data.statusCounts[status] ?? 0 }} 件</dd>
          </div>
        </dl>

        <h2 class="sub">スタミナの記録（新しい順）</h2>
        <p v-if="data.staminaLogs.length === 0" class="empty">
          まだ記録はありません。「ワーカー」から没収・付与すると、ここに残ります。
        </p>
        <div v-else class="tablewrap">
          <table class="lines">
            <thead>
              <tr>
                <th scope="col">日時</th>
                <th scope="col">ワーカー</th>
                <th scope="col" class="lines__num">増減</th>
                <th scope="col">理由</th>
                <th scope="col">メモ</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="log in data.staminaLogs" :key="log.id">
                <td>{{ formatDay(log.createdAt) }} {{ formatTime(log.createdAt) }}</td>
                <td>{{ log.workerName }}</td>
                <td class="lines__num" :class="{ 'lines__num--minus': log.delta < 0 }">
                  {{ log.delta > 0 ? `+${log.delta}` : log.delta }}
                </td>
                <td>{{ REASON_LABEL[log.reason] }}</td>
                <td>{{ log.note }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-else-if="tab === 'workers'" aria-labelledby="tab-workers">
        <p class="hint">
          登録の新しい順に {{ data.workers.length }} 人（全
          {{ data.workerCount }} 人）。本人確認は、確認した結果をここで記録します。
        </p>
        <ul class="rows">
          <li v-for="w in data.workers" :key="w.id" class="rows__item plate">
            <div class="rows__head">
              <p class="rows__name">
                {{ w.name }}
                <span class="rows__sub">ID {{ w.id.slice(0, 8) }}</span>
              </p>
              <dl class="facts">
                <div>
                  <dt>ランク</dt>
                  <dd>{{ w.rank }}</dd>
                </div>
                <div>
                  <dt>スタミナ</dt>
                  <dd :class="{ facts__low: isLowStamina(w.stamina) }">
                    {{ w.stamina }} / {{ STAMINA_MAX }}
                  </dd>
                </div>
                <div>
                  <dt>本人確認</dt>
                  <dd>{{ KYC_LABEL[w.kycStatus] }}</dd>
                </div>
              </dl>
              <button
                type="button"
                class="sbtn sbtn--plain rows__open"
                :aria-expanded="openWorkerId === w.id"
                @click="openWorker(w)"
              >
                {{ openWorkerId === w.id ? '閉じる' : '変更する' }}
              </button>
            </div>

            <div v-if="openWorkerId === w.id" class="panel">
              <div class="row2">
                <label class="field">
                  <span class="field__label">本人確認</span>
                  <select
                    class="field__input"
                    :value="w.kycStatus"
                    @change="onSelect($event, w.kycStatus, (v) => setKyc(w, v))"
                  >
                    <option v-for="[value, label] in kycOptions" :key="value" :value="value">
                      {{ label }}
                    </option>
                  </select>
                </label>
                <label class="field">
                  <span class="field__label">ランク</span>
                  <select
                    class="field__input"
                    :value="w.rank"
                    @change="onSelect($event, w.rank, (v) => setRank(w, v))"
                  >
                    <option v-for="rank in RANKS" :key="rank" :value="rank">{{ rank }}</option>
                  </select>
                </label>
              </div>

              <form class="form" @submit.prevent="submitStamina(w)">
                <p class="panel__title">スタミナを増減する</p>
                <div class="row2">
                  <label class="field">
                    <span class="field__label">理由</span>
                    <select v-model="stamina.reason" class="field__input" @change="onReasonChange">
                      <option v-for="[value, label] in reasonOptions" :key="value" :value="value">
                        {{ label }}
                      </option>
                    </select>
                  </label>
                  <label class="field">
                    <span class="field__label">増減</span>
                    <select v-model="stamina.direction" class="field__input">
                      <option value="take">没収する</option>
                      <option value="give">付与する</option>
                    </select>
                  </label>
                </div>
                <label class="field">
                  <span class="field__label">ポイント</span>
                  <span class="field__hint">
                    1 回に 1〜{{ STAMINA_MAX_CHANGE }} の整数。スタミナは 0〜{{ STAMINA_MAX }}
                    の範囲に収まります。
                  </span>
                  <input
                    v-model.number="stamina.points"
                    class="field__input"
                    type="number"
                    inputmode="numeric"
                    min="1"
                    :max="STAMINA_MAX_CHANGE"
                    required
                  />
                </label>
                <label class="field">
                  <span class="field__label">メモ（任意）</span>
                  <input v-model="stamina.note" class="field__input" :maxlength="MAX_NOTE_LENGTH" />
                </label>
                <div class="actions">
                  <button
                    type="submit"
                    class="sbtn"
                    :class="stamina.direction === 'take' ? 'sbtn--danger' : 'sbtn--main cut'"
                    :disabled="busy"
                  >
                    {{ stamina.points }} ポイントを{{
                      stamina.direction === 'take' ? '没収する' : '付与する'
                    }}
                  </button>
                </div>
              </form>
            </div>
          </li>
        </ul>
      </section>

      <section v-else-if="tab === 'companies'" aria-labelledby="tab-companies">
        <p v-if="data.companies.length === 0" class="empty">登録した企業はまだありません。</p>
        <div v-else class="tablewrap">
          <table class="lines">
            <thead>
              <tr>
                <th scope="col">企業</th>
                <th scope="col">メールアドレス</th>
                <th scope="col">登録した日</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in data.companies" :key="c.id">
                <td>{{ c.name }}</td>
                <td>{{ c.email }}</td>
                <td>{{ formatDay(c.createdAt) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-else-if="tab === 'assignments'" aria-labelledby="tab-assignments">
        <p class="hint">
          応募の新しい順に
          {{ data.assignments.length }}
          件。開くと、ワーカーと企業のやり取りを読めて、対応のメモを残せます（メモはワーカーにも企業にも見えません）。
        </p>
        <p v-if="data.assignments.length === 0" class="empty">応募はまだありません。</p>
        <ul class="rows">
          <li v-for="a in data.assignments" :key="a.id" class="rows__item plate">
            <div class="rows__head">
              <p class="rows__name">
                {{ a.missionTitle }}
                <span class="rows__sub">
                  {{ a.siteName }}・{{ formatDay(a.startsAt) }} {{ formatTime(a.startsAt) }} 開始
                </span>
              </p>
              <dl class="facts">
                <div>
                  <dt>ワーカー</dt>
                  <dd>{{ a.workerName }}</dd>
                </div>
                <div>
                  <dt>状態</dt>
                  <dd :class="{ facts__low: a.status === 'no_show' }">
                    {{ STATUS_LABEL[a.status] }}
                  </dd>
                </div>
                <div v-if="a.payYen !== null">
                  <dt>支払う額</dt>
                  <dd>{{ formatYen(a.payYen + (a.transportYen ?? 0)) }}</dd>
                </div>
              </dl>
              <button
                type="button"
                class="sbtn sbtn--plain rows__open"
                :aria-expanded="openAssignmentId === a.id"
                @click="openAssignment(a)"
              >
                {{ openAssignmentId === a.id ? '閉じる' : a.adminNote ? 'メモあり・開く' : '開く' }}
              </button>
            </div>

            <div v-if="openAssignmentId === a.id" class="panel">
              <p class="panel__title">やり取り</p>
              <p v-if="messages === null" role="status">読み込んでいます</p>
              <p v-else-if="messages.length === 0" class="empty">やり取りはありません。</p>
              <ol v-else class="talk">
                <li v-for="m in messages" :key="m.id" class="talk__item">
                  <p class="talk__who">
                    {{ m.sender === 'worker' ? `ワーカー（${a.workerName}）` : '企業' }}
                    <span class="rows__sub">
                      {{ formatDay(m.createdAt) }} {{ formatTime(m.createdAt) }}
                      <template v-if="m.kind === 'irregular'">・想定外の報告</template>
                    </span>
                  </p>
                  <p class="talk__body">{{ m.body }}</p>
                </li>
              </ol>

              <form class="form" @submit.prevent="saveNote(a)">
                <label class="field">
                  <span class="field__label">対応のメモ</span>
                  <textarea
                    v-model="note"
                    class="field__input"
                    rows="3"
                    :maxlength="MAX_NOTE_LENGTH"
                  ></textarea>
                </label>
                <div class="actions">
                  <button type="submit" class="sbtn sbtn--main cut" :disabled="busy">
                    メモを保存する
                  </button>
                </div>
              </form>
            </div>
          </li>
        </ul>
      </section>

      <section v-else aria-labelledby="tab-data">
        <p class="hint">
          退勤まで終えた作業ごとに、現場の広さ・汚れ具合・予定と実績の時間・支払った額を 1
          行にした表です。見積もりの材料として、表計算ソフトで開けます。まだ終えた作業が無いときは、見出しだけの表になります。
        </p>
        <div class="actions">
          <button
            type="button"
            class="sbtn sbtn--main cut"
            :disabled="downloading"
            @click="downloadCsv"
          >
            見積もり用のデータを CSV で保存する
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-5);
}

.tabs__item {
  min-height: 64px;
  padding: var(--space-2) var(--space-5);
  font-weight: 800;
}

.donemsg {
  margin-top: var(--space-4);
  padding: var(--space-3) var(--space-4);
  font-weight: 700;
  background: var(--bg-inset);
}

.sub {
  margin-top: var(--space-6);
  font-size: 1.2em;
}

.hint {
  margin-top: var(--space-4);
  color: var(--text-dim);
}

.totals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-5);
  padding: var(--space-4);
  border: 2px solid var(--line-strong);
}

.totals dt {
  font-size: 0.9em;
  color: var(--text-dim);
}

.totals dd {
  font-size: 1.2em;
  font-weight: 700;
}

.totals__sum dd {
  font-size: 1.6em;
  color: var(--accent);
}

.empty {
  margin-top: var(--space-4);
  padding: var(--space-4);
  background: var(--bg-inset);
}

.tablewrap {
  margin-top: var(--space-4);
  overflow-x: auto;
}

.lines {
  width: 100%;
  border-collapse: collapse;
}

.lines th,
.lines td {
  padding: var(--space-3) var(--space-2);
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
}

.lines th {
  border-bottom: 2px solid var(--line-strong);
  font-size: 0.9em;
  white-space: nowrap;
}

.lines .lines__num {
  font-weight: 700;
  text-align: right;
  white-space: nowrap;
}

.lines .lines__num--minus {
  color: var(--warn);
}

.rows {
  padding: 0;
  display: grid;
  gap: var(--space-3);
  margin-top: var(--space-4);
  list-style: none;
}

.rows__item {
  padding: var(--space-4);
}

.rows__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
}

.rows__name {
  flex: 1 1 220px;
  font-weight: 700;
}

.rows__sub {
  display: block;
  font-size: 0.9em;
  font-weight: 400;
  color: var(--text-dim);
}

.rows__head .rows__open {
  flex: 0 0 auto;
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-5);
}

.facts dt {
  font-size: 0.9em;
  color: var(--text-dim);
}

.facts dd {
  font-weight: 700;
}

.facts .facts__low {
  color: var(--warn);
}

.panel {
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--line);
}

.panel__title {
  font-weight: 700;
}

.talk {
  display: grid;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding: 0;
  list-style: none;
}

.talk__item {
  padding: var(--space-3);
  background: var(--bg-inset);
}

.talk__who {
  font-weight: 700;
}

.talk__body {
  margin-top: var(--space-2);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 720px) {
  .totals {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
