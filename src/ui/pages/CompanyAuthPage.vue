<script setup lang="ts">
// 企業のログインと、アカウントの登録（同じ用紙を道筋の名前で出し分ける）
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PASSWORD_MIN_LENGTH } from '@/domain/company'
import { api } from '../api/client'
import { messageFor } from '../lib/messages'

const route = useRoute()
const router = useRouter()
const isRegister = computed(() => route.name === 'company-register')

const form = reactive({ name: '', email: '', password: '', passwordAgain: '', inviteCode: '' })
const busy = ref(false)
const error = ref<string | null>(null)

// 送る前に確かめられることは、送る前に伝える
const problem = computed(() => {
  if (!isRegister.value) return null
  if (form.password.length > 0 && form.password.length < PASSWORD_MIN_LENGTH)
    return `パスワードは ${PASSWORD_MIN_LENGTH} 文字以上にしてください。`
  if (form.passwordAgain.length > 0 && form.password !== form.passwordAgain)
    return '確認用のパスワードが一致していません。'
  return null
})

// 見本の企業で入れるか（お試しの公開のあいだだけ）
const demoAvailable = ref(false)
onMounted(async () => {
  demoAvailable.value = await api
    .companyDemoAvailable()
    .then((r) => r.available)
    .catch(() => false)
})

async function enterDemo(): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    await api.companyDemoEnter()
    await router.replace({ name: 'company' })
  } catch (e) {
    error.value = messageFor(e)
  } finally {
    busy.value = false
  }
}

async function submit(): Promise<void> {
  if (busy.value || problem.value) return
  busy.value = true
  error.value = null
  try {
    if (isRegister.value) {
      await api.companyRegister({
        name: form.name,
        email: form.email,
        password: form.password,
        inviteCode: form.inviteCode,
      })
    } else {
      await api.companyLogin(form.email, form.password)
    }
    await router.replace({ name: 'company' })
  } catch (e) {
    error.value = messageFor(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="sheet">
    <p class="sheet__brand">SOJI 企業管理画面</p>
    <h1 class="sheet__title">{{ isRegister ? 'アカウントの登録' : 'ログイン' }}</h1>
    <p class="sheet__lead">
      {{
        isRegister
          ? '清掃の案件を掲載する企業の方のための登録です。運営からお知らせした登録コードをご用意ください。'
          : '登録したメールアドレスとパスワードを入力してください。'
      }}
    </p>

    <form class="form" @submit.prevent="submit">
      <label v-if="isRegister" class="field">
        <span class="field__label">会社名・屋号</span>
        <input
          v-model="form.name"
          class="field__input"
          required
          maxlength="60"
          autocomplete="organization"
        />
      </label>
      <label class="field">
        <span class="field__label">メールアドレス</span>
        <input
          v-model="form.email"
          class="field__input"
          type="email"
          required
          maxlength="120"
          autocomplete="username"
        />
      </label>
      <label class="field">
        <span class="field__label">パスワード</span>
        <span v-if="isRegister" class="field__hint">
          {{ PASSWORD_MIN_LENGTH }} 文字以上。ほかのサービスと同じものは使わないでください。
        </span>
        <input
          v-model="form.password"
          class="field__input"
          type="password"
          required
          maxlength="128"
          :minlength="isRegister ? PASSWORD_MIN_LENGTH : undefined"
          :autocomplete="isRegister ? 'new-password' : 'current-password'"
        />
      </label>
      <template v-if="isRegister">
        <label class="field">
          <span class="field__label">パスワード（確認のためもう一度）</span>
          <input
            v-model="form.passwordAgain"
            class="field__input"
            type="password"
            required
            maxlength="128"
            autocomplete="new-password"
          />
        </label>
        <label class="field">
          <span class="field__label">登録コード</span>
          <span class="field__hint">運営からお知らせしたコードです。</span>
          <input
            v-model="form.inviteCode"
            class="field__input"
            required
            maxlength="128"
            autocomplete="off"
          />
        </label>
      </template>

      <p v-if="problem" class="field__error" role="alert">{{ problem }}</p>
      <p v-if="error" class="notice" role="alert">{{ error }}</p>

      <div class="actions">
        <button type="submit" class="sbtn sbtn--main cut" :disabled="busy || problem !== null">
          {{ isRegister ? '登録する' : 'ログインする' }}
        </button>
      </div>
    </form>

    <section v-if="demoAvailable" class="demo" aria-labelledby="demo-title">
      <h2 id="demo-title" class="demo__title">登録せずに試す</h2>
      <p class="demo__text">
        見本の企業として管理画面に入れます。登録コードもパスワードも必要ありません。見本の企業はお試しの方の全員で共有するため、登録した案件はほかの方にも見えます。実在の住所や連絡先は入力しないでください。
      </p>
      <div class="actions">
        <button type="button" class="sbtn sbtn--plain cut-line" :disabled="busy" @click="enterDemo">
          見本の企業で管理画面に入る
        </button>
      </div>
    </section>

    <p class="sheet__foot">
      <RouterLink v-if="isRegister" class="textlink" :to="{ name: 'company-login' }">
        すでに登録済みの方はこちら（ログイン）
      </RouterLink>
      <RouterLink v-else class="textlink" :to="{ name: 'company-register' }">
        はじめての方はこちら（アカウントの登録）
      </RouterLink>
    </p>
  </div>
</template>

<style scoped>
.demo {
  margin-top: var(--space-5);
  padding-top: var(--space-4);
  border-top: 1px solid var(--line);
}

.demo__title {
  font-size: 1em;
  font-weight: 700;
}

.demo__text {
  margin-top: var(--space-2);
  font-size: 0.9em;
  line-height: 1.7;
  color: var(--text-dim);
}
</style>
