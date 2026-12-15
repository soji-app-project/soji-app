<script setup lang="ts">
import { computed } from 'vue'
import type { MissionDto } from '@/contract/api'
import { distanceKm, type GeoPoint } from '@/domain/geo'
import { meetsRank, type Rank } from '@/domain/rank'
import { formatDay, formatTimeRange, formatUntil, formatYen, transportLabel } from '../lib/format'
import AppIcon from './AppIcon.vue'
import RankBadge from './RankBadge.vue'

const props = defineProps<{
  mission: MissionDto
  workerRank: Rank | null
  now: number
  // 現在地（分かっているときだけ距離を出す）
  here?: GeoPoint | null
  // 企業から自分にオファーが届いている案件か
  offered?: boolean
}>()

const locked = computed(
  () => props.workerRank !== null && !meetsRank(props.workerRank, props.mission.requiredRank),
)
const seatsLeft = computed(() => Math.max(0, props.mission.capacity - props.mission.appliedCount))
const distance = computed(() =>
  props.here ? `現在地から 約 ${distanceKm(props.here, props.mission).toFixed(1)} km` : null,
)
// 応募できるかどうかを 1 行で伝える
const availability = computed(() => {
  if (locked.value) return `ランク ${props.mission.requiredRank} 以上で解放`
  if (seatsLeft.value === 0) return '満員'
  return `残り ${seatsLeft.value} 枠`
})
const transport = computed(() => transportLabel(props.mission))
const open = computed(() => !locked.value && seatsLeft.value > 0)
// 枠の印は、数えられる人数のときだけ出す
const showPips = computed(() => !locked.value && props.mission.capacity <= 8)
</script>

<template>
  <RouterLink
    :to="{ name: 'mission', params: { id: mission.id } }"
    class="card plate"
    :class="{ 'card--closed plate--dim': !open }"
  >
    <div class="card__top">
      <RankBadge :rank="mission.requiredRank" />
    </div>
    <p v-if="offered" class="card__offer">あなたへのオファー</p>
    <h2 class="card__title">{{ mission.title }}</h2>
    <p class="card__company">{{ mission.companyName }}・{{ mission.siteName }}</p>

    <ul class="card__facts">
      <li>
        <AppIcon name="clock" />
        <span class="num">
          {{ formatDay(mission.startsAt) }} {{ formatTimeRange(mission.startsAt, mission.endsAt) }}
        </span>
        <span class="card__until">{{ formatUntil(mission.startsAt, now) }}</span>
      </li>
      <li>
        <AppIcon name="pin" />
        <span>{{ mission.nearestStation }}駅 徒歩 {{ mission.walkMinutes }} 分</span>
      </li>
      <li v-if="distance" class="card__distance">
        <AppIcon name="map" />
        <span>{{ distance }}</span>
      </li>
    </ul>

    <div class="card__bottom">
      <p class="card__availability">
        <!-- 枠の数だけ印を並べ、空いている枠を紺で示す -->
        <span v-if="showPips" class="card__pips" aria-hidden="true">
          <span
            v-for="n in mission.capacity"
            :key="n"
            class="card__pip"
            :class="{ 'card__pip--open': n <= seatsLeft }"
          />
        </span>
        <AppIcon v-else name="people" />
        <span>{{ availability }}</span>
      </p>
      <p class="card__money">
        <span class="card__reward num">{{ formatYen(mission.rewardYen) }}</span>
        <span v-if="transport" class="card__transport">＋ 交通費 {{ transport }}</span>
      </p>
    </div>
  </RouterLink>
</template>

<style scoped>
.card {
  display: block;
  padding: var(--space-4);
}

.card:hover {
  --plate-color: var(--line-strong);
}

.card__pips {
  display: inline-flex;
  gap: 3px;
}

.card__pip {
  width: 9px;
  height: 16px;
  background: var(--line);
  clip-path: polygon(3px 0, 100% 0, calc(100% - 3px) 100%, 0 100%);
}

.card__pip--open {
  background: var(--accent);
}

.card__top {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  /* 右上には、一覧の側が重ねるお気に入りのボタンが来る */
  min-height: 44px;
  padding-right: 148px;
}

.card__until {
  font-size: 13px;
  font-weight: 700;
  color: var(--accent);
}

.card__offer {
  display: inline-block;
  margin-top: var(--space-2);
  padding: 2px var(--space-2);
  /* 押せるものに見えないよう、塗らずに枠と太字で示す */
  border: 2px solid var(--accent);
  font-size: 13px;
  font-weight: 700;
  color: var(--accent);
}

.card__title {
  margin-top: var(--space-3);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.4;
}

.card__company {
  font-size: 14px;
  color: var(--text-dim);
}

.card__facts {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: var(--space-3);
  font-size: 14px;
  color: var(--text);
}

.card__facts li,
.card__availability {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.card__facts .icon,
.card__availability .icon {
  color: var(--text-dim);
}

.card__distance {
  font-weight: 700;
  color: var(--accent);
}

.card__bottom {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--line);
}

.card__availability {
  font-size: 14px;
  font-weight: 700;
  color: var(--accent);
}

.card__money {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-1);
}

.card__transport {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-dim);
}

.card__reward {
  font-size: 26px;
  font-weight: 800;
  line-height: 1;
  color: var(--reward);
}

/* 応募できない案件（ランク不足・満員）は灰色の面にして、応募できる案件と見分ける（面は .plate--dim） */
.card--closed .card__availability,
.card--closed .card__reward {
  color: var(--text-dim);
}
</style>
