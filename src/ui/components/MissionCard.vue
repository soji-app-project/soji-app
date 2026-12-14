<script setup lang="ts">
import { computed } from 'vue'
import type { MissionDto } from '@/contract/api'
import { meetsRank, type Rank } from '@/domain/rank'
import { formatDay, formatTimeRange, formatUntil, formatYen } from '../lib/format'
import RankBadge from './RankBadge.vue'

const props = defineProps<{ mission: MissionDto; workerRank: Rank | null; now: number }>()

const locked = computed(
  () => props.workerRank !== null && !meetsRank(props.workerRank, props.mission.requiredRank),
)
const seatsLeft = computed(() => Math.max(0, props.mission.capacity - props.mission.appliedCount))
</script>

<template>
  <RouterLink
    :to="{ name: 'mission', params: { id: mission.id } }"
    class="card"
    :class="{ 'card--locked': locked }"
  >
    <div class="card__top">
      <RankBadge :rank="mission.requiredRank" />
      <span class="card__place">
        {{ mission.area }}<span class="card__sep">/</span>{{ mission.nearestStation }}駅 徒歩
        {{ mission.walkMinutes }} 分
      </span>
      <span class="card__until">{{ formatUntil(mission.startsAt, now) }}</span>
    </div>
    <h2 class="card__title">{{ mission.title }}</h2>
    <p class="card__company">{{ mission.companyName }}・{{ mission.siteName }}</p>
    <div class="card__bottom">
      <div class="card__when">
        <span>{{ formatDay(mission.startsAt) }}</span>
        <span class="hud">{{ formatTimeRange(mission.startsAt, mission.endsAt) }}</span>
      </div>
      <div class="card__reward">{{ formatYen(mission.rewardYen) }}</div>
    </div>
    <p v-if="locked" class="card__note card__note--locked">
      ランク {{ mission.requiredRank }} 以上で解放
    </p>
    <p v-else-if="seatsLeft === 0" class="card__note card__note--locked">満員</p>
    <p v-else class="card__note">残り {{ seatsLeft }} 枠</p>
  </RouterLink>
</template>

<style scoped>
.card {
  display: block;
  padding: var(--space-4);
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-left: 3px solid var(--accent);
  border-radius: var(--radius);
  transition: border-color 0.12s ease;
}

.card:hover {
  border-color: var(--line-strong);
  border-left-color: var(--accent);
}

.card--locked {
  border-left-color: var(--line-strong);
}

.card--locked .card__title,
.card--locked .card__reward {
  color: var(--text-dim);
}

.card__top {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-size: 13px;
  color: var(--text-dim);
}

.card__place {
  flex: 1;
  min-width: 0;
}

.card__sep {
  margin: 0 6px;
  color: var(--line-strong);
}

.card__until {
  flex-shrink: 0;
  font-size: 12px;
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
  margin-top: 2px;
  font-size: 13px;
  color: var(--text-dim);
}

.card__bottom {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px dashed var(--line);
}

.card__when {
  display: flex;
  flex-direction: column;
  font-size: 13px;
  color: var(--text-dim);
}

.card__when .hud {
  font-size: 15px;
  color: var(--text);
  letter-spacing: 0.04em;
}

.card__reward {
  font-family: var(--font-hud);
  font-size: 26px;
  font-weight: 700;
  line-height: 1;
  color: var(--reward);
}

.card__note {
  margin-top: var(--space-2);
  font-size: 12px;
  color: var(--ok);
}

.card__note--locked {
  color: var(--text-dim);
}
</style>
