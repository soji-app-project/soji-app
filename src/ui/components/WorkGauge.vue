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

    <p class="gauge__label">予定の時間</p>
    <div
      class="gauge__bar"
      role="progressbar"
      aria-label="予定の時間のうち過ぎた割合"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(ratio * 100)"
    >
      <div class="gauge__fill" :style="{ width: `${ratio * 100}%` }" />
    </div>
    <div class="gauge__ends num" aria-hidden="true">
      <span>{{ formatTime(mission.startsAt) }}</span>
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
  margin-bottom: 4px;
  font-size: 13px;
  color: var(--text-dim);
}

.gauge__bar {
  height: 10px;
  overflow: hidden;
  background: var(--bg-inset);
  border-radius: 5px;
}

.gauge__fill {
  height: 100%;
  background: var(--accent);
  transition: width var(--dur-state) linear;
}

.gauge__ends {
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
  font-size: 13px;
  color: var(--text-dim);
}

.gauge__reads {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.gauge__read dt {
  font-size: 13px;
  color: var(--text-dim);
}

.gauge__read dd {
  font-size: 16px;
  font-weight: 700;
  white-space: nowrap;
}

.gauge__note {
  margin-top: var(--space-2);
  font-size: 13px;
  color: var(--text-dim);
}
</style>
