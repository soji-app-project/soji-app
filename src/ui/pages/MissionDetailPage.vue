<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { ApplyErrorCode } from '@/contract/api'
import { api } from '../api/client'
import HudPanel from '../components/HudPanel.vue'
import NextLink from '../components/NextLink.vue'
import PageHeader from '../components/PageHeader.vue'
import PrimaryButton from '../components/PrimaryButton.vue'
import RankBadge from '../components/RankBadge.vue'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/use-async'
import { directionsUrl, formatDay, formatTimeRange, formatYen } from '../lib/format'
import { messageFor } from '../lib/messages'

const props = defineProps<{ id: string }>()

const detail = useAsync(() => api.missionDetail(props.id))
const applying = ref(false)
const applyError = ref<string | null>(null)

const BLOCKED_LABEL: Record<ApplyErrorCode, string> = {
  CLOSED: '受付は終了しました',
  ALREADY_APPLIED: '出撃登録済み',
  WITHDRAWN: '取り消したミッションです',
  TIME_OVERLAP: '時間が重なっています',
  RANK_TOO_LOW: 'ランクが足りません',
  FULL: '満員です',
}

const mission = computed(() => detail.data.value?.mission ?? null)
const myStatus = computed(() => detail.data.value?.myAssignment?.status ?? null)
const blockedLabel = computed(() => {
  const blockedBy = detail.data.value?.blockedBy
  return blockedBy ? BLOCKED_LABEL[blockedBy] : null
})
const seatsLeft = computed(() =>
  mission.value ? Math.max(0, mission.value.capacity - mission.value.appliedCount) : 0,
)

async function apply(): Promise<void> {
  applying.value = true
  applyError.value = null
  try {
    await api.apply(props.id)
  } catch (e) {
    applyError.value = messageFor(e)
  }
  // 成功でも失敗でも最新の状態を取り直す（満員・応募済みを画面に反映するため）
  // 取り直しが終わるまでボタンを押せないままにする
  await detail.run()
  applying.value = false
}

onMounted(() => void detail.run())
</script>

<template>
  <PageHeader code="Mission brief" title="ミッション詳細" back />

  <StateBlock
    :loading="detail.loading.value && !mission"
    :error="mission ? null : detail.error.value"
    @retry="detail.run()"
  />

  <template v-if="mission">
    <HudPanel tone="accent">
      <div class="brief__top">
        <RankBadge :rank="mission.requiredRank" />
        <span class="brief__rank">ランク {{ mission.requiredRank }} 以上</span>
      </div>
      <h2 class="brief__title">{{ mission.title }}</h2>
      <p class="brief__company">{{ mission.companyName }}・{{ mission.siteName }}</p>
      <div class="brief__reward">
        <span class="hud brief__reward-label">Reward</span>
        <span class="brief__reward-value">{{ formatYen(mission.rewardYen) }}</span>
      </div>
    </HudPanel>

    <dl class="facts">
      <div class="facts__row">
        <dt>日時</dt>
        <dd>
          {{ formatDay(mission.startsAt) }}
          <span class="hud facts__time">{{
            formatTimeRange(mission.startsAt, mission.endsAt)
          }}</span>
        </dd>
      </div>
      <div class="facts__row">
        <dt>場所</dt>
        <dd>
          {{ mission.area }}（{{ mission.nearestStation }}駅 徒歩 {{ mission.walkMinutes }} 分）
        </dd>
      </div>
      <div class="facts__row">
        <dt>募集</dt>
        <dd>{{ mission.capacity }} 名（残り {{ seatsLeft }} 枠）</dd>
      </div>
      <div class="facts__row">
        <dt>道順</dt>
        <dd>
          <a class="facts__map" :href="directionsUrl(mission)" target="_blank" rel="noopener">
            Google マップで道順を見る
          </a>
        </dd>
      </div>
      <div class="facts__row facts__row--block">
        <dt>作業内容</dt>
        <dd>{{ mission.description }}</dd>
      </div>
    </dl>

    <div class="launch">
      <HudPanel v-if="myStatus" tone="accent">
        <template v-if="myStatus === 'applied'">
          <p class="launch__done">出撃登録が完了しました</p>
          <p class="launch__hint">当日は現場の QR を読み取ると作業を開始できます。</p>
        </template>
        <p v-else-if="myStatus === 'cancelled'" class="launch__hint">
          このミッションは取り消し済みです。応募し直すことはできません。
        </p>
        <p v-else-if="myStatus === 'no_show'" class="launch__hint">
          このミッションは到着の記録が無いまま終了しました。
        </p>
        <p v-else class="launch__done">このミッションには出撃済みです</p>
        <NextLink to="/sorties" class="launch__link">ミッション一覧で確認する</NextLink>
      </HudPanel>
      <template v-else>
        <p v-if="applyError" class="launch__error" role="alert">{{ applyError }}</p>
        <p v-if="detail.data.value?.blockedBy === 'TIME_OVERLAP'" class="launch__reason">
          出撃予定の別のミッションと時間が重なっています。先にそちらを取り消すと出撃できます
        </p>
        <p v-if="detail.data.value?.blockedBy === 'RANK_TOO_LOW'" class="launch__reason">
          あなたのランクは {{ detail.data.value.workerRank }} です。ランク
          {{ mission.requiredRank }} 以上で出撃できます
        </p>
        <PrimaryButton
          :disabled="blockedLabel !== null"
          :busy="applying"
          :sub="blockedLabel ? undefined : 'Tap to launch'"
          @click="apply"
        >
          {{ blockedLabel ?? '出撃する' }}
        </PrimaryButton>
        <NextLink v-if="blockedLabel" to="/" class="launch__link">ほかのミッションを探す</NextLink>
      </template>
    </div>
  </template>
</template>

<style scoped>
.brief__top {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.brief__rank {
  font-size: 13px;
  color: var(--text-dim);
}

.brief__title {
  margin-top: var(--space-3);
  font-size: 21px;
  font-weight: 800;
  line-height: 1.4;
}

.brief__company {
  margin-top: var(--space-1);
  font-size: 14px;
  color: var(--text-dim);
}

.brief__reward {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px dashed var(--line-strong);
}

.brief__reward-label {
  font-size: 11px;
  color: var(--text-dim);
}

.brief__reward-value {
  font-family: var(--font-hud);
  font-size: 38px;
  font-weight: 700;
  line-height: 1;
  color: var(--reward);
}

.facts {
  margin-top: var(--space-4);
  border-top: 1px solid var(--line);
}

.facts__row {
  display: grid;
  grid-template-columns: 5em 1fr;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  font-size: 15px;
  border-bottom: 1px solid var(--line);
}

.facts__row dt {
  align-self: center;
  font-size: 13px;
  color: var(--text-dim);
}

.facts__row--block {
  grid-template-columns: 1fr;
  gap: var(--space-1);
}

.facts__map {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap-min);
  color: var(--accent);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.facts__time {
  margin-left: var(--space-2);
  letter-spacing: 0.04em;
}

.launch {
  position: sticky;
  /* 下に固定した枠が本文の文字を行の途中で隠さないよう、上をぼかして重ねる */
  padding-top: var(--space-5);
  background: linear-gradient(to bottom, transparent, var(--bg) var(--space-5));
  bottom: calc(var(--nav-height) + var(--space-3) + env(safe-area-inset-bottom));
  margin-top: var(--space-5);
}

.launch__done {
  font-size: 17px;
  font-weight: 800;
  color: var(--ok);
}

.launch__hint {
  margin-top: var(--space-1);
  font-size: 14px;
  color: var(--text-dim);
}

.launch__link {
  width: 100%;
  margin-top: var(--space-3);
}

.launch__reason {
  margin: var(--space-3) 0;
  font-size: 14px;
  color: var(--text);
}

.launch__error {
  margin-bottom: var(--space-2);
  padding: var(--space-2) var(--space-3);
  font-size: 14px;
  color: var(--warn);
  background: var(--bg-raised);
  border: 1px solid var(--warn);
  border-radius: var(--radius);
}
</style>
