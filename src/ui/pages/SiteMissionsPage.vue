<script setup lang="ts">
import QRCode from 'qrcode'
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../api/client'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/use-async'
import { formatDay, formatTimeRange } from '../lib/format'

// 合言葉つきの URL（/site?key=...）で開く
const route = useRoute()
const siteKey = typeof route.query.key === 'string' ? route.query.key : ''
const list = useAsync(() => api.siteMissions(siteKey))
const qrById = ref<Record<string, string>>({})

// QR には到着確認コードつきの URL を入れる（アプリ内の読み取りでも標準カメラでも読める）
watch(
  () => list.data.value,
  async (data) => {
    if (!data) return
    const entries = await Promise.all(
      data.missions.map(async (m) => {
        const url = `${location.origin}/sorties?c=${encodeURIComponent(m.checkinCode)}`
        const image = await QRCode.toDataURL(url, {
          margin: 2,
          width: 480,
          errorCorrectionLevel: 'M',
        })
        return [m.id, image] as const
      }),
    )
    qrById.value = Object.fromEntries(entries)
  },
)

const print = (): void => window.print()
onMounted(() => void list.run())
</script>

<template>
  <div class="page">
    <header class="top">
      <div>
        <p class="top__brand">SOJI 企業ページ（お試し版）</p>
        <h1 class="top__title">現場に掲示する QR コード</h1>
      </div>
      <button type="button" class="top__print" @click="print">このページを印刷する</button>
    </header>
    <p class="lead">
      ワーカーが現場に着いたら、この QR
      コードを読み取って作業を始めます。印刷して入口に貼ってください。
    </p>

    <StateBlock
      :loading="list.loading.value && !list.data.value"
      :error="list.data.value ? null : list.error.value"
      :empty="list.data.value?.missions.length === 0 ? '掲載中の案件はありません' : null"
      @retry="list.run()"
    />

    <ul class="cards">
      <li v-for="m in list.data.value?.missions ?? []" :key="m.id" class="card">
        <img
          v-if="qrById[m.id]"
          class="card__qr"
          :src="qrById[m.id]"
          :alt="`${m.title} の到着確認 QR コード`"
          width="240"
          height="240"
        />
        <div class="card__text">
          <p class="card__when">
            {{ formatDay(m.startsAt) }} {{ formatTimeRange(m.startsAt, m.endsAt) }}
          </p>
          <h2 class="card__title">{{ m.title }}</h2>
          <p class="card__site">{{ m.companyName }}・{{ m.siteName }}</p>
          <p class="card__count">応募 {{ m.appliedCount }} 名 ／ 募集 {{ m.capacity }} 名</p>
          <p class="card__code-label">読み取れないときに伝えるコード</p>
          <p class="card__code">{{ m.checkinCode }}</p>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.page {
  max-width: 960px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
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

.top__print {
  min-height: 56px;
  padding: 0 var(--space-5);
  font-size: 1em;
  font-weight: 700;
  color: var(--accent-ink);
  background: var(--accent);
  border: 0;
  border-radius: 8px;
}

.lead {
  margin-top: var(--space-3);
  color: var(--text-dim);
}

.cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: var(--space-5);
}

.card {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-5);
  padding: var(--space-5);
  border: 2px solid var(--line-strong);
  border-radius: 8px;
  break-inside: avoid;
}

.card__qr {
  width: 240px;
  height: 240px;
  border: 1px solid var(--line);
}

.card__text {
  flex: 1;
  min-width: 260px;
}

.card__when {
  font-weight: 700;
}

.card__title {
  margin-top: var(--space-1);
  font-size: 1.35em;
  line-height: 1.4;
}

.card__site,
.card__count {
  color: var(--text-dim);
}

.card__code-label {
  margin-top: var(--space-4);
  font-size: 1em;
  color: var(--text-dim);
}

.card__code {
  font-family: var(--font-hud);
  font-size: 2.2em;
  font-weight: 700;
  letter-spacing: 0.2em;
}

@media print {
  .top__print {
    display: none;
  }
}
</style>
