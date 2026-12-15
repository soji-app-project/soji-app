<script setup lang="ts">
// 現場の報告: 作業前・作業後の写真と、完了チェックシート（作業中のカードの中に置く）
import { computed, ref } from 'vue'
import type { MissionDto, PhotoDto } from '@/contract/api'
import { missingSpots } from '@/domain/report'
import { api } from '../api/client'
import { shrinkImage } from '../lib/image'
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
const issues = computed(() => props.photos.filter((p) => p.kind === 'issue'))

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
      汚れがひどい・時間が足りないなどは、写真を撮って企業に知らせます。写真は案件を掲載した企業に送られます。人の顔や名前の入った物が写らないようにしてください。
    </p>
    <div v-if="issues.length > 0" class="issues">
      <img
        v-for="photo in issues"
        :key="photo.id"
        class="issues__img"
        :src="photoUrl(photo)"
        alt="報告した写真"
      />
    </div>
    <label class="issue cut-line cut-line--quiet">
      <input
        class="shot__input"
        type="file"
        accept="image/*"
        capture="environment"
        :disabled="sending !== null"
        @change="(e) => pick(e, 'issue', null)"
      />
      {{ sending === 'issue' ? '送信中' : '報告用の写真を撮る' }}
    </label>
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

.issues {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.issues__img {
  width: 72px;
  height: 72px;
  object-fit: cover;
  border: 1px solid var(--line-strong);
}

.issue {
  position: relative;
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
