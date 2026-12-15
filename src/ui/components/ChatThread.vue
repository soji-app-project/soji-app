<script setup lang="ts">
// ワーカーと企業のやり取り（開いているあいだ、数秒おきに読み直す）
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { MessageBody, MessageDto, ThreadDto } from '@/contract/api'
import { MAX_MESSAGE_LENGTH } from '@/domain/chat'
import { formatDay, formatTime } from '../lib/format'
import { messageFor } from '../lib/messages'
import ProtectedPhoto from './ProtectedPhoto.vue'

const props = defineProps<{
  // 自分の立場（自分が送った連絡を右に寄せる）
  me: 'worker' | 'company'
  // 相手の呼び名（「企業」「ワーカー-XXXX」など）
  partner: string
  load: () => Promise<ThreadDto>
  send: (body: MessageBody) => Promise<unknown>
  // 写真の置き場所を作る（付いた写真を見せるとき）
  photoSrc: (photoId: string) => string
  siteKey?: string
  // やり取りの上に出す注意（見本の企業の案件など）
  notice?: string
}>()
const emit = defineEmits<{ read: [] }>()

const POLL_MS = 5000
const CATEGORY_LABEL = {
  dirty: '汚れがひどい',
  overtime: '時間が足りない',
  other: 'その他',
} as const

const thread = ref<ThreadDto | null>(null)
const error = ref<string | null>(null)
const draft = ref('')
const sending = ref(false)
const list = ref<HTMLElement | null>(null)

// 読み込みが重ならないようにする（遅れて届いた古い結果で、新しい表示を上書きしない）
let loading = false
async function refresh(scroll = false): Promise<void> {
  if (loading) return
  loading = true
  try {
    const before = thread.value?.messages.length ?? null
    thread.value = await props.load()
    error.value = null
    const grew = before === null || thread.value.messages.length > before
    // 初めて開いたときと、新しい連絡が届いたときだけ、読んだことを親に知らせる
    if (grew) emit('read')
    if (scroll || grew) {
      await nextTick()
      list.value?.scrollTo({ top: list.value.scrollHeight })
    }
  } catch (e) {
    if (!thread.value) error.value = messageFor(e)
  } finally {
    loading = false
  }
}

async function submit(): Promise<void> {
  const body = draft.value.trim()
  if (body === '' || sending.value) return
  sending.value = true
  error.value = null
  try {
    await props.send({ body })
    draft.value = ''
    await refresh(true)
  } catch (e) {
    error.value = messageFor(e)
  } finally {
    sending.value = false
  }
}

const senderLabel = (message: MessageDto): string =>
  message.sender === props.me ? 'あなた' : props.partner

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  void refresh(true)
  // 画面が見えていないあいだは読み直さない
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') void refresh()
  }, POLL_MS)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <div class="chat">
    <p v-if="notice" class="chat__notice">{{ notice }}</p>
    <p v-if="error" class="chat__error" role="alert">{{ error }}</p>
    <p v-if="!thread && !error" class="chat__empty" role="status">読み込んでいます</p>
    <template v-if="thread">
      <p v-if="thread.messages.length === 0" class="chat__empty">
        まだ連絡はありません。{{ thread.canSend ? '下の欄から最初の連絡を送れます。' : '' }}
      </p>
      <ol v-else ref="list" class="chat__list" aria-label="これまでの連絡">
        <li
          v-for="message in thread.messages"
          :key="message.id"
          class="chat__item"
          :class="{
            'chat__item--mine': message.sender === me,
            'chat__item--irregular': message.kind === 'irregular',
          }"
        >
          <p class="chat__meta">
            {{ senderLabel(message) }}
            <span class="num">
              {{ formatDay(message.createdAt) }} {{ formatTime(message.createdAt) }}
            </span>
          </p>
          <p v-if="message.kind === 'irregular'" class="chat__flag">
            想定外の報告: {{ message.category ? CATEGORY_LABEL[message.category] : 'その他' }}
          </p>
          <p v-if="message.body" class="chat__body">{{ message.body }}</p>
          <div v-if="message.photoId" class="chat__photo">
            <ProtectedPhoto
              :src="photoSrc(message.photoId)"
              alt="報告に付いた写真"
              :site-key="siteKey"
            />
          </div>
        </li>
      </ol>

      <form v-if="thread.canSend" class="chat__form" @submit.prevent="submit">
        <label class="chat__label">
          <span>{{ partner }}への連絡（{{ MAX_MESSAGE_LENGTH }} 文字まで）</span>
          <textarea v-model="draft" class="chat__input" rows="2" :maxlength="MAX_MESSAGE_LENGTH" />
        </label>
        <button type="submit" class="chat__send cut" :disabled="sending || draft.trim() === ''">
          {{ sending ? '送っています' : '送る' }}
        </button>
        <p v-if="draft.trim() === ''" class="chat__hint">連絡を入力すると送れます。</p>
      </form>
      <p v-else class="chat__closed">
        この案件は確定または取り消し済みのため、新しい連絡は送れません。
      </p>
    </template>
  </div>
</template>

<style scoped>
.chat {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.chat__notice {
  padding: var(--space-2) var(--space-3);
  border: 2px solid var(--line-strong);
  font-size: 0.9em;
  font-weight: 700;
}

.chat__error {
  font-weight: 700;
  color: var(--warn);
}

.chat__empty,
.chat__closed {
  color: var(--text-dim);
}

.chat__list {
  display: flex;
  margin: 0;
  list-style: none;
  flex-direction: column;
  gap: var(--space-3);
  max-height: 46vh;
  overflow-y: auto;
  padding: var(--space-1);
}

/* 相手の連絡は左・灰色の面、自分の連絡は右・紺の枠 */
.chat__item {
  align-self: flex-start;
  max-width: 86%;
  padding: var(--space-2) var(--space-3);
  background: var(--bg-inset);
  border-left: 4px solid var(--line-strong);
}

.chat__item--mine {
  align-self: flex-end;
  background: var(--bg);
  border: 1px solid var(--accent);
  border-right-width: 4px;
}

.chat__item--irregular {
  border-color: var(--warn);
}

.chat__meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  font-size: 0.9em;
  color: var(--text-dim);
}

.chat__flag {
  font-size: 0.9em;
  font-weight: 700;
  color: var(--warn);
}

.chat__body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.6;
}

.chat__photo {
  width: min(240px, 100%);
  margin-top: var(--space-2);
}

.chat__form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.chat__label {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-size: 0.9em;
  font-weight: 700;
}

.chat__input {
  width: 100%;
  min-height: 72px;
  padding: var(--space-2) var(--space-3);
  border: 2px solid var(--line-strong);
  border-radius: 0;
  background: var(--bg);
  font: inherit;
  font-weight: 400;
  color: var(--text);
  resize: vertical;
}

.chat__input:focus-visible {
  border-color: var(--accent);
}

.chat__form {
  gap: var(--space-3);
}

/* 企業側は、押せるものを大きくする */
.theme-site .chat__send {
  min-height: 64px;
}

.chat__hint {
  font-size: max(0.9em, 13px);
  color: var(--text-dim);
}

.chat__send {
  min-height: var(--tap-min);
  border: 0;
  background: var(--accent);
  color: var(--accent-ink);
  font: inherit;
  font-weight: 700;
}

.chat__send:disabled {
  background: var(--bg-inset);
  color: var(--text-dim);
}
</style>
