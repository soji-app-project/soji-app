<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { api } from '../api/client'
import MissionCard from '../components/MissionCard.vue'
import PageHeader from '../components/PageHeader.vue'
import RankBadge from '../components/RankBadge.vue'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/use-async'
import { useNow } from '../composables/use-now'

const filter = reactive({ area: '', minRewardYen: '', maxWalkMinutes: '', onlyApplicable: false })
const knownAreas = ref<string[]>([])
const now = useNow(30_000)

const me = useAsync(() => api.me())
const search = useAsync(() =>
  api.searchMissions({
    area: filter.area || undefined,
    minRewardYen: filter.minRewardYen ? Number(filter.minRewardYen) : undefined,
    maxWalkMinutes: filter.maxWalkMinutes ? Number(filter.maxWalkMinutes) : undefined,
    onlyApplicable: filter.onlyApplicable ? 'true' : undefined,
  }),
)

const missions = computed(() => search.data.value?.missions ?? [])
const filtering = computed(
  () =>
    filter.area !== '' ||
    filter.minRewardYen !== '' ||
    filter.maxWalkMinutes !== '' ||
    filter.onlyApplicable,
)

// エリアの選択肢は、これまでに見えた案件のエリアを足し合わせて作る
watch(missions, (list) => {
  knownAreas.value = [...new Set([...knownAreas.value, ...list.map((m) => m.area)])].sort()
})
watch(filter, () => void search.run())

function reset(): void {
  Object.assign(filter, { area: '', minRewardYen: '', maxWalkMinutes: '', onlyApplicable: false })
}

onMounted(() => {
  void me.run()
  void search.run()
})
</script>

<template>
  <PageHeader code="Mission scan" title="ミッションを探す">
    <RankBadge v-if="me.data.value" :rank="me.data.value.rank" />
  </PageHeader>

  <form class="filter" aria-label="絞り込み" @submit.prevent>
    <label class="filter__field">
      <span class="filter__label">エリア</span>
      <select v-model="filter.area" class="filter__select">
        <option value="">すべて</option>
        <option v-for="area in knownAreas" :key="area" :value="area">{{ area }}</option>
      </select>
    </label>
    <label class="filter__field">
      <span class="filter__label">報酬</span>
      <select v-model="filter.minRewardYen" class="filter__select">
        <option value="">指定なし</option>
        <option value="5000">5,000 円〜</option>
        <option value="8000">8,000 円〜</option>
        <option value="12000">12,000 円〜</option>
      </select>
    </label>
    <label class="filter__field">
      <span class="filter__label">駅から</span>
      <select v-model="filter.maxWalkMinutes" class="filter__select">
        <option value="">指定なし</option>
        <option value="5">徒歩 5 分以内</option>
        <option value="10">徒歩 10 分以内</option>
      </select>
    </label>
    <label class="filter__toggle">
      <input v-model="filter.onlyApplicable" type="checkbox" class="filter__check" />
      <span>今のランクで出撃できるものだけ</span>
    </label>
  </form>

  <p v-if="!search.loading.value && !search.error.value" class="count" aria-live="polite">
    <span class="count__num">{{ missions.length }}</span> 件{{ filtering ? '（絞り込み中）' : '' }}
  </p>

  <StateBlock
    :loading="search.loading.value && missions.length === 0"
    :error="search.error.value"
    :empty="
      missions.length === 0
        ? filtering
          ? '条件に合うミッションがありません'
          : '募集中のミッションはまだありません'
        : null
    "
    @retry="search.run()"
  >
    <button v-if="filtering" type="button" class="reset" @click="reset">条件をリセット</button>
  </StateBlock>

  <ul v-if="!search.error.value" class="list">
    <li v-for="mission in missions" :key="mission.id">
      <MissionCard :mission="mission" :worker-rank="me.data.value?.rank ?? null" :now="now" />
    </li>
  </ul>
</template>

<style scoped>
.filter {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  padding: var(--space-3);
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

.filter__field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.filter__label {
  font-size: 13px;
  color: var(--text-dim);
}

.filter__select {
  width: 100%;
  height: var(--tap-min);
  padding: 0 var(--space-2);
  font-size: 14px;
  color: var(--text);
  background: var(--bg-inset);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
}

.filter__toggle {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--tap-min);
  font-size: 14px;
}

.filter__check {
  appearance: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  margin: 0;
  background: var(--bg-inset);
  border: 2px solid var(--accent);
  border-radius: var(--radius);
}

.filter__check:checked {
  background: var(--accent);
}

.filter__check:checked::after {
  content: '';
  width: 12px;
  height: 7px;
  margin-top: -3px;
  border-left: 3px solid var(--accent-ink);
  border-bottom: 3px solid var(--accent-ink);
  transform: rotate(-45deg);
}

.count {
  margin: var(--space-4) 0 var(--space-2);
  font-size: 14px;
  color: var(--text-dim);
}

.count__num {
  font-family: var(--font-hud);
  font-size: 18px;
  font-weight: 700;
  color: var(--accent);
}

.list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.reset {
  min-height: var(--tap-min);
  padding: 0 var(--space-5);
  color: var(--accent);
  background: transparent;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
}
</style>
