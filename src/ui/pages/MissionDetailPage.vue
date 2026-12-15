<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { ApplyErrorCode } from '@/contract/api'
import { api } from '../api/client'
import FavoriteButton from '../components/FavoriteButton.vue'
import HudPanel from '../components/HudPanel.vue'
import NextLink from '../components/NextLink.vue'
import PageHeader from '../components/PageHeader.vue'
import PrimaryButton from '../components/PrimaryButton.vue'
import RankBadge from '../components/RankBadge.vue'
import RankScale from '../components/RankScale.vue'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/use-async'
import {
  placeUrl,
  formatDay,
  formatTime,
  formatTimeRange,
  formatYen,
  transportLabel,
} from '../lib/format'
import { messageFor } from '../lib/messages'

const props = defineProps<{ id: string }>()

const detail = useAsync(() => api.missionDetail(props.id))
const applying = ref(false)
const applyError = ref<string | null>(null)
// いま出撃登録したときだけ、結果の枠を動きつきで出す
const justApplied = ref(false)

const BLOCKED_LABEL: Record<ApplyErrorCode, string> = {
  CLOSED: '受付は終了しました',
  ALREADY_APPLIED: '出撃登録済み',
  WITHDRAWN: '取り消したミッションです',
  TIME_OVERLAP: '時間が重なるため出撃できません',
  RANK_TOO_LOW: 'ランクが足りないため出撃できません',
  FULL: '満員のため出撃できません',
}

const mission = computed(() => detail.data.value?.mission ?? null)
const myStatus = computed(() => detail.data.value?.myAssignment?.status ?? null)
const blockedLabel = computed(() => {
  const blockedBy = detail.data.value?.blockedBy
  return blockedBy ? BLOCKED_LABEL[blockedBy] : null
})
const transport = computed(() => (mission.value ? transportLabel(mission.value) : null))
const seatsLeft = computed(() =>
  mission.value ? Math.max(0, mission.value.capacity - mission.value.appliedCount) : 0,
)

async function apply(): Promise<void> {
  applying.value = true
  applyError.value = null
  try {
    await api.apply(props.id, mission.value?.revision ?? 0)
    justApplied.value = true
  } catch (e) {
    applyError.value = messageFor(e)
  }
  // 成功でも失敗でも最新の状態を取り直す（満員・応募済みを画面に反映するため）
  // 取り直しが終わるまでボタンを押せないままにする
  await detail.run()
  applying.value = false
  // 結果の枠は画面の上にあるので、見える位置へ戻す
  if (justApplied.value) window.scrollTo({ top: 0 })
}

onMounted(() => void detail.run())
</script>

<template>
  <PageHeader title="ミッション詳細" back />

  <StateBlock
    :loading="detail.loading.value && !mission"
    :error="mission ? null : detail.error.value"
    @retry="detail.run()"
  />

  <template v-if="mission">
    <!-- 応募後は、結果と次の操作を最初に見せる -->
    <HudPanel v-if="myStatus" tone="accent" class="result" :class="{ enter: justApplied }">
      <template v-if="myStatus === 'applied'">
        <p class="launch__done">出撃登録が完了しました</p>
        <dl class="result__facts">
          <div>
            <dt>集合</dt>
            <dd>
              {{ formatDay(mission.startsAt) }}
              <span class="num">{{ formatTime(mission.startsAt) }}</span>
            </dd>
          </div>
          <div>
            <dt>場所</dt>
            <dd>{{ mission.nearestStation }} 徒歩 {{ mission.walkMinutes }} 分</dd>
          </div>
        </dl>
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
    <HudPanel>
      <div class="brief__top">
        <RankBadge :rank="mission.requiredRank" />
        <span class="brief__rank">以上で出撃可</span>
        <FavoriteButton
          class="brief__fav"
          compact
          :mission-id="mission.id"
          :favorite="detail.data.value?.favorite ?? false"
        />
      </div>
      <h2 class="brief__title">{{ mission.title }}</h2>
      <p class="brief__company">{{ mission.companyName }}・{{ mission.siteName }}</p>
      <div class="brief__reward">
        <span class="brief__reward-label">報酬</span>
        <span class="brief__reward-value">{{ formatYen(mission.rewardYen) }}</span>
      </div>
      <p v-if="transport" class="brief__transport">
        ＋ 交通費 {{ transport }}
        <span class="brief__transport-note">
          {{
            mission.transportKind === 'flat'
              ? '報酬とは別に支払われます'
              : '退勤のときに往復の額を入力します'
          }}
        </span>
      </p>
    </HudPanel>

    <dl class="facts">
      <div class="facts__row">
        <dt>日時</dt>
        <dd>
          {{ formatDay(mission.startsAt) }}
          <span class="num facts__time">{{
            formatTimeRange(mission.startsAt, mission.endsAt)
          }}</span>
        </dd>
      </div>
      <div class="facts__row">
        <dt>場所</dt>
        <dd>
          <span v-if="mission.address" class="facts__address">{{ mission.address }}</span>
          <span class="facts__access"
            >{{ mission.area }}（{{ mission.nearestStation }}駅 徒歩
            {{ mission.walkMinutes }} 分）</span
          >
          <a class="facts__map" :href="placeUrl(mission)" target="_blank" rel="noopener">
            Google マップで場所を見る
          </a>
        </dd>
      </div>
      <div class="facts__row">
        <dt>募集</dt>
        <dd>{{ mission.capacity }} 名（残り {{ seatsLeft }} 枠）</dd>
      </div>
      <div v-if="detail.data.value" class="facts__row">
        <dt>ランク</dt>
        <dd class="rankrow">
          <RankScale :own="detail.data.value.workerRank" :required="mission.requiredRank" />
        </dd>
      </div>
      <div class="facts__row facts__row--block">
        <dt>作業内容</dt>
        <dd>{{ mission.description }}</dd>
      </div>
    </dl>

    <section v-if="mission.checklist.length + mission.photoSpots.length > 0" class="duty">
      <h2 class="duty__title">当日に報告すること</h2>
      <template v-if="mission.photoSpots.length > 0">
        <p class="duty__lead">作業の前と後に、次の場所の写真を撮ります。</p>
        <ul class="duty__list">
          <li v-for="spot in mission.photoSpots" :key="spot">{{ spot }}</li>
        </ul>
      </template>
      <template v-if="mission.checklist.length > 0">
        <p class="duty__lead">終わったら、次の項目にチェックを入れます。</p>
        <ul class="duty__list">
          <li v-for="item in mission.checklist" :key="item">{{ item }}</li>
        </ul>
      </template>
    </section>

    <div class="launch">
      <template v-if="!myStatus">
        <p v-if="applyError" class="launch__error" role="alert">{{ applyError }}</p>
        <!-- 出撃できないときは、押せないボタンを置かず、理由と次にできることを出す -->
        <template v-if="blockedLabel">
          <div class="launch__blocked">
            <p class="launch__blocked-title">{{ blockedLabel }}</p>
            <p v-if="detail.data.value?.blockedBy === 'TIME_OVERLAP'">
              出撃予定の別のミッションと時間が重なっています。先にそちらを取り消すと出撃できます。
            </p>
            <p v-if="detail.data.value?.blockedBy === 'RANK_TOO_LOW'">
              あなたのランクは {{ detail.data.value.workerRank }} です。ランク
              {{ mission.requiredRank }} 以上で出撃できます。
            </p>
          </div>
          <NextLink to="/" class="launch__link">ほかのミッションを探す</NextLink>
        </template>
        <PrimaryButton v-else :busy="applying" @click="apply">出撃する</PrimaryButton>
      </template>
    </div>
  </template>
</template>

<style scoped>
.duty {
  margin-top: var(--space-4);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--line);
}

.duty__title {
  font-size: 15px;
  font-weight: 700;
}

.duty__lead {
  margin-top: var(--space-2);
  font-size: 14px;
  color: var(--text-dim);
}

.duty__list {
  margin-top: var(--space-1);
  padding-left: 1.2em;
  font-size: 15px;
  line-height: 1.7;
  list-style: square;
}

.brief__transport {
  margin-top: var(--space-1);
  font-size: 14px;
  font-weight: 700;
  color: var(--text-dim);
  text-align: right;
}

.brief__transport-note {
  display: block;
  font-size: 13px;
  font-weight: 400;
}

.brief__fav {
  margin-left: auto;
}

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
  border-top: 1px solid var(--line);
}

.brief__reward-label {
  font-size: 11px;
  color: var(--text-dim);
}

.brief__reward-value {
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

.facts__address,
.facts__access {
  display: block;
}

.facts__map {
  display: flex;
  width: fit-content;
  align-items: center;
  min-height: var(--tap-min);
  color: var(--accent);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.facts__time {
  margin-left: var(--space-2);
}

.launch {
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

.result {
  margin-bottom: var(--space-4);
}

.result__facts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
  margin: var(--space-2) 0;
}

.result__facts dt {
  font-size: 13px;
  color: var(--text-dim);
}

.result__facts dd {
  font-size: 16px;
  font-weight: 700;
}

.rankrow {
  padding: var(--space-3) 0 var(--space-2);
}

.launch__blocked {
  padding: var(--space-3) var(--space-4);
  font-size: 14px;
  background: var(--bg-inset);
  border-radius: var(--radius);
}

.launch__blocked-title {
  font-size: 16px;
  font-weight: 700;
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
