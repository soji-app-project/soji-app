<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { AssignmentWithMissionDto, WorkOutcomeDto } from '@/contract/api'
import { partialPayYen, totalPayYen } from '@/domain/assignment'
import { transportPayYen } from '@/domain/mission'
import { missingSpots, normalizeChecked } from '@/domain/report'
import { api, ApiError } from '../api/client'
import ChatThread from '../components/ChatThread.vue'
import ChoiceSheet from '../components/ChoiceSheet.vue'
import HudPanel from '../components/HudPanel.vue'
import NextLink from '../components/NextLink.vue'
import PageHeader from '../components/PageHeader.vue'
import PayReveal from '../components/PayReveal.vue'
import PrimaryButton from '../components/PrimaryButton.vue'
import ReportPanel from '../components/ReportPanel.vue'
import QrScanner from '../components/QrScanner.vue'
import StateBlock from '../components/StateBlock.vue'
import StatusSteps from '../components/StatusSteps.vue'
import WorkGauge from '../components/WorkGauge.vue'
import { useAsync } from '../composables/use-async'
import { useNow } from '../composables/use-now'
import {
  placeUrl,
  extractCheckinCode,
  formatCountdown,
  formatDay,
  formatTimeRange,
  formatYen,
  transportLabel,
} from '../lib/format'
import { messageFor } from '../lib/messages'

const list = useAsync(() => api.myAssignments())
const now = useNow()
const scanningId = ref<string | null>(null)
const leavingId = ref<string | null>(null)
const cancellingId = ref<string | null>(null)
// 企業とのやり取りを開いている応募
const chattingId = ref<string | null>(null)
const busyId = ref<string | null>(null)
const scanError = ref<string | null>(null)
// 到着を記録できた時刻（確認の表示を閉じるまで持つ）
const arrivedAt = ref<number | null>(null)
const sheetError = ref<string | null>(null)

const items = computed(() => list.data.value?.assignments ?? [])
const scanning = computed(() => items.value.find((i) => i.assignment.id === scanningId.value))
const leaving = computed(() => items.value.find((i) => i.assignment.id === leavingId.value))
const chatting = computed(() => items.value.find((i) => i.assignment.id === chattingId.value))
const cancelling = computed(() => items.value.find((i) => i.assignment.id === cancellingId.value))

// 途中で終えた場合に支払われる額の見込み（確定の額は退勤のときにサーバが決める）
const partialEstimate = computed(() => {
  const item = leaving.value
  if (!item || item.assignment.checkedInAt === null) return 0
  return partialPayYen(item.mission, item.assignment.checkedInAt, now.value)
})

function approvalCountdown(item: AssignmentWithMissionDto): string | null {
  const dueAt = item.assignment.autoApprovalDueAt
  if (item.assignment.status !== 'completed' || dueAt === null) return null
  return formatCountdown(dueAt - now.value)
}

function openScanner(id: string): void {
  scanError.value = null
  arrivedAt.value = null
  scanningId.value = id
}

function closeScanner(): void {
  scanningId.value = null
  arrivedAt.value = null
}

function openLeaving(id: string): void {
  sheetError.value = null
  transportClaim.value = ''
  dirtLevel.value = null
  leavingId.value = id
}

// やり取りを閉じたら、未読の数を読み直す
function closeChat(): void {
  chattingId.value = null
  void list.run()
}

function openCancelling(id: string): void {
  sheetError.value = null
  cancellingId.value = id
}

async function checkIn(code: string): Promise<void> {
  const id = scanningId.value
  if (!id) return
  busyId.value = id
  scanError.value = null
  try {
    const { assignment } = await api.checkIn(id, code)
    // 記録できたことを、時刻と短い振動で伝える（振動は対応している端末だけ）
    arrivedAt.value = assignment.checkedInAt ?? Date.now()
    navigator.vibrate?.(60)
    await list.run()
  } catch (e) {
    scanError.value = messageFor(e)
  } finally {
    busyId.value = null
  }
}

// 退勤・取り消しは、成功したら枠を閉じて読み直す。失敗したら枠の中に理由を出す
async function submit(target: typeof leavingId, action: (id: string) => Promise<unknown>) {
  const id = target.value
  if (!id || busyId.value) return
  busyId.value = id
  sheetError.value = null
  try {
    await action(id)
    target.value = null
  } catch (e) {
    sheetError.value = messageFor(e)
  }
  // 読み直しが終わるまでボタンを押せないままにする（二重に押されないように）
  await list.run()
  busyId.value = null
}

// チェックシートに入れたチェック（退勤まで端末に持つ。読み込み直しても消えないように保存する）
const CHECKED_KEY = 'soji.checked'
function loadChecked(): Record<string, number[]> {
  // 保存した値が壊れていても、画面は開けるようにする
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CHECKED_KEY) ?? '{}')
    if (typeof value !== 'object' || value === null) return {}
    return Object.fromEntries(
      Object.entries(value).filter(
        ([, v]) => Array.isArray(v) && v.every((n) => typeof n === 'number'),
      ),
    ) as Record<string, number[]>
  } catch {
    return {}
  }
}
const checkedById = ref<Record<string, number[]>>(loadChecked())
function setChecked(id: string, checked: number[] | null): void {
  const { [id]: _removed, ...rest } = checkedById.value
  checkedById.value = checked === null ? rest : { ...rest, [id]: checked }
  localStorage.setItem(CHECKED_KEY, JSON.stringify(checkedById.value))
}
// 現場の汚れ具合の申告（選ばなくてもよい）
const dirtLevel = ref<number | null>(null)
// 「すべてやり切った」を選べない理由（足りないものをすべて、数つきで並べる。選べるときは空）
const doneBlocked = computed(() => {
  const item = leaving.value
  if (!item) return []
  const { checklist, photoSpots } = item.mission
  const checksLeft =
    checklist.length -
    normalizeChecked(checklist.length, checkedById.value[item.assignment.id] ?? []).length
  const photosLeft =
    missingSpots(photoSpots.length, item.photos, 'before').length +
    missingSpots(photoSpots.length, item.photos, 'after').length
  return [
    ...(checksLeft > 0 ? [`完了チェックが、あと ${checksLeft} 項目`] : []),
    ...(photosLeft > 0 ? [`作業前・作業後の写真が、あと ${photosLeft} 枚`] : []),
  ]
})

// 実費の交通費として申告する額（交通費が「実費・上限あり」の案件だけで入力する）
const transportClaim = ref('')
const claimsTransport = computed(() => leaving.value?.mission.transportKind === 'capped')
const transportClaimYen = computed(() => {
  const yen = Math.floor(Number(transportClaim.value))
  return Number.isFinite(yen) && yen > 0 ? yen : 0
})
// 申告した額のうち、実際に支払われる額（上限まで）
const transportPaid = computed(() =>
  leaving.value ? transportPayYen(leaving.value.mission, transportClaimYen.value) : 0,
)

const DIRT_OPTIONS = [
  { value: 1, label: '軽い' },
  { value: 2, label: 'ふつう' },
  { value: 3, label: 'ひどい' },
]

const checkOut = (outcome: WorkOutcomeDto) =>
  submit(leavingId, async (id) => {
    await api.checkOut(id, outcome, {
      // 送る額は、上限までに丸めた額（桁を打ち間違えても退勤できるように）
      transportClaimYen: claimsTransport.value ? transportPaid.value : undefined,
      checked: checkedById.value[id] ?? [],
      dirtLevel: dirtLevel.value,
    })
    // 退勤できたら、端末に持っていたチェックは消す
    setChecked(id, null)
  })
const cancel = () => submit(cancellingId, (id) => api.cancel(id))

// 自動確定の時刻を過ぎた承認待ちがあるあいだは、15 秒おきに読み直して確定の表示に変える
let lastRefreshAt = 0
watch(now, (current) => {
  const due = items.value.some(
    ({ assignment: a }) =>
      a.status === 'completed' && a.autoApprovalDueAt !== null && a.autoApprovalDueAt <= current,
  )
  if (!due || current - lastRefreshAt < 15_000) return
  lastRefreshAt = current
  void list.run()
})

const route = useRoute()
const router = useRouter()
const linkNotice = ref<string | null>(null)

// 標準カメラで QR を読んで開いたとき（?c=コード）は、合う出撃登録を探して到着を記録する
async function checkInFromLink(rawCode: string): Promise<void> {
  const code = extractCheckinCode(rawCode)
  await router.replace({ query: {} })
  const waiting = items.value.filter((i) => i.assignment.status === 'applied')
  let lastError: unknown = null
  for (const item of waiting) {
    try {
      await api.checkIn(item.assignment.id, code)
      await list.run()
      return
    } catch (e) {
      // コード違いは別の案件の QR なので次を試す
      if (!(e instanceof ApiError && e.code === 'WRONG_CODE')) lastError = e
    }
  }
  linkNotice.value = lastError
    ? messageFor(lastError)
    : 'この QR に合う出撃登録が見つかりませんでした'
}

onMounted(async () => {
  await list.run()
  const code = route.query.c
  // 一覧を読めなかったときは到着を試さない（読み込みの失敗として表示される）
  if (typeof code === 'string' && code !== '' && !list.error.value) await checkInFromLink(code)
})
</script>

<template>
  <PageHeader title="ミッション" />

  <StateBlock
    :loading="list.loading.value && items.length === 0"
    :error="items.length === 0 ? list.error.value : null"
    :empty="items.length === 0 ? '出撃登録したミッションはまだありません' : null"
    @retry="list.run()"
  >
    <NextLink to="/">ミッションを探す</NextLink>
  </StateBlock>

  <p v-if="linkNotice" class="notice" role="alert">{{ linkNotice }}</p>
  <p v-if="items.length > 0 && list.error.value" class="notice" role="alert">
    最新の状態を読み込めませんでした。{{ list.error.value }}
  </p>

  <ul class="list">
    <li v-for="item in items" :key="item.assignment.id">
      <HudPanel
        :tone="
          item.assignment.status === 'working'
            ? 'accent'
            : item.assignment.status === 'cancelled' || item.assignment.status === 'no_show'
              ? 'dim'
              : 'default'
        "
      >
        <p class="sortie__when">
          {{ formatDay(item.mission.startsAt) }}
          <span class="num">{{ formatTimeRange(item.mission.startsAt, item.mission.endsAt) }}</span>
        </p>
        <h2 class="sortie__title">{{ item.mission.title }}</h2>
        <p class="sortie__company">{{ item.mission.companyName }}・{{ item.mission.siteName }}</p>

        <button
          v-if="item.assignment.status !== 'cancelled' && item.assignment.status !== 'no_show'"
          type="button"
          class="sortie__chat cut-line"
          :class="item.unreadCount > 0 ? '' : 'cut-line--quiet'"
          @click="chattingId = item.assignment.id"
        >
          企業に連絡する
          <span v-if="item.unreadCount > 0" class="sortie__unread">
            新しい連絡 {{ item.unreadCount }} 件
          </span>
        </button>

        <template v-if="item.assignment.status === 'cancelled'">
          <p class="sortie__ended">
            <span class="sortie__badge">取り消し済み</span>
            <span v-if="item.assignment.cancelKind === 'late'"
              >直前の取り消しとして記録されました</span
            >
          </p>
        </template>
        <template v-else-if="item.assignment.status === 'no_show'">
          <p class="sortie__ended">
            <span class="sortie__badge sortie__badge--warn">無断欠勤</span>
            到着の記録が無いまま終了しました
          </p>
        </template>
        <template v-else>
          <StatusSteps
            class="sortie__steps"
            :status="item.assignment.status"
            :times="{
              working: item.assignment.checkedInAt,
              completed: item.assignment.checkedOutAt,
              approved: item.assignment.approvedAt,
            }"
          />

          <template v-if="item.assignment.status === 'applied'">
            <PrimaryButton @click="openScanner(item.assignment.id)">
              到着して QR を読み取る
            </PrimaryButton>
            <div class="sortie__links">
              <a class="sortie__link" :href="placeUrl(item.mission)" target="_blank" rel="noopener">
                現場の場所を地図で見る
              </a>
              <button
                v-if="item.cancelKindNow"
                type="button"
                class="sortie__link sortie__link--quiet"
                @click="openCancelling(item.assignment.id)"
              >
                出撃を取り消す
              </button>
            </div>
          </template>
          <template v-else-if="item.assignment.status === 'working'">
            <WorkGauge
              v-if="item.assignment.checkedInAt !== null"
              :mission="item.mission"
              :checked-in-at="item.assignment.checkedInAt"
              :now="now"
            />
            <ReportPanel
              :assignment-id="item.assignment.id"
              :mission="item.mission"
              :photos="item.photos"
              :checked="checkedById[item.assignment.id] ?? []"
              @update:checked="(value) => setChecked(item.assignment.id, value)"
              @uploaded="list.run()"
            />
            <PrimaryButton @click="openLeaving(item.assignment.id)">
              作業を終えて退勤する
            </PrimaryButton>
          </template>
          <div v-else-if="item.assignment.status === 'completed'" class="sortie__result">
            <p>企業の確認を待っています</p>
            <p class="sortie__pay">
              {{ item.assignment.outcome === 'partial' ? '途中終了' : '完了' }}の申告:
              {{ formatYen(item.assignment.payYen ?? 0) }}
            </p>
            <p v-if="item.assignment.transportYen" class="sortie__countdown">
              ＋ 交通費 {{ formatYen(item.assignment.transportYen) }}（受け取る額
              {{ formatYen(totalPayYen(item.assignment)) }}）
            </p>
            <p v-if="item.assignment.outcome === 'partial'" class="sortie__countdown">
              開始から終了までのあいだに働いた時間のぶんの額です
            </p>
            <p class="sortie__countdown">
              あと
              <span class="sortie__time">{{ approvalCountdown(item) }}</span> で自動で確定します
            </p>
          </div>
          <div v-else class="sortie__result sortie__result--ok">
            <p>報酬が確定しました</p>
            <p class="sortie__reward">
              <PayReveal :id="item.assignment.id" :value="item.assignment.payYen ?? 0" />
            </p>
            <p v-if="item.assignment.transportYen" class="sortie__countdown">
              ＋ 交通費 {{ formatYen(item.assignment.transportYen) }}（受け取る額
              {{ formatYen(totalPayYen(item.assignment)) }}）
            </p>
            <p v-if="item.assignment.outcome === 'partial'" class="sortie__countdown">
              途中終了のため、働いた時間のぶんの額です
            </p>
          </div>
        </template>
      </HudPanel>
    </li>
  </ul>

  <QrScanner
    v-if="scanningId"
    :busy="busyId === scanningId"
    :error="scanError"
    :arrived-at="arrivedAt"
    :starts-at="scanning?.mission.startsAt ?? null"
    :demo="scanning?.mission.sharedDemo ?? false"
    @code="checkIn"
    @close="closeScanner"
  />

  <ChoiceSheet v-if="leaving" title="作業はどこまで終わりましたか" @close="leavingId = null">
    <p class="sheet__lead">{{ leaving.mission.title }}</p>
    <p v-if="sheetError" class="sheet__error" role="alert">{{ sheetError }}</p>
    <label v-if="claimsTransport" class="claim">
      <span class="claim__label">かかった交通費（往復・円）</span>
      <input
        v-model="transportClaim"
        class="claim__input num"
        type="number"
        inputmode="numeric"
        min="0"
        step="1"
        placeholder="0"
      />
      <span class="claim__note">
        {{ transportLabel(leaving.mission) }}。支払われる交通費:
        <strong class="num">{{ formatYen(transportPaid) }}</strong>
      </span>
    </label>
    <p v-else-if="leaving.mission.transportKind === 'flat'" class="sheet__note">
      交通費
      {{ formatYen(leaving.mission.transportYen) }} は、どちらを選んでも報酬とは別に支払われます。
    </p>
    <fieldset class="dirt">
      <legend class="claim__label">現場の汚れ具合（任意）</legend>
      <label
        v-for="level in DIRT_OPTIONS"
        :key="level.value"
        class="dirt__option cut-line"
        :class="dirtLevel === level.value ? 'cut-line--on' : 'cut-line--quiet'"
      >
        <input
          v-model="dirtLevel"
          class="dirt__input"
          type="radio"
          name="dirt"
          :value="level.value"
        />
        <span>{{ level.label }}{{ dirtLevel === level.value ? '（選択中）' : '' }}</span>
      </label>
    </fieldset>
    <!-- やり切ったと申告できないときは、押せないボタンを置かず、理由と次にできることを出す -->
    <template v-if="doneBlocked.length > 0">
      <div class="sheet__blocked">
        <p class="sheet__blocked-title">「すべてやり切った」を選ぶには、報告が足りません</p>
        <ul class="sheet__blocked-list">
          <li v-for="reason in doneBlocked" :key="reason">{{ reason }}</li>
        </ul>
      </div>
      <PrimaryButton @click="leavingId = null">報告を続ける</PrimaryButton>
      <p class="sheet__note">作業が残っていて報告をそろえられない場合は、下を選んでください。</p>
    </template>
    <template v-else>
      <PrimaryButton
        :busy="busyId !== null"
        :sub="`報酬 ${formatYen(leaving.mission.rewardYen)}`"
        @click="checkOut('done')"
      >
        すべてやり切った
      </PrimaryButton>
      <p class="sheet__note">予定より早く終わっても、報酬は全額です。企業が作業を確認します。</p>
    </template>
    <button
      type="button"
      class="sheet__second cut-line cut-line--quiet"
      :disabled="busyId !== null"
      @click="checkOut('partial')"
    >
      <span class="sheet__second-label">途中で終える</span>
      <span class="sheet__second-sub">いま退勤すると 約 {{ formatYen(partialEstimate) }}</span>
    </button>
    <p class="sheet__note">
      作業が残っている場合はこちら。働いた時間のぶんが支払われます。
      <span class="sheet__formula">報酬 ÷ 予定の時間 × 働いた時間</span>
    </p>
  </ChoiceSheet>

  <ChoiceSheet v-if="chatting" title="企業との連絡" @close="closeChat">
    <p class="sheet__lead">{{ chatting.mission.companyName }}・{{ chatting.mission.title }}</p>
    <ChatThread
      me="worker"
      partner="企業"
      :notice="
        chatting.mission.sharedDemo
          ? '見本の企業の案件です。連絡はお試しの方の全員に見えます。名前や連絡先を書かないでください。'
          : undefined
      "
      :load="() => api.thread(chatting!.assignment.id)"
      :send="(body) => api.postMessage(chatting!.assignment.id, body)"
      :photo-src="
        (photoId) =>
          `/api/assignments/${encodeURIComponent(chatting!.assignment.id)}/photos/${encodeURIComponent(photoId)}`
      "
    />
  </ChoiceSheet>

  <ChoiceSheet v-if="cancelling" title="出撃を取り消しますか" @close="cancellingId = null">
    <p class="sheet__lead">{{ cancelling.mission.title }}</p>
    <p v-if="cancelling.cancelKindNow === 'free'" class="sheet__note sheet__note--strong">
      開始の 24 時間前までなので、記録に残らず取り消せます。
    </p>
    <p v-else class="sheet__note sheet__note--warn">
      開始まで 24 時間を切っています。取り消すと「直前の取り消し」としてプロフィールに記録されます。
    </p>
    <p class="sheet__note sheet__note--bold">取り消したミッションには応募し直せません。</p>
    <p v-if="sheetError" class="sheet__error" role="alert">{{ sheetError }}</p>
    <PrimaryButton @click="cancellingId = null">取り消さずに戻る</PrimaryButton>
    <button
      type="button"
      class="sheet__danger cut-line cut-line--danger"
      :disabled="busyId !== null"
      @click="cancel"
    >
      取り消す
    </button>
  </ChoiceSheet>
</template>

<style scoped>
.sheet__formula {
  display: block;
  white-space: nowrap;
}

.sortie__chat {
  --cut: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: var(--tap-min);
  margin: var(--space-3) 0;
  padding: var(--space-1) var(--space-4);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  color: var(--accent);
}

/* 新しい連絡は、いま見てほしい一点なので赤で知らせる */
.sortie__unread {
  color: var(--warn);
}

.dirt {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0 0 var(--space-3);
  padding: 0;
  border: 0;
}

.dirt legend {
  margin-bottom: var(--space-1);
}

.dirt__option {
  --cut: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: var(--tap-min);
  font-size: 15px;
  font-weight: 700;
  color: var(--accent);
}

.dirt__option:focus-within {
  outline: 2px solid var(--focus);
  outline-offset: -7px;
}

/* 選ぶ操作は枠全体で受ける（丸い印は出さない） */
.dirt__input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.sheet__blocked-list {
  margin-top: var(--space-1);
  padding-left: 1.2em;
  list-style: square;
}

.sheet__blocked {
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  border: 2px solid var(--line-strong);
  font-size: 14px;
  line-height: 1.6;
}

.sheet__blocked-title {
  font-weight: 700;
}

.claim {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}

.claim__label {
  font-size: 14px;
  font-weight: 700;
}

.claim__input {
  min-height: var(--tap-min);
  padding: 0 var(--space-3);
  border: 1px solid var(--line-strong);
  background: var(--bg);
  font: inherit;
  font-size: 18px;
  color: var(--text);
}

.claim__note {
  font-size: 13px;
  color: var(--text-dim);
}

.notice {
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  font-size: 14px;
  color: var(--warn);
  background: var(--bg-raised);
  border: 1px solid var(--warn);
  border-radius: var(--radius);
}

.list {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.sortie__when {
  font-size: 13px;
  color: var(--text-dim);
}

.sortie__when .num {
  margin-left: var(--space-2);
  color: var(--text);
}

.sortie__title {
  margin-top: var(--space-1);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.4;
}

.sortie__company {
  font-size: 13px;
  color: var(--text-dim);
}

.sortie__steps {
  margin: var(--space-4) 0;
}

.sortie__ended {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-3);
  font-size: 14px;
  color: var(--text);
}

.sortie__badge {
  padding: 2px 10px;
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  border: 1.5px solid var(--text-dim);
  border-radius: var(--radius);
}

.sortie__badge--warn {
  color: var(--warn);
  border-color: var(--warn);
}

.sortie__links {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-2);
}

.sortie__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap-min);
  padding: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--accent);
  background: transparent;
  border: 0;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.sortie__link--quiet {
  font-weight: 400;
  color: var(--text-dim);
}

.sortie__result {
  padding: var(--space-3);
  font-size: 14px;
  text-align: center;
  background: var(--bg-inset);
  border-radius: var(--radius);
}

.sortie__pay {
  margin-top: 2px;
  font-weight: 700;
  color: var(--reward);
}

.sortie__countdown {
  margin-top: 2px;
  color: var(--text-dim);
}

.sortie__time {
  font-size: 17px;
  font-weight: 700;
  color: var(--accent);
}

.sortie__result--ok {
  color: var(--ok);
  border-color: var(--ok);
}

.sortie__reward {
  font-size: 26px;
  font-weight: 700;
  color: var(--reward);
}

.sheet__lead {
  font-size: 15px;
  font-weight: 700;
}

.sheet__note {
  font-size: 14px;
  color: var(--text);
}

.sheet__note--strong {
  margin-top: 0;
  font-size: 14px;
  color: var(--ok);
}

.sheet__note--bold {
  font-weight: 700;
}

.sheet__note--warn {
  margin-top: 0;
  font-size: 14px;
  color: var(--warn);
}

.sheet__error {
  font-size: 14px;
  color: var(--warn);
}

.sheet__second,
.sheet__danger {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 56px;
  padding: var(--space-2) var(--space-4);
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
}

.sheet__second-label {
  font-size: 16px;
  font-weight: 700;
}

.sheet__second-sub {
  font-size: 13px;
  color: var(--reward);
}

.sheet__danger {
  font-size: 16px;
  font-weight: 800;
  color: var(--warn);
  border-color: var(--warn);
}

.sheet__second:disabled,
.sheet__danger:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
