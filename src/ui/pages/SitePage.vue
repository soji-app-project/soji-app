<script setup lang="ts">
import QRCode from 'qrcode'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { CrewMemberDto, RatingDto, SiteMissionDto } from '@/contract/api'
import ChatThread from '../components/ChatThread.vue'
import ReviewReport from '../components/ReviewReport.vue'
import { partialPayYen, totalPayYen } from '@/domain/assignment'
import { judgeMissionChange, judgeMissionClose } from '@/domain/mission'
import { api, ApiError } from '../api/client'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/use-async'
import { useNow } from '../composables/use-now'
import { formatDay, formatTime, formatTimeRange, formatYen } from '../lib/format'
import { messageFor } from '../lib/messages'

// 2 通りの開き方がある
// - /company: ログインした企業が、自社の案件を見る
// - /site?key=...: 運営が合言葉つきの URL で、どの企業のものでもない案件を見る
const route = useRoute()
const router = useRouter()
const isCompany = route.name === 'company'
const siteKey = typeof route.query.key === 'string' ? route.query.key : ''

// ログインが切れていたら、ログインの画面へ送る
async function guarded<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task()
  } catch (e) {
    if (isCompany && e instanceof ApiError && e.code === 'UNAUTHORIZED')
      await router.replace({ name: 'company-login' })
    throw e
  }
}

const list = useAsync(() =>
  guarded(() => (isCompany ? api.companyMissions() : api.siteMissions(siteKey))),
)
const companyName = ref('')

async function logout(): Promise<void> {
  await api.companyLogout().catch(() => undefined)
  await router.replace({ name: 'company-login' })
}
const now = useNow()

const tab = ref<'status' | 'qr'>('status')
const missions = computed(() => list.data.value?.missions ?? [])

interface Row {
  mission: SiteMissionDto
  member: CrewMemberDto
}
const rows = computed<Row[]>(() =>
  missions.value.flatMap((mission) => mission.crew.map((member) => ({ mission, member }))),
)
const waiting = computed(() => rows.value.filter((r) => r.member.assignment.status === 'completed'))
const workingCount = computed(
  () => rows.value.filter((r) => r.member.assignment.status === 'working').length,
)
const comingCount = computed(
  () => rows.value.filter((r) => r.member.assignment.status === 'applied').length,
)

const STATUS_LABEL: Record<CrewMemberDto['assignment']['status'], string> = {
  applied: 'これから来ます',
  working: '作業中です',
  completed: '確認をお願いします',
  approved: '支払いが確定しました',
  cancelled: '取り消されました',
  no_show: '来ませんでした',
}

// 退勤した人の確認: 押したボタンの結果を送り、一覧を読み直す
const busyId = ref<string | null>(null)
const askingPartialId = ref<string | null>(null)
const reviewError = ref<{ id: string; message: string } | null>(null)

// お気に入りのワーカーの登録と、オファー
const offerNotice = ref<{ id: string; message: string } | null>(null)
// 失敗の理由は、操作した行・案件のそばに出す
const favoriteError = ref<{ id: string; message: string } | null>(null)
async function toggleFavoriteWorker(member: CrewMemberDto): Promise<void> {
  if (busyId.value) return
  busyId.value = member.assignment.id
  favoriteError.value = null
  try {
    await guarded(() => api.setFavoriteWorker(member.assignment.id, !member.favoriteWorker))
  } catch (e) {
    favoriteError.value = { id: member.assignment.id, message: messageFor(e) }
  }
  await list.run()
  busyId.value = null
}
async function sendOffers(missionId: string): Promise<void> {
  if (busyId.value) return
  busyId.value = missionId
  try {
    const { sent } = await guarded(() => api.sendOffers(missionId))
    offerNotice.value = {
      id: missionId,
      message:
        sent > 0
          ? `${sent} 名にオファーを出しました。`
          : 'お気に入りの方の全員に、すでにオファーを出しています。',
    }
  } catch (e) {
    offerNotice.value = { id: missionId, message: messageFor(e) }
  }
  await list.run()
  busyId.value = null
}

// ワーカーとのやり取りを開いている応募（運営は合言葉をヘッダで送る）
const chatOpenId = ref<string | null>(null)
const chatKey = isCompany ? undefined : siteKey
function toggleChat(id: string): void {
  chatOpenId.value = chatOpenId.value === id ? null : id
}

// 承認のときに付ける評価（3 つともそろったときだけ送る）
type RatingInput = { speed: number | null; care: number | null; skill: number | null }
const ratings = reactive<Record<string, RatingInput>>({})
const ratingOf = (id: string): RatingInput =>
  ratings[id] ?? { speed: null, care: null, skill: null }
function completeRating(id: string): RatingDto | null {
  const { speed, care, skill } = ratingOf(id)
  return speed !== null && care !== null && skill !== null ? { speed, care, skill } : null
}

async function review(id: string, decision: 'approve' | 'partial'): Promise<void> {
  if (busyId.value) return
  busyId.value = id
  reviewError.value = null
  try {
    await guarded(() =>
      isCompany
        ? api.companyReview(id, decision, completeRating(id))
        : api.review(siteKey, id, decision, completeRating(id)),
    )
    askingPartialId.value = null
  } catch (e) {
    reviewError.value = { id, message: messageFor(e) }
  }
  await list.run()
  busyId.value = null
}

// 確認しようとした相手が一覧から消えたとき（先に自動で承認されたとき）のお知らせ
const orphanError = computed(() => {
  const error = reviewError.value
  if (!error || waiting.value.some((r) => r.member.assignment.id === error.id)) return null
  return 'すでに自動で承認されていたため、変更できませんでした。'
})

function workedMinutes(member: CrewMemberDto): number {
  const { checkedInAt, checkedOutAt } = member.assignment
  return checkedInAt !== null && checkedOutAt !== null
    ? Math.round((checkedOutAt - checkedInAt) / 60_000)
    : 0
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h} 時間 ${m} 分` : `${m} 分`
}

// 「作業が終わっていない」を選んだときに変わる額の見込み
function partialAmount(row: Row): number {
  const { checkedInAt, checkedOutAt } = row.member.assignment
  return checkedInAt !== null && checkedOutAt !== null
    ? partialPayYen(row.mission, checkedInAt, checkedOutAt)
    : 0
}

// 自動で承認されるまでの残り（秒まで出すと落ち着いて読めないので、分に切り上げる）
function autoApproveIn(member: CrewMemberDto): number {
  const dueAt = member.assignment.autoApprovalDueAt
  return dueAt === null ? 0 : Math.max(1, Math.ceil((dueAt - now.value) / 60_000))
}

// QR には到着確認コードつきの URL を入れる（アプリ内の読み取りでも標準カメラでも読める）
const qrById = ref<Record<string, string>>({})
watch(missions, async (items) => {
  const entries = await Promise.all(
    items
      .filter((m) => !qrById.value[m.id])
      .map(async (m) => {
        const url = `${location.origin}/sorties?c=${encodeURIComponent(m.checkinCode)}`
        const image = await QRCode.toDataURL(url, {
          margin: 2,
          width: 480,
          errorCorrectionLevel: 'M',
        })
        return [m.id, image] as const
      }),
  )
  if (entries.length > 0) qrById.value = { ...qrById.value, ...Object.fromEntries(entries) }
})

// 募集の締め切り: 取り消せない操作なので、確認の段を挟む
const askingCloseId = ref<string | null>(null)
const closeError = ref<{ id: string; message: string } | null>(null)

async function closeMission(id: string): Promise<void> {
  if (busyId.value) return
  busyId.value = id
  closeError.value = null
  try {
    await guarded(() => api.closeMission(id))
    askingCloseId.value = null
  } catch (e) {
    closeError.value = { id, message: messageFor(e) }
  }
  await list.run()
  busyId.value = null
}

const canEdit = (m: SiteMissionDto): boolean =>
  judgeMissionChange(m, m.appliedCount, now.value) === null
const lockedByApplicants = (m: SiteMissionDto): boolean =>
  judgeMissionChange(m, m.appliedCount, now.value) === 'HAS_APPLICANTS'
const canClose = (m: SiteMissionDto): boolean => judgeMissionClose(m, now.value) === null

const print = (): void => window.print()

// 開いているあいだは 20 秒ごとに最新の状態にする
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  void list.run()
  if (isCompany)
    void guarded(() => api.companyMe())
      .then((me) => (companyName.value = me.company.name))
      .catch(() => undefined)
  timer = setInterval(() => {
    if (!busyId.value && !askingPartialId.value && !askingCloseId.value) void list.run()
  }, 20_000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <div class="page">
    <header class="top">
      <p class="top__brand">
        {{ isCompany ? 'SOJI 企業管理画面' : 'SOJI 企業ページ（お試し版）' }}
      </p>
      <h1 class="top__title">清掃の受付と確認</h1>
      <div v-if="isCompany" class="top__bar">
        <p class="top__company">{{ companyName }} 様</p>
        <RouterLink class="btn btn--main cut top__action" :to="{ name: 'company-mission-new' }">
          案件を登録する
        </RouterLink>
        <RouterLink
          class="btn btn--plain cut-line cut-line--quiet top__action"
          :to="{ name: 'company-venue-new' }"
        >
          店舗を登録する
        </RouterLink>
        <RouterLink
          class="btn btn--plain cut-line cut-line--quiet top__action"
          :to="{ name: 'company-statement' }"
        >
          請求明細を見る
        </RouterLink>
        <button
          type="button"
          class="btn btn--plain cut-line cut-line--quiet top__action top__action--away"
          @click="logout"
        >
          ログアウトする
        </button>
      </div>
    </header>

    <nav class="tabs" aria-label="表示の切り替え">
      <button
        type="button"
        class="tabs__item cut-line"
        :class="{ 'cut-line--on': tab === 'status' }"
        :aria-current="tab === 'status' ? 'page' : undefined"
        @click="tab = 'status'"
      >
        {{ tab === 'status' ? '作業の状況（表示中）' : '作業の状況を見る' }}
      </button>
      <button
        type="button"
        class="tabs__item cut-line"
        :class="{ 'cut-line--on': tab === 'qr' }"
        :aria-current="tab === 'qr' ? 'page' : undefined"
        @click="tab = 'qr'"
      >
        {{ tab === 'qr' ? '入口に貼る QR コード（表示中）' : '入口に貼る QR コードを見る' }}
      </button>
    </nav>

    <StateBlock
      :loading="list.loading.value && !list.data.value"
      :error="list.data.value ? null : list.error.value"
      :empty="
        list.data.value && missions.length === 0
          ? isCompany
            ? '掲載中の案件はありません。「案件を登録する」から掲載できます。'
            : '掲載中の案件はありません'
          : null
      "
      @retry="list.run()"
    />
    <p v-if="list.data.value && list.error.value" class="alert" role="alert">
      最新の状態を読み込めませんでした。{{ list.error.value }}
    </p>
    <p v-if="orphanError" class="alert" role="alert">{{ orphanError }}</p>

    <template v-if="tab === 'status' && missions.length > 0">
      <ul class="summary" aria-label="いまの状況">
        <li class="summary__item" :class="{ 'summary__item--attention': waiting.length > 0 }">
          <span class="summary__label">確認が必要</span>
          <span class="summary__value">{{ waiting.length }}<small>件</small></span>
        </li>
        <li class="summary__item">
          <span class="summary__label">作業中</span>
          <span class="summary__value">{{ workingCount }}<small>名</small></span>
        </li>
        <li class="summary__item">
          <span class="summary__label">これから来る</span>
          <span class="summary__value">{{ comingCount }}<small>名</small></span>
        </li>
      </ul>

      <section v-if="waiting.length > 0" class="section" aria-labelledby="review-title">
        <h2 id="review-title" class="section__title">作業の確認をお願いします</h2>
        <p class="section__lead">
          内容を確かめて「承認する」を押してください。何もしない場合は、退勤の 15
          分後に自動で承認されます。
        </p>
        <ul class="cards">
          <li
            v-for="row in waiting"
            :key="row.member.assignment.id"
            class="review plate plate--accent"
          >
            <p class="review__who">
              {{ row.member.workerName }}
              <span class="review__rank">ランク {{ row.member.workerRank }}</span>
            </p>
            <p class="review__what">{{ row.mission.title }}（{{ row.mission.siteName }}）</p>
            <dl class="review__facts">
              <div>
                <dt>到着</dt>
                <dd>{{ formatTime(row.member.assignment.checkedInAt ?? 0) }}</dd>
              </div>
              <div>
                <dt>退勤</dt>
                <dd>{{ formatTime(row.member.assignment.checkedOutAt ?? 0) }}</dd>
              </div>
              <div>
                <dt>働いた時間</dt>
                <dd>{{ formatDuration(workedMinutes(row.member)) }}</dd>
              </div>
              <div>
                <dt>本人の申告</dt>
                <dd>
                  {{
                    row.member.assignment.outcome === 'partial' ? '途中で終えた' : 'すべて終わった'
                  }}
                </dd>
              </div>
              <template v-if="row.member.assignment.transportYen">
                <div>
                  <dt>報酬</dt>
                  <dd>{{ formatYen(row.member.assignment.payYen ?? 0) }}</dd>
                </div>
                <div>
                  <dt>交通費</dt>
                  <dd>{{ formatYen(row.member.assignment.transportYen) }}</dd>
                </div>
              </template>
              <div class="review__pay">
                <dt>支払う額</dt>
                <dd>
                  {{ formatYen(totalPayYen(row.member.assignment)) }}
                </dd>
              </div>
            </dl>
            <ReviewReport
              :mission="row.mission"
              :member="row.member"
              :photo-base="isCompany ? '/api/company/photos' : '/api/site/photos'"
              :site-key="isCompany ? undefined : siteKey"
              :rating="ratingOf(row.member.assignment.id)"
              @update:rating="(value) => (ratings[row.member.assignment.id] = value)"
            />
            <p class="review__auto">
              あと 約
              {{ autoApproveIn(row.member) }}
              分で自動で承認されます。承認すると額が確定し、あとから変更できません。
            </p>

            <p
              v-if="reviewError && reviewError.id === row.member.assignment.id"
              class="alert"
              role="alert"
            >
              {{ reviewError.message }}
            </p>

            <div v-if="askingPartialId === row.member.assignment.id" class="confirm">
              <p class="confirm__text">
                支払う額が
                <strong>{{
                  formatYen(partialAmount(row) + (row.member.assignment.transportYen ?? 0))
                }}</strong>
                （働いた時間のぶんの報酬{{
                  row.member.assignment.transportYen ? ' ＋ 交通費' : ''
                }}）に変わります。よろしいですか。
              </p>
              <div class="review__actions">
                <button
                  type="button"
                  class="btn btn--danger cut-line cut-line--danger"
                  :disabled="busyId !== null"
                  @click="review(row.member.assignment.id, 'partial')"
                >
                  はい、額を変えて確定する
                </button>
                <button type="button" class="btn btn--main cut" @click="askingPartialId = null">
                  額を変えずに戻る
                </button>
              </div>
            </div>
            <div v-else class="review__actions">
              <button
                type="button"
                class="btn btn--main cut"
                :disabled="busyId !== null"
                @click="review(row.member.assignment.id, 'approve')"
              >
                承認する
              </button>
              <button
                v-if="row.member.assignment.outcome === 'done'"
                type="button"
                class="btn btn--plain cut-line cut-line--quiet"
                :disabled="busyId !== null"
                @click="askingPartialId = row.member.assignment.id"
              >
                作業が終わっていない
              </button>
            </div>
          </li>
        </ul>
      </section>

      <section class="section" aria-labelledby="missions-title">
        <h2 id="missions-title" class="section__title">案件ごとの状況</h2>
        <p class="section__lead">ランクは清掃の熟練度です（高い順に S・A・B・C）。</p>
        <ul class="cards">
          <li v-for="m in missions" :key="m.id" class="mission plate">
            <p class="mission__when">
              {{ formatDay(m.startsAt) }} {{ formatTimeRange(m.startsAt, m.endsAt) }}
            </p>
            <h3 class="mission__title">{{ m.title }}</h3>
            <p class="mission__site">
              {{ m.companyName }}・{{ m.siteName }} ／ 応募 {{ m.appliedCount }} 名（募集
              {{ m.capacity }} 名）
            </p>
            <p class="mission__site">
              この案件をお気に入りに入れたワーカー {{ m.favoriteCount }} 名
            </p>
            <p v-if="m.crew.length === 0" class="mission__none">まだ応募はありません</p>
            <ul v-else class="crew">
              <li v-for="member in m.crew" :key="member.assignment.id" class="crew__row">
                <span class="crew__name">
                  {{ member.workerName }}（ランク {{ member.workerRank }}）
                </span>
                <span class="status" :class="`status--${member.assignment.status}`">
                  {{ STATUS_LABEL[member.assignment.status] }}
                  <template v-if="member.assignment.status === 'approved'">
                    {{ formatYen(totalPayYen(member.assignment)) }}
                    <template v-if="member.assignment.transportYen">
                      （交通費 {{ formatYen(member.assignment.transportYen) }} を含む）
                    </template>
                  </template>
                </span>
                <button
                  v-if="isCompany"
                  type="button"
                  class="crew__chat"
                  :aria-pressed="member.favoriteWorker"
                  :disabled="busyId !== null"
                  @click="toggleFavoriteWorker(member)"
                >
                  {{ member.favoriteWorker ? 'お気に入りから外す' : 'お気に入りに登録する' }}
                </button>
                <span
                  v-if="favoriteError && favoriteError.id === member.assignment.id"
                  class="crew__unread"
                  role="alert"
                >
                  {{ favoriteError.message }}
                </span>
                <span v-if="isCompany && member.favoriteWorker" class="crew__fav">
                  お気に入りのワーカーです
                </span>
                <button
                  type="button"
                  class="crew__chat"
                  :aria-expanded="chatOpenId === member.assignment.id"
                  @click="toggleChat(member.assignment.id)"
                >
                  {{ chatOpenId === member.assignment.id ? '連絡を閉じる' : '連絡する' }}
                </button>
                <span v-if="member.unreadCount > 0" class="crew__unread">
                  新しい連絡 {{ member.unreadCount }} 件
                </span>
                <div v-if="chatOpenId === member.assignment.id" class="crew__thread">
                  <ChatThread
                    me="company"
                    :partner="member.workerName"
                    :load="() => api.partnerThread(member.assignment.id, chatKey)"
                    :send="(body) => api.partnerPostMessage(member.assignment.id, body, chatKey)"
                    :photo-src="
                      (photoId) =>
                        `${isCompany ? '/api/company/photos' : '/api/site/photos'}/${encodeURIComponent(photoId)}`
                    "
                    :site-key="chatKey"
                    @read="list.run()"
                  />
                </div>
              </li>
            </ul>

            <template v-if="isCompany">
              <p v-if="m.closedAt !== null" class="mission__closed">
                募集を締め切りました（{{ formatDay(m.closedAt) }} {{ formatTime(m.closedAt) }}）
              </p>
              <p v-if="closeError && closeError.id === m.id" class="alert" role="alert">
                {{ closeError.message }}
              </p>
              <div v-if="askingCloseId === m.id" class="confirm">
                <p class="confirm__text">
                  {{
                    `この案件の募集を締め切ります。締め切ると、新しい応募を受け付けなくなり、元に戻せません。${
                      m.appliedCount > 0
                        ? `すでに応募した ${m.appliedCount} 名の予定は、そのまま残ります。`
                        : ''
                    }よろしいですか。`
                  }}
                </p>
                <div class="review__actions">
                  <button
                    type="button"
                    class="btn btn--danger cut-line cut-line--danger"
                    :disabled="busyId !== null"
                    @click="closeMission(m.id)"
                  >
                    はい、募集を締め切る
                  </button>
                  <button type="button" class="btn btn--main cut" @click="askingCloseId = null">
                    締め切らずに戻る
                  </button>
                </div>
              </div>
              <div v-if="canClose(m)" class="offer">
                <p class="offer__text">
                  オファーを出した方:
                  {{ m.offerCount }}
                  名。お気に入りに登録したワーカーの全員に、この案件を知らせます。枠の取り置きはしません。
                </p>
                <button
                  type="button"
                  class="btn btn--plain cut-line cut-line--quiet"
                  :disabled="busyId !== null"
                  @click="sendOffers(m.id)"
                >
                  お気に入りの方にオファーを出す
                </button>
                <p
                  v-if="offerNotice && offerNotice.id === m.id"
                  class="offer__result"
                  role="status"
                >
                  {{ offerNotice.message }}
                </p>
              </div>
              <div
                v-if="askingCloseId !== m.id && (canEdit(m) || canClose(m))"
                class="review__actions"
              >
                <RouterLink
                  v-if="canEdit(m)"
                  class="btn btn--plain cut-line cut-line--quiet"
                  :to="{ name: 'company-mission-edit', params: { id: m.id } }"
                >
                  内容を変更する
                </RouterLink>
                <button
                  v-if="canClose(m)"
                  type="button"
                  class="btn btn--plain cut-line cut-line--quiet"
                  :disabled="busyId !== null"
                  @click="askingCloseId = m.id"
                >
                  募集を締め切る
                </button>
              </div>
              <p v-if="lockedByApplicants(m)" class="mission__rule">
                応募した方がいるため、内容は変更できません。
              </p>
            </template>
          </li>
        </ul>
      </section>
    </template>

    <template v-if="tab === 'qr' && missions.length > 0">
      <section class="section" aria-labelledby="qr-title">
        <div class="section__head">
          <h2 id="qr-title" class="section__title">入口に貼る QR コード</h2>
          <button type="button" class="btn btn--main section__print cut" @click="print">
            このページを印刷する
          </button>
        </div>
        <p class="section__lead">
          ワーカーが現場に着いたら、この QR
          コードを読み取って作業を始めます。印刷して入口に貼ってください。
        </p>
        <ul class="cards">
          <li v-for="m in missions" :key="m.id" class="qr plate">
            <img
              v-if="qrById[m.id]"
              class="qr__image"
              :src="qrById[m.id]"
              :alt="`${m.title} の到着確認 QR コード`"
              width="260"
              height="260"
            />
            <div class="qr__text">
              <p class="mission__when">
                {{ formatDay(m.startsAt) }} {{ formatTimeRange(m.startsAt, m.endsAt) }}
              </p>
              <h3 class="mission__title">{{ m.title }}</h3>
              <p class="mission__site">{{ m.companyName }}・{{ m.siteName }}</p>
              <p class="qr__code-label">読み取れないときにワーカーへ伝えるコード</p>
              <p class="qr__code">{{ m.checkinCode }}</p>
            </div>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.crew__fav {
  font-size: 0.9em;
  font-weight: 700;
  color: var(--accent);
}

.offer {
  margin-top: var(--space-3);
}

.offer .btn {
  width: 100%;
}

.offer__text {
  margin-bottom: var(--space-2);
  font-size: 0.9em;
  color: var(--text-dim);
}

.offer__result {
  margin-top: var(--space-2);
  font-weight: 700;
}

.crew__chat {
  min-height: 48px;
  padding: 0 var(--space-3);
  border: 0;
  background: transparent;
  font: inherit;
  font-weight: 700;
  color: var(--accent);
  text-decoration: underline;
}

.crew__unread {
  flex-basis: 100%;
  font-weight: 700;
  color: var(--warn);
  text-align: right;
}

.crew__thread {
  flex-basis: 100%;
  margin: var(--space-2) 0 var(--space-3);
  padding: var(--space-3);
  border: 2px solid var(--line-strong);
}

.page {
  max-width: 880px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
  line-height: 1.7;
}

.top__brand {
  font-size: 1em;
  font-weight: 700;
  color: var(--accent);
}

.top__title {
  font-size: 1.7em;
  line-height: 1.3;
}

.top__bar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
  margin-top: var(--space-3);
}

.top__company {
  flex: 1 1 100%;
  font-weight: 700;
}

.top__bar .top__action {
  flex: 0 1 auto;
}

/* ログアウトは、登録のボタンと押し間違えないよう右端に離す */
.top__bar .top__action--away {
  margin-left: auto;
}

.mission__closed {
  margin-top: var(--space-3);
  font-weight: 700;
}

.mission__rule {
  margin-top: var(--space-2);
  font-size: 0.9em;
  color: var(--text-dim);
}

.tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
  margin-top: var(--space-4);
}

.tabs__item {
  min-height: 64px;
  padding: var(--space-2) var(--space-3);
  font-size: 1.05em;
  font-weight: 700;
  color: var(--accent);
  background: var(--bg);
  border: 3px solid var(--accent);
}

/* 表示中のタブは灰色の面にする（紺の塗りは次に押すボタンだけに使う） */
.tabs__item[aria-current='page'] {
  color: var(--accent);
  background: var(--bg-inset);
  border-color: var(--line-strong);
}

.alert {
  margin-top: var(--space-3);
  padding: var(--space-3);
  font-weight: 700;
  color: var(--warn);
  border: 2px solid var(--warn);
}

.summary {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-3);
  margin-top: var(--space-4);
}

/* 件数の表示は押せるものに見えないよう、枠で囲まず下線だけにする */
.summary__item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: var(--space-2) var(--space-2);
  border-bottom: 3px solid var(--line);
}

.summary__item--attention {
  border-color: var(--attention-line);
}

.summary__item--attention .summary__value {
  color: var(--attention-line);
}

.summary__label {
  font-size: 1em;
  font-weight: 700;
}

.summary__value {
  font-size: 1.8em;
  font-weight: 800;
  line-height: 1.2;
}

.summary__value small {
  margin-left: 4px;
  font-size: 0.5em;
  font-weight: 700;
}

.section {
  margin-top: var(--space-5);
}

.section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.section__title {
  font-size: 1.35em;
  line-height: 1.4;
}

.section__lead {
  margin-top: var(--space-2);
  color: var(--text-dim);
}

.cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: var(--space-4);
}

.review {
  padding: var(--space-5);
  /* いま操作する対象の枠は紺にする（赤は件数の 1 か所だけ）。枠は .plate--accent */
}

.review__who {
  font-size: 1.3em;
  font-weight: 800;
}

.review__rank {
  margin-left: var(--space-2);
  font-size: 0.75em;
  font-weight: 700;
}

.review__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding: var(--space-3) var(--space-4);
  background: var(--bg);
  border: 1px solid var(--line);
}

.review__facts dt {
  font-size: 1em;
  color: var(--text);
}

.review__facts dd {
  font-size: 1.15em;
  font-weight: 700;
}

.review__pay dd {
  font-size: 1.5em;
  color: var(--accent);
}

.review__auto {
  margin-top: var(--space-3);
  font-weight: 700;
}

.review__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.confirm {
  margin-top: var(--space-3);
  padding: var(--space-4);
  background: var(--bg);
  border: 2px solid var(--line-strong);
}

.confirm__text {
  font-weight: 700;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 64px;
  text-decoration: none;
  padding: var(--space-2) var(--space-5);
  font-size: 1.1em;
  font-weight: 800;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn--main {
  flex: 1 1 220px;
  color: var(--accent-ink);
  background: var(--accent);
  border: 3px solid var(--accent);
}

.btn--plain {
  flex: 1 1 220px;
  color: var(--accent);
  background: var(--bg);
  border: 3px solid var(--line-strong);
}

.btn--danger {
  flex: 1 1 220px;
  color: var(--warn);
  background: var(--bg);
  border: 3px solid var(--warn);
}

.section__print {
  flex: 0 0 auto;
}

.mission,
.qr {
  padding: var(--space-5);
  break-inside: avoid;
}

.mission__when {
  font-weight: 700;
}

.mission__title {
  font-size: 1.25em;
  line-height: 1.4;
}

.mission__site,
.mission__none {
  color: var(--text-dim);
}

.mission__none {
  margin-top: var(--space-3);
}

.crew {
  margin-top: var(--space-3);
  border-top: 1px solid var(--line);
}

.crew__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--line);
}

.crew__name {
  font-weight: 700;
}

/* 状態の表示（押せるものに見えないよう、枠を付けず六角形の印と文字だけにする） */
.status {
  font-weight: 700;
}

.status::before {
  display: inline-block;
  width: 0.62em;
  height: 0.72em;
  margin-right: 8px;
  content: '';
  background: currentColor;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
}

/* 作業中（いま動いている）の印は水色 */
.status--working::before {
  background: var(--signal);
}

.status--applied {
  color: var(--text-dim);
}

.status--working {
  color: var(--accent);
}

.status--completed {
  font-weight: 700;
  color: var(--text);
}

.status--approved {
  color: var(--ok);
}

.status--no_show,
.status--cancelled {
  color: var(--warn);
}

.qr {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-5);
}

.qr__image {
  width: 260px;
  height: 260px;
  border: 1px solid var(--line);
}

.qr__text {
  flex: 1;
  min-width: 260px;
}

.qr__code-label {
  margin-top: var(--space-4);
  color: var(--text-dim);
}

.qr__code {
  font-size: 2.2em;
  font-weight: 700;
  letter-spacing: 0.2em;
  font-family: var(--font-code);
}

@media (max-width: 560px) {
  .summary {
    grid-template-columns: 1fr;
  }

  .tabs {
    grid-template-columns: 1fr;
  }
}

@media print {
  .top,
  .tabs,
  .section__print,
  .section__lead {
    display: none;
  }
}
</style>
