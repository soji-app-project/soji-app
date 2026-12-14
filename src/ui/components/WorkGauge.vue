<script setup lang="ts">
// 作業中の計器。予定の時間のどこにいるか、経過・残り・ここまでの額を出す
// 平常時は色を使わず、予定の終了を過ぎたときだけ注意の色を出す
import { computed } from 'vue'
import type { MissionDto } from '@/contract/api'
import { partialPayYen } from '@/domain/assignment'
import { formatDuration, formatTime, formatYen } from '../lib/format'

const props = defineProps<{ mission: MissionDto; checkedInAt: number; now: number }>()

const phase = computed(() =>
  props.now < props.mission.startsAt ? 'before' : props.now > props.mission.endsAt ? 'over' : 'on',
)
const ratio = computed(() => {
  const span = props.mission.endsAt - props.mission.startsAt
  if (span <= 0) return 0
  return Math.min(1, Math.max(0, (props.now - props.mission.startsAt) / span))
})
const elapsedMs = computed(() =>
  Math.max(
    0,
    Math.min(props.now, props.mission.endsAt) - Math.max(props.checkedInAt, props.mission.startsAt),
  ),
)
const remainingMs = computed(() => Math.max(0, props.mission.endsAt - props.now))
const earnedYen = computed(() => partialPayYen(props.mission, props.checkedInAt, props.now))
</script>

<template>
  <div class="gauge">
    <p v-if="phase === 'before'" class="gauge__state">
      開始まで あと {{ formatDuration(mission.startsAt - now) }}（到着済み）
    </p>
    <p v-else-if="phase === 'over'" class="gauge__state gauge__state--warn" role="status">
      予定の終了時刻（{{ formatTime(mission.endsAt) }}）を過ぎています
    </p>

    <div v-if="phase === 'on'" class="gauge__now num" aria-hidden="true">
      <span class="gauge__now-tag" :style="{ left: `clamp(2.7em, ${ratio * 100}%, 100% - 2.7em)` }">
        いま {{ formatTime(now) }}
      </span>
    </div>
    <div
      class="gauge__bar"
      role="progressbar"
      aria-label="予定の時間のうち過ぎた割合"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(ratio * 100)"
    >
      <div
        class="gauge__fill"
        :class="{ 'gauge__fill--live': phase === 'on' }"
        :style="{ width: `${ratio * 100}%` }"
      />
    </div>
    <div class="gauge__ends num" aria-hidden="true">
      <span>{{ formatTime(mission.startsAt) }}</span>
      <span class="gauge__label">予定の時間</span>
      <span>{{ formatTime(mission.endsAt) }}</span>
    </div>

    <dl class="gauge__reads">
      <div class="gauge__read">
        <dt>働いた時間</dt>
        <dd class="num">{{ formatDuration(elapsedMs) }}</dd>
      </div>
      <div class="gauge__read">
        <dt>終了まで</dt>
        <dd class="num">{{ formatDuration(remainingMs) }}</dd>
      </div>
      <div class="gauge__read">
        <dt>いま退勤すると</dt>
        <dd class="num">約 {{ formatYen(earnedYen) }}</dd>
      </div>
    </dl>
    <p class="gauge__note">
      やり切って退勤すると、報酬は全額の {{ formatYen(mission.rewardYen) }} です。
    </p>
  </div>
</template>

<style scoped>
.gauge {
  margin-bottom: var(--space-4);
}

.gauge__state {
  margin-bottom: var(--space-2);
  font-size: 14px;
  font-weight: 700;
}

.gauge__state--warn {
  color: var(--warn);
}

.gauge__label {
  font-size: 12px;
}

/* 「いま」の札は、帯の現在地の真上に出す（端では枠からはみ出さない位置で止める） */
.gauge__now {
  position: relative;
  height: 22px;
}

.gauge__now-tag {
  position: absolute;
  bottom: 2px;
  padding: 0 6px;
  font-size: 12px;
  font-weight: 700;
  line-height: 18px;
  color: var(--accent-ink);
  white-space: nowrap;
  background: var(--accent);
  transform: translateX(-50%);
}

/* 帯: 10 等分の目盛りで切った平行四辺形。進んだぶんを紺、いまの位置を水色で示す */
.gauge__bar {
  position: relative;
  height: 14px;
  background: var(--bg-inset);
  clip-path: polygon(7px 0, 100% 0, calc(100% - 7px) 100%, 0 100%);
}

.gauge__bar::after {
  position: absolute;
  inset: 0;
  content: '';
  background: linear-gradient(90deg, transparent calc(100% - 2px), var(--bg) 0) 0 0 / 10% 100%;
}

.gauge__fill {
  height: 100%;
  background: var(--accent);
  transition: width var(--dur-state) linear;
}

.gauge__fill--live {
  min-width: 8px;
  border-right: 8px solid var(--signal);
}

.gauge__ends {
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
  font-size: 13px;
  color: var(--text-dim);
}

/* 読み値: 縦の線で区切って計器の列にする */
.gauge__reads {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.gauge__read {
  padding-left: var(--space-2);
  border-left: 2px solid var(--line-strong);
}

.gauge__read dt {
  font-size: 12px;
  color: var(--text-dim);
  white-space: nowrap;
}

.gauge__read dd {
  font-size: 16px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--accent);
  white-space: nowrap;
}

.gauge__note {
  margin-top: var(--space-2);
  font-size: 13px;
  color: var(--text-dim);
}
</style>
