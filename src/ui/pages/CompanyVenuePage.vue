<script setup lang="ts">
// 企業側: 店舗（清掃する施設）を登録する。入力 → 確認 → 登録の順に進む
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { GeoPoint } from '@/domain/geo'
import { api, ApiError } from '../api/client'
import PinMap from '../components/PinMap.vue'
import { messageFor } from '../lib/messages'

const router = useRouter()
const form = reactive({ name: '', address: '', area: '', nearestStation: '', walkMinutes: 5 })
const point = ref<GeoPoint | null>(null)
const stage = ref<'input' | 'confirm'>('input')
const mapFailed = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)

const problem = computed(() => (point.value ? null : '地図を押して、施設の場所を決めてください。'))

function toConfirm(): void {
  if (problem.value) return
  error.value = null
  stage.value = 'confirm'
  window.scrollTo({ top: 0 })
}

async function submit(): Promise<void> {
  if (busy.value || !point.value) return
  busy.value = true
  error.value = null
  try {
    await api.createVenue({ ...form, ...point.value })
    await router.replace({ name: 'company-mission-new' })
  } catch (e) {
    if (e instanceof ApiError && e.code === 'UNAUTHORIZED') {
      await router.replace({ name: 'company-login' })
      return
    }
    error.value = messageFor(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="sheet">
    <p class="sheet__brand">SOJI 企業管理画面</p>
    <h1 class="sheet__title">店舗の登録</h1>
    <p class="sheet__lead">
      清掃する施設を登録します。ここで登録した名前・住所・場所が、ワーカーの画面と地図に表示されます。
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
        2. 確認して登録
      </li>
    </ol>

    <form v-show="stage === 'input'" class="form" @submit.prevent="toConfirm">
      <label class="field">
        <span class="field__label">施設の名前</span>
        <span class="field__hint">例: ホテル○○ 新宿店</span>
        <input v-model.trim="form.name" class="field__input" required maxlength="60" />
      </label>
      <label class="field">
        <span class="field__label">住所（建物名と階まで）</span>
        <span class="field__hint">例: 東京都新宿区新宿 3-1-1 ○○ビル 2 階</span>
        <input v-model.trim="form.address" class="field__input" required maxlength="120" />
      </label>
      <label class="field">
        <span class="field__label">エリア</span>
        <span class="field__hint">ワーカーが探すときの地域の名前です。例: 新宿</span>
        <input v-model.trim="form.area" class="field__input" required maxlength="20" />
      </label>
      <div class="row2">
        <label class="field">
          <span class="field__label">最寄り駅</span>
          <span class="field__hint">「駅」は付けずに入力してください。</span>
          <input v-model.trim="form.nearestStation" class="field__input" required maxlength="30" />
        </label>
        <label class="field">
          <span class="field__label">駅から歩いて何分</span>
          <span class="field__hint">0〜60 分</span>
          <input
            v-model.number="form.walkMinutes"
            class="field__input"
            type="number"
            inputmode="numeric"
            required
            min="0"
            max="60"
          />
        </label>
      </div>
      <div class="field">
        <span class="field__label">施設の場所</span>
        <span class="field__hint">
          地図を動かして、施設の入口のあたりを押してください。押した場所に印が付きます。
        </span>
        <p v-if="mapFailed" class="notice" role="alert">
          地図を表示できませんでした。通信の状態を確かめて、ページを読み込み直してください。
        </p>
        <PinMap v-else v-model="point" @failed="mapFailed = true" />
        <p v-if="point" class="field__hint">場所を決めました。押し直すと変えられます。</p>
      </div>

      <p v-if="problem" class="field__error">{{ problem }}</p>
      <div class="actions">
        <button type="submit" class="sbtn sbtn--main cut" :disabled="problem !== null">
          入力した内容を確認する
        </button>
        <RouterLink class="sbtn sbtn--plain cut-line cut-line--quiet" :to="{ name: 'company' }">
          登録せずに戻る
        </RouterLink>
      </div>
    </form>

    <section v-if="stage === 'confirm'" aria-labelledby="confirm-title">
      <h2 id="confirm-title" class="sheet__ask">次の内容で登録します。よろしいですか。</h2>
      <dl class="summary-list">
        <div>
          <dt>施設の名前</dt>
          <dd>{{ form.name }}</dd>
        </div>
        <div>
          <dt>住所</dt>
          <dd>{{ form.address }}</dd>
        </div>
        <div>
          <dt>エリア</dt>
          <dd>{{ form.area }}</dd>
        </div>
        <div>
          <dt>最寄り駅</dt>
          <dd>{{ form.nearestStation }}駅 徒歩 {{ form.walkMinutes }} 分</dd>
        </div>
      </dl>
      <p v-if="error" class="notice" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" class="sbtn sbtn--main cut" :disabled="busy" @click="submit">
          この内容で登録する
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
  </div>
</template>
