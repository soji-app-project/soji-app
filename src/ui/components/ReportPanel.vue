<script setup lang="ts">
// 現場の報告: 作業前・作業後の写真と、完了チェックシート（作業中のカードの中に置く）
import { computed, ref } from 'vue'
import type { MissionDto, PhotoDto } from '@/contract/api'
import { MAX_MESSAGE_LENGTH, type IrregularCategory } from '@/domain/chat'
import { missingSpots } from '@/domain/report'
import { api } from '../api/client'
import { shrinkImage, type ShrunkImage } from '../lib/image'
import { messageFor } from '../lib/messages'

const props = defineProps<{
  assignmentId: string
  mission: MissionDto
  photos: PhotoDto[]
  // チェックを入れた項目の番号
  checked: number[]
}>()
const emit = defineEmits<{ 'update:checked': [checked: number[]]; uploaded: [] }>()

// 送っている最中の枠（「before-0」「issue」など）
const sending = ref<string | null>(null)
const error = ref<string | null>(null)

const photoUrl = (photo: PhotoDto): string =>
  `/api/assignments/${encodeURIComponent(props.assignmentId)}/photos/${encodeURIComponent(photo.id)}`
const photoAt = (kind: 'before' | 'after', spot: number): PhotoDto | undefined =>
  props.photos.find((p) => p.kind === kind && p.spot === spot)

const photosLeft = computed(
  () =>
    missingSpots(props.mission.photoSpots.length, props.photos, 'before').length +
    missingSpots(props.mission.photoSpots.length, props.photos, 'after').length,
)
const checksLeft = computed(() => props.mission.checklist.length - props.checked.length)

async function pick(event: Event, kind: 'before' | 'after' | 'issue', spot: number | null) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // 同じ写真を選び直せるよう、選んだ記録は消しておく
  input.value = ''
  if (!file || sending.value) return
  sending.value = spot === null ? kind : `${kind}-${spot}`
  error.value = null
  try {
    const image = await shrinkImage(file)
    await api.addPhoto(props.assignmentId, { kind, spot, ...image })
    emit('uploaded')
  } catch (e) {
    error.value =
      e instanceof Error && !('code' in e) ? '写真を読み込めませんでした' : messageFor(e)
  } finally {
    sending.value = null
  }
}

function toggle(index: number): void {
  const next = props.checked.includes(index)
    ? props.checked.filter((i) => i !== index)
    : [...props.checked, index].sort((a, b) => a - b)
  emit('update:checked', next)
}

const KIND_LABEL = { before: '作業前', after: '作業後' } as const

// 想定外の報告（種類を選び、内容か写真を付けて企業に送る）
const CATEGORIES = [
  { value: 'dirty', label: '汚れがひどい' },
  { value: 'overtime', label: '時間が足りない' },
  { value: 'other', label: 'その他' },
] as const
const reporting = ref(false)
const reported = ref(false)
const category = ref<IrregularCategory | null>(null)
const reportBody = ref('')
const reportPhoto = ref<ShrunkImage | null>(null)
// 報告のために送り終えた写真の ID（撮り直したら空に戻す）
const sentPhotoId = ref<string | null>(null)
const reportPreview = computed(() =>
  reportPhoto.value
    ? `data:${reportPhoto.value.contentType};base64,${reportPhoto.value.dataBase64}`
    : null,
)
const canSendReport = computed(() => reportBody.value.trim() !== '' || reportPhoto.value !== null)

function openReport(): void {
  reporting.value = true
  reported.value = false
  category.value = null
  reportBody.value = ''
  reportPhoto.value = null
  sentPhotoId.value = null
}

async function pickReportPhoto(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    reportPhoto.value = await shrinkImage(file)
    sentPhotoId.value = null
    error.value = null
  } catch {
    error.value = '写真を読み込めませんでした'
  }
}

async function sendReport(): Promise<void> {
  if (sending.value || category.value === null || !canSendReport.value) return
  sending.value = 'report'
  error.value = null
  try {
    // 写真があれば先に送り、その写真を報告に付ける
    // （連絡の送信だけが失敗してやり直すときは、送ってある写真を使い回す）
    if (reportPhoto.value && sentPhotoId.value === null) {
      const { photo } = await api.addPhoto(props.assignmentId, {
        kind: 'issue',
        spot: null,
        ...reportPhoto.value,
      })
      sentPhotoId.value = photo.id
    }
    await api.postMessage(props.assignmentId, {
      kind: 'irregular',
      category: category.value,
      body: reportBody.value,
      photoId: sentPhotoId.value,
    })
    reporting.value = false
    reported.value = true
    emit('uploaded')
  } catch (e) {
    error.value = messageFor(e)
  } finally {
    sending.value = null
  }
}
</script>

<template>
  <section class="report" aria-label="現場の報告">
    <p v-if="error" class="report__error" role="alert">{{ error }}</p>

    <template v-if="mission.photoSpots.length > 0">
      <h3 class="report__title">
        写真
        <span class="report__left">
          {{ photosLeft === 0 ? 'そろいました' : `あと ${photosLeft} 枚` }}
        </span>
      </h3>
      <p v-if="mission.sharedDemo" class="report__note">
        見本の案件です。写真はお試しの方の全員に見えます。
      </p>
      <ul class="spots">
        <li v-for="(spot, index) in mission.photoSpots" :key="spot" class="spots__row">
          <p class="spots__name">{{ spot }}</p>
          <div class="spots__pair">
            <label
              v-for="kind in ['before', 'after'] as const"
              :key="kind"
              class="shot"
              :class="{ 'shot--done': photoAt(kind, index) }"
            >
              <input
                class="shot__input"
                type="file"
                accept="image/*"
                capture="environment"
                :aria-label="`${spot}の${KIND_LABEL[kind]}の写真を撮る`"
                :disabled="sending !== null"
                @change="(e) => pick(e, kind, index)"
              />
              <img
                v-if="photoAt(kind, index)"
                class="shot__img"
                :src="photoUrl(photoAt(kind, index)!)"
                :alt="`${spot}の${KIND_LABEL[kind]}`"
              />
              <span class="shot__label">
                {{ KIND_LABEL[kind] }}
                <span class="shot__state">
                  {{
                    sending === `${kind}-${index}`
                      ? '送信中'
                      : photoAt(kind, index)
                        ? '撮り直す'
                        : '撮る'
                  }}
                </span>
              </span>
            </label>
          </div>
        </li>
      </ul>
    </template>

    <template v-if="mission.checklist.length > 0">
      <h3 class="report__title">
        完了チェック
        <span class="report__left">
          {{ checksLeft === 0 ? 'すべて済み' : `あと ${checksLeft} 項目` }}
        </span>
      </h3>
      <ul class="checks">
        <li v-for="(item, index) in mission.checklist" :key="item">
          <label class="checks__row">
            <input
              type="checkbox"
              class="checks__box"
              :checked="checked.includes(index)"
              @change="toggle(index)"
            />
            <span>{{ item }}</span>
          </label>
        </li>
      </ul>
    </template>

    <h3 class="report__title">想定外のことがあったら</h3>
    <p class="report__note">
      汚れがひどい・時間が足りないなどは、写真を付けてすぐ企業に知らせます。写真は案件を掲載した企業に送られます。人の顔や名前の入った物が写らないようにしてください。
    </p>
    <p v-if="reported" class="report__sent" role="status">
      報告を送りました。返事は「企業に連絡する」で確かめられます。
    </p>
    <button
      v-if="!reporting"
      type="button"
      class="issue cut-line cut-line--quiet"
      @click="openReport"
    >
      想定外のことを報告する
    </button>
    <form v-else class="irregular" @submit.prevent="sendReport">
      <fieldset class="irregular__kinds">
        <legend class="irregular__label">何が起きましたか</legend>
        <label
          v-for="option in CATEGORIES"
          :key="option.value"
          class="irregular__kind cut-line"
          :class="category === option.value ? 'cut-line--on' : 'cut-line--quiet'"
        >
          <input
            v-model="category"
            class="shot__input"
            type="radio"
            name="category"
            :value="option.value"
          />
          <span>{{ option.label }}{{ category === option.value ? '（選択中）' : '' }}</span>
        </label>
      </fieldset>
      <label class="irregular__field">
        <span class="irregular__label">くわしい内容（{{ MAX_MESSAGE_LENGTH }} 文字まで）</span>
        <textarea
          v-model="reportBody"
          class="irregular__input"
          rows="3"
          :maxlength="MAX_MESSAGE_LENGTH"
          placeholder="例: 浴室のカビが想定より多く、30 分ほど延長したいです"
        />
      </label>
      <label class="shot" :class="{ 'shot--done': reportPhoto }">
        <input
          class="shot__input"
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="報告に付ける写真を撮る"
          :disabled="sending !== null"
          @change="pickReportPhoto"
        />
        <img
          v-if="reportPreview"
          class="shot__img shot__img--whole"
          :src="reportPreview"
          alt="報告に付ける写真"
        />
        <span class="shot__label">
          写真（任意）
          <span class="shot__state">{{ reportPhoto ? '撮り直す' : '撮る' }}</span>
        </span>
      </label>
      <div class="irregular__actions">
        <button
          type="submit"
          class="irregular__send cut"
          :disabled="sending !== null || category === null || !canSendReport"
        >
          {{ sending === 'report' ? '送っています' : '企業に報告を送る' }}
        </button>
        <button type="button" class="issue cut-line cut-line--quiet" @click="reporting = false">
          送らずに閉じる
        </button>
      </div>
      <p v-if="category === null" class="report__note">
        何が起きたかを選び、内容か写真のどちらかを入れると送れます。
      </p>
    </form>
  </section>
</template>

<style scoped>
.report {
  margin: var(--space-4) 0;
  padding-top: var(--space-3);
  border-top: 1px solid var(--line);
}

.report__title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: var(--space-3);
  font-size: 15px;
  font-weight: 700;
}

.report__left {
  font-size: 13px;
  color: var(--accent);
}

.report__note {
  font-size: 13px;
  color: var(--text-dim);
}

.report__error {
  font-size: 14px;
  font-weight: 700;
  color: var(--warn);
}

.spots__row {
  margin-top: var(--space-2);
}

.spots__name {
  font-size: 14px;
}

.spots__pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
  margin-top: var(--space-1);
}

/* 写真の枠: 撮る前は破線、撮ったあとは写真と紺の枠 */
.shot {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-height: 96px;
  overflow: hidden;
  border: 2px dashed var(--line-strong);
  background: var(--bg);
}

.shot--done {
  border: 2px solid var(--accent);
}

.shot:focus-within {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.shot__input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.shot__img {
  display: block;
  width: 100%;
  height: 96px;
  object-fit: cover;
}

/* 報告に付ける写真は、切らずに全体を見せる */
.shot__img--whole {
  height: auto;
  max-height: 240px;
  object-fit: contain;
}

.shot__label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 0 var(--space-2);
  background: var(--bg);
  font-size: 14px;
  font-weight: 700;
}

.shot__state {
  color: var(--accent);
  text-decoration: underline;
}

.checks__row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--tap-min);
  border-bottom: 1px solid var(--line);
  font-size: 15px;
}

.checks__box {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  accent-color: var(--accent);
}

.report__sent {
  margin-top: var(--space-2);
  font-size: 14px;
  font-weight: 700;
  color: var(--accent);
}

.irregular {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-2);
  padding: var(--space-3);
  border: 2px solid var(--line-strong);
}

.irregular__kinds {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}

.irregular__label {
  margin-bottom: var(--space-1);
  font-size: 14px;
  font-weight: 700;
}

.irregular__kind {
  --cut: 12px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: var(--tap-min);
  font-size: 15px;
  font-weight: 700;
  color: var(--accent);
}

.irregular__field {
  display: flex;
  flex-direction: column;
}

.irregular__input {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--line-strong);
  border-radius: 0;
  background: var(--bg);
  font: inherit;
  color: var(--text);
}

.irregular__actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.irregular__send {
  min-height: var(--tap-min);
  border: 0;
  background: var(--accent);
  color: var(--accent-ink);
  font: inherit;
  font-weight: 700;
}

.irregular__send:disabled {
  background: var(--bg-inset);
  color: var(--text-dim);
}

.issue {
  position: relative;
  width: 100%;
  border: 0;
  background: transparent;
  font: inherit;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: var(--tap-min);
  margin-top: var(--space-2);
  font-size: 14px;
  font-weight: 700;
  color: var(--accent);
}
</style>
