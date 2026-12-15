<script setup lang="ts">
// 企業側: 案件の登録と変更。入力 → 確認 → 掲載の順に進む
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { MissionDraftBody, VenueDto } from '@/contract/api'
import {
  MAX_CHECKLIST_ITEMS,
  MAX_ITEM_LENGTH,
  MAX_PHOTO_SPOTS,
  normalizeItems,
} from '@/domain/report'
import {
  judgeMissionChange,
  judgeMissionDraft,
  MAX_TRANSPORT_YEN,
  minimumRewardYen,
  MISSION_MAX_CAPACITY,
  MISSION_MAX_MS,
  MISSION_MIN_MS,
  type TransportKind,
} from '@/domain/mission'
import { RANKS, type Rank } from '@/domain/rank'
import { api, ApiError } from '../api/client'
import StateBlock from '../components/StateBlock.vue'
import {
  epochToTokyoInput,
  formatDay,
  formatTimeRange,
  formatYen,
  tokyoInputToEpoch,
  transportLabel,
} from '../lib/format'
import { messageFor } from '../lib/messages'

// id があれば変更、無ければ新しい登録
const props = defineProps<{ id?: string }>()
const router = useRouter()

const HALF_HOUR = 30 * 60_000
// 作業時間の選択肢（30 分きざみ）
const DURATIONS = Array.from(
  { length: (MISSION_MAX_MS - MISSION_MIN_MS) / HALF_HOUR + 1 },
  (_, i) => MISSION_MIN_MS + i * HALF_HOUR,
)
const RANK_NOTE: Record<Rank, string> = {
  C: 'はじめての方も可',
  B: '清掃の経験がある方',
  A: '手順を任せられる方',
  S: '仕上げの検品まで任せられる方',
}

const venues = ref<VenueDto[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
// 変更できない理由（応募が入った・締め切った・開始した）
const locked = ref<string | null>(null)
// 変更のときに見せる、登録済みの場所
const fixedPlace = ref<string | null>(null)

const form = reactive({
  venueId: '',
  siteName: '',
  title: '',
  description: '',
  date: epochToTokyoInput(Date.now() + 24 * 60 * 60_000).date,
  time: '10:00',
  durationMs: 3 * 60 * 60_000,
  rewardYen: 0,
  requiredRank: 'C' as Rank,
  capacity: 1,
  transportKind: 'none' as TransportKind,
  transportYen: 0,
  // 1 行に 1 項目で入力する
  checklistText: '',
  photoSpotsText: '',
  floorAreaM2: null as number | null,
})
const checklist = computed(() => normalizeItems(form.checklistText.split('\n')))
const photoSpots = computed(() => normalizeItems(form.photoSpotsText.split('\n')))

// 日時は日本時間として扱う（表示も日本時間に固定しているため）
const startsAt = computed(() => tokyoInputToEpoch(form.date, form.time))
const endsAt = computed(() => startsAt.value + form.durationMs)
const minimumYen = computed(() =>
  Number.isFinite(startsAt.value) ? minimumRewardYen(startsAt.value, endsAt.value) : 0,
)
const hourlyYen = computed(() => Math.floor((form.rewardYen * 60 * 60_000) / form.durationMs))

const draft = computed<MissionDraftBody>(() => ({
  siteName: form.siteName,
  title: form.title,
  description: form.description,
  rewardYen: form.rewardYen,
  requiredRank: form.requiredRank,
  startsAt: startsAt.value,
  endsAt: endsAt.value,
  capacity: form.capacity,
  transportKind: form.transportKind,
  // 交通費を出さないときは、入力欄に残った額を送らない
  transportYen: form.transportKind === 'none' ? 0 : form.transportYen,
  checklist: checklist.value,
  photoSpots: photoSpots.value,
  // 空欄は「分からない」として送る
  floorAreaM2: typeof form.floorAreaM2 === 'number' ? form.floorAreaM2 : null,
}))
// 交通費を含めた、1 人あたりの支払いの上限
const perPersonMaxYen = computed(() => form.rewardYen + draft.value.transportYen)

// 決まりに合わない入力は、送る前にここで伝える（判定はサーバと同じ関数）
const problem = computed(() => {
  if (!Number.isFinite(startsAt.value)) return '作業する日と開始時刻を入力してください。'
  const code = judgeMissionDraft(draft.value, Date.now())
  if (code === 'REWARD_BELOW_MINIMUM')
    return `報酬は ${formatYen(minimumYen.value)} 以上にしてください（この作業時間での下限です）。`
  return code ? messageFor({ code }) : null
})

const stage = ref<'input' | 'confirm'>('input')
const busy = ref(false)
const error = ref<string | null>(null)
const selectedVenue = computed(() => venues.value.find((v) => v.id === form.venueId) ?? null)

const formatHours = (ms: number): string => {
  const minutes = ms / 60_000
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h === 0 ? `${m} 分` : m === 0 ? `${h} 時間` : `${h} 時間 ${m} 分`
}

async function toLoginIfSignedOut(e: unknown): Promise<boolean> {
  if (!(e instanceof ApiError) || e.code !== 'UNAUTHORIZED') return false
  await router.replace({ name: 'company-login' })
  return true
}

onMounted(async () => {
  try {
    if (props.id) {
      const { missions } = await api.companyMissions()
      const mission = missions.find((m) => m.id === props.id)
      if (!mission) {
        loadError.value = 'この案件は見つかりませんでした。'
        return
      }
      const start = epochToTokyoInput(mission.startsAt)
      Object.assign(form, {
        siteName: mission.siteName,
        title: mission.title,
        description: mission.description,
        date: start.date,
        time: start.time,
        durationMs: mission.endsAt - mission.startsAt,
        rewardYen: mission.rewardYen,
        requiredRank: mission.requiredRank,
        capacity: mission.capacity,
        transportKind: mission.transportKind,
        transportYen: mission.transportYen,
        checklistText: mission.checklist.join('\n'),
        photoSpotsText: mission.photoSpots.join('\n'),
        floorAreaM2: mission.floorAreaM2,
      })
      fixedPlace.value = `${mission.companyName}（${mission.address}）`
      const blocked = judgeMissionChange(mission, mission.appliedCount, Date.now())
      if (blocked === 'HAS_APPLICANTS')
        locked.value =
          'すでに応募した方がいるため、内容を変更できません。応募した方の条件を守るための決まりです。'
      else if (blocked === 'CLOSED') locked.value = '募集を締め切った案件は変更できません。'
      else if (blocked === 'ENDED') locked.value = '開始時刻を過ぎた案件は変更できません。'
    } else {
      venues.value = (await api.venues()).venues
      form.venueId = venues.value[0]?.id ?? ''
    }
  } catch (e) {
    if (!(await toLoginIfSignedOut(e))) loadError.value = messageFor(e)
  } finally {
    loading.value = false
  }
})

function toConfirm(): void {
  if (problem.value) return
  error.value = null
  stage.value = 'confirm'
  window.scrollTo({ top: 0 })
}

async function submit(): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    if (props.id) await api.updateMission(props.id, draft.value)
    else await api.createMission(form.venueId, draft.value)
    await router.replace({ name: 'company' })
  } catch (e) {
    if (!(await toLoginIfSignedOut(e))) error.value = messageFor(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="sheet">
    <p class="sheet__brand">SOJI 企業管理画面</p>
    <h1 class="sheet__title">{{ id ? '案件の内容の変更' : '案件の登録' }}</h1>

    <StateBlock :loading="loading" :error="loadError" @retry="router.go(0)" />

    <template v-if="!loading && !loadError">
      <div v-if="locked">
        <p class="notice" role="alert">{{ locked }}</p>
        <div class="actions">
          <RouterLink class="sbtn sbtn--main cut" :to="{ name: 'company' }">一覧に戻る</RouterLink>
        </div>
      </div>

      <div v-else-if="!id && venues.length === 0">
        <p class="sheet__lead">
          案件を登録する前に、清掃する施設（店舗）を登録してください。店舗は一度登録すれば、次からは選ぶだけで使えます。
        </p>
        <div class="actions">
          <RouterLink class="sbtn sbtn--main cut" :to="{ name: 'company-venue-new' }">
            店舗を登録する
          </RouterLink>
          <RouterLink class="sbtn sbtn--plain cut-line cut-line--quiet" :to="{ name: 'company' }">
            一覧に戻る
          </RouterLink>
        </div>
      </div>

      <template v-else>
        <p class="sheet__lead">
          {{
            id
              ? '応募が入る前の案件だけ、内容を変更できます。'
              : '掲載するとすぐにワーカーの画面に表示され、応募を受け付けます。応募が入ったあとは、内容を変更できません。'
          }}
        </p>
        <ol class="stages" aria-label="手順">
          <li
            class="stages__item"
            :class="{ 'stages__item--done': stage === 'confirm' }"
            :aria-current="stage === 'input' ? 'step' : undefined"
          >
            1. 入力{{ stage === 'confirm' ? '（済）' : '' }}
          </li>
          <li class="stages__item" :aria-current="stage === 'confirm' ? 'step' : undefined">
            2. 確認して{{ id ? '変更' : '掲載' }}
          </li>
        </ol>

        <form v-show="stage === 'input'" class="form" @submit.prevent="toConfirm">
          <div v-if="id" class="field">
            <span class="field__label">店舗</span>
            <span>{{ fixedPlace }}</span>
            <span class="field__hint">店舗は変更できません。</span>
          </div>
          <label v-else class="field">
            <span class="field__label">店舗</span>
            <select v-model="form.venueId" class="field__input" required>
              <option v-for="v in venues" :key="v.id" :value="v.id">
                {{ v.name }}（{{ v.address }}）
              </option>
            </select>
            <RouterLink class="textlink" :to="{ name: 'company-venue-new' }">
              別の店舗を登録する
            </RouterLink>
          </label>
          <label class="field">
            <span class="field__label">作業する場所</span>
            <span class="field__hint">階や部屋など。例: 本館 8 階 客室</span>
            <input v-model.trim="form.siteName" class="field__input" required maxlength="40" />
          </label>
          <label class="field">
            <span class="field__label">案件の名前</span>
            <span class="field__hint">例: 客室清掃 12 室（ベッドメイク込み）</span>
            <input v-model.trim="form.title" class="field__input" required maxlength="40" />
          </label>
          <label class="field">
            <span class="field__label">作業の内容</span>
            <span class="field__hint">
              何をどこまで行えば完了かを書いてください。ここに書いた内容が、報酬の対象になる作業です。
            </span>
            <textarea
              v-model.trim="form.description"
              class="field__input"
              required
              maxlength="600"
            />
          </label>
          <div class="row2">
            <label class="field">
              <span class="field__label">作業する日（日本時間）</span>
              <input v-model="form.date" class="field__input" type="date" required />
            </label>
            <label class="field">
              <span class="field__label">開始時刻</span>
              <input v-model="form.time" class="field__input" type="time" required />
            </label>
          </div>
          <label class="field">
            <span class="field__label">作業時間</span>
            <span class="field__hint">30 分から 6 時間まで。掲載は、開始の 1 時間前までです。</span>
            <select v-model.number="form.durationMs" class="field__input">
              <option v-for="ms in DURATIONS" :key="ms" :value="ms">{{ formatHours(ms) }}</option>
            </select>
          </label>
          <label class="field">
            <span class="field__label">報酬（1 人あたり・円）</span>
            <span class="field__hint">
              作業をすべて終えた方に支払う額です。この作業時間での下限は
              {{ formatYen(minimumYen) }}（時給に直して最低賃金を下回らない額）です。
            </span>
            <input
              v-model.number="form.rewardYen"
              class="field__input"
              type="number"
              inputmode="numeric"
              required
              :min="minimumYen"
              max="1000000"
              step="1"
            />
          </label>
          <div class="row2">
            <label class="field">
              <span class="field__label">必要なランク</span>
              <span class="field__hint">このランク以上の方だけが応募できます。</span>
              <select v-model="form.requiredRank" class="field__input">
                <option v-for="rank in RANKS" :key="rank" :value="rank">
                  {{ rank }}（{{ RANK_NOTE[rank] }}）
                </option>
              </select>
            </label>
            <label class="field">
              <span class="field__label">募集する人数</span>
              <span class="field__hint">1〜{{ MISSION_MAX_CAPACITY }} 名</span>
              <input
                v-model.number="form.capacity"
                class="field__input"
                type="number"
                inputmode="numeric"
                required
                min="1"
                :max="MISSION_MAX_CAPACITY"
              />
            </label>
          </div>

          <div class="row2">
            <label class="field">
              <span class="field__label">交通費</span>
              <span class="field__hint">報酬とは別に支払う額です。</span>
              <select v-model="form.transportKind" class="field__input">
                <option value="none">支払わない</option>
                <option value="flat">一律の額を支払う</option>
                <option value="capped">実費を上限まで支払う</option>
              </select>
            </label>
            <label v-if="form.transportKind !== 'none'" class="field">
              <span class="field__label">
                {{ form.transportKind === 'flat' ? '一律の額（円）' : '上限の額（円）' }}
              </span>
              <span class="field__hint">
                ¥1〜{{ formatYen(MAX_TRANSPORT_YEN) }}。{{
                  form.transportKind === 'flat'
                    ? '全員に同じ額を支払います。'
                    : '本人が申告した額を上限まで支払います。'
                }}
              </span>
              <input
                v-model.number="form.transportYen"
                class="field__input"
                type="number"
                inputmode="numeric"
                required
                min="1"
                :max="MAX_TRANSPORT_YEN"
                step="1"
              />
            </label>
          </div>

          <label class="field">
            <span class="field__label">完了チェックシート（任意）</span>
            <span class="field__hint">
              空の行と、同じ内容の行は、登録のときに取り除きます。
              終わったときに確かめてほしいことを、1 行に 1 項目で入力してください。{{
                MAX_CHECKLIST_ITEMS
              }}
              項目まで、1 項目は
              {{ MAX_ITEM_LENGTH }}
              文字までです。すべてにチェックが入らないと、「すべて終わった」と申告できません。
            </span>
            <textarea v-model="form.checklistText" class="field__input field__input--list" />
          </label>
          <label class="field">
            <span class="field__label">写真を撮ってほしい場所（任意）</span>
            <span class="field__hint">
              1 行に 1 か所で入力してください。{{ MAX_PHOTO_SPOTS }}
              か所までです。それぞれの場所で、作業の前と後の写真を 1 枚ずつ撮ってもらいます。
            </span>
            <textarea v-model="form.photoSpotsText" class="field__input field__input--list" />
          </label>
          <label class="field">
            <span class="field__label">清掃する範囲の広さ（平方メートル・任意）</span>
            <span class="field__hint">
              1〜100,000 の整数。分かる場合だけ入力してください。今後の見積もりの目安に使います。
            </span>
            <input
              v-model.number="form.floorAreaM2"
              class="field__input"
              type="number"
              inputmode="numeric"
              min="1"
              max="100000"
              step="1"
            />
          </label>

          <p v-if="problem && form.rewardYen > 0" class="field__error" role="alert">
            {{ problem }}
          </p>
          <div class="actions">
            <button type="submit" class="sbtn sbtn--main cut" :disabled="problem !== null">
              入力した内容を確認する
            </button>
            <RouterLink class="sbtn sbtn--plain cut-line cut-line--quiet" :to="{ name: 'company' }">
              {{ id ? '変更せずに戻る' : '登録せずに戻る' }}
            </RouterLink>
          </div>
        </form>

        <section v-if="stage === 'confirm'" aria-labelledby="confirm-title">
          <h2 id="confirm-title" class="sheet__ask">
            次の内容で{{ id ? '変更' : '掲載' }}します。よろしいですか。
          </h2>
          <dl class="summary-list">
            <div>
              <dt>店舗</dt>
              <dd>{{ fixedPlace ?? `${selectedVenue?.name}（${selectedVenue?.address}）` }}</dd>
            </div>
            <div>
              <dt>作業する場所</dt>
              <dd>{{ form.siteName }}</dd>
            </div>
            <div>
              <dt>案件の名前</dt>
              <dd>{{ form.title }}</dd>
            </div>
            <div>
              <dt>作業の内容</dt>
              <dd class="summary-list__text">{{ form.description }}</dd>
            </div>
            <div>
              <dt>日時</dt>
              <dd>
                {{ formatDay(startsAt) }} {{ formatTimeRange(startsAt, endsAt) }}（{{
                  formatHours(form.durationMs)
                }}）
              </dd>
            </div>
            <div>
              <dt>報酬</dt>
              <dd>
                1 人あたり
                <span class="summary-list__money">{{ formatYen(form.rewardYen) }}</span>
                （時給に直すと {{ formatYen(hourlyYen) }}）
              </dd>
            </div>
            <div>
              <dt>交通費</dt>
              <dd>{{ transportLabel(draft) ?? '支払わない' }}</dd>
            </div>
            <div>
              <dt>支払う額の上限</dt>
              <dd>
                <span class="summary-list__money">{{
                  formatYen(perPersonMaxYen * form.capacity)
                }}</span>
                （{{ form.capacity }} 名ぶん{{
                  draft.transportYen > 0 ? '。交通費を含みます' : ''
                }}）
              </dd>
            </div>
            <div>
              <dt>必要なランク</dt>
              <dd>{{ form.requiredRank }} 以上</dd>
            </div>
            <div>
              <dt>チェックシート（{{ checklist.length }} 項目）</dt>
              <dd v-if="checklist.length === 0">なし</dd>
              <dd v-else class="summary-list__text">{{ checklist.join('\n') }}</dd>
            </div>
            <div>
              <dt>写真を撮る場所（{{ photoSpots.length }} か所）</dt>
              <dd v-if="photoSpots.length === 0">なし</dd>
              <dd v-else class="summary-list__text">{{ photoSpots.join('\n') }}</dd>
            </div>
            <div v-if="draft.floorAreaM2 !== null">
              <dt>広さ</dt>
              <dd>{{ draft.floorAreaM2 }} 平方メートル</dd>
            </div>
          </dl>
          <p class="sheet__lead">
            応募が入ったあとは、報酬・日時・内容を変更できません。途中で作業を終えた方には、働いた時間のぶんの額を支払います。
          </p>
          <p v-if="error" class="notice" role="alert">{{ error }}</p>
          <div class="actions">
            <button type="button" class="sbtn sbtn--main cut" :disabled="busy" @click="submit">
              {{ id ? 'この内容に変更する' : 'この内容で掲載する' }}
            </button>
            <button
              type="button"
              class="sbtn sbtn--plain cut-line cut-line--quiet"
              :disabled="busy"
              @click="stage = 'input'"
            >
              入力に戻って直す
            </button>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>
