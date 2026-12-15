<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { GeoBounds, GeoPoint } from '@/domain/geo'
import { meetsRank } from '@/domain/rank'
import { api } from '../api/client'
import AppIcon from '../components/AppIcon.vue'
import ChoiceSheet from '../components/ChoiceSheet.vue'
import FavoriteButton from '../components/FavoriteButton.vue'
import MissionCard from '../components/MissionCard.vue'
import PageHeader from '../components/PageHeader.vue'
import PrimaryButton from '../components/PrimaryButton.vue'
import RankBadge from '../components/RankBadge.vue'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/use-async'
import { useNow } from '../composables/use-now'

// 地図は大きいので、地図を開いたときにだけ読み込む
const mapFailed = ref(false)
const MissionMap = defineAsyncComponent({
  loader: () => import('../components/MissionMap.vue'),
  onError: (_error, _retry, fail) => {
    mapFailed.value = true
    fail()
  },
})

// 範囲の絞り方: なし / 現在地から半径 km / 地図の表示範囲
type Range = '' | 'near1' | 'near3' | 'near5' | 'map'
const RADIUS_KM: Record<string, number> = { near1: 1, near3: 3, near5: 5 }

const filter = reactive({
  keyword: '',
  onlyFavorites: false,
  minRewardYen: '',
  maxWalkMinutes: '',
  onlyApplicable: false,
  range: '' as Range,
})
// 入力のたびに検索しないよう、打ち終わってから少し待って検索語を確定する
const keywordInput = ref('')
let keywordTimer: ReturnType<typeof setTimeout> | undefined
watch(keywordInput, (value) => {
  clearTimeout(keywordTimer)
  keywordTimer = setTimeout(() => (filter.keyword = value.trim()), 350)
})
const now = useNow(30_000)
const router = useRouter()

const showMap = ref(false)
const showFilter = ref(false)
const here = ref<GeoPoint | null>(null)
const locating = ref(false)
const locationError = ref<string | null>(null)
// 絞り込みに使っている地図の範囲と、地図がいま表示している範囲
const appliedBounds = ref<GeoBounds | null>(null)
const currentBounds = ref<GeoBounds | null>(null)

const me = useAsync(() => api.me())
const search = useAsync(() => {
  const radiusKm = RADIUS_KM[filter.range]
  const b = filter.range === 'map' ? appliedBounds.value : null
  return api.searchMissions({
    keyword: filter.keyword || undefined,
    onlyFavorites: filter.onlyFavorites ? 'true' : undefined,
    minRewardYen: filter.minRewardYen ? Number(filter.minRewardYen) : undefined,
    maxWalkMinutes: filter.maxWalkMinutes ? Number(filter.maxWalkMinutes) : undefined,
    onlyApplicable: filter.onlyApplicable ? 'true' : undefined,
    bbox: b ? [b.west, b.south, b.east, b.north].map((n) => n.toFixed(5)).join(',') : undefined,
    near: radiusKm && here.value ? `${here.value.lat},${here.value.lng}` : undefined,
    radiusKm: radiusKm && here.value ? radiusKm : undefined,
  })
})

const offeredIds = computed(() => new Set(search.data.value?.offeredIds ?? []))
const missions = computed(() => search.data.value?.missions ?? [])
// お気に入りの印は、押した結果をすぐ見せるため画面の側でも持つ
const favoriteIds = ref(new Set<string>())
watch(
  () => search.data.value,
  (data) => (favoriteIds.value = new Set(data?.favoriteIds ?? [])),
)
function onFavorite(id: string, favorite: boolean): void {
  if (favorite) favoriteIds.value.add(id)
  else favoriteIds.value.delete(id)
  // お気に入りだけを見ているときに外したら、一覧からも消す
  if (filter.onlyFavorites && !favorite) void search.run()
}
const lockedIds = computed(() => {
  const rank = me.data.value?.rank
  return rank ? missions.value.filter((m) => !meetsRank(rank, m.requiredRank)).map((m) => m.id) : []
})
// 効いている条件の数（ボタンに出す）
const activeCount = computed(
  () =>
    [filter.minRewardYen, filter.maxWalkMinutes, filter.range].filter((v) => v !== '').length +
    (filter.onlyApplicable ? 1 : 0) +
    (filter.onlyFavorites ? 1 : 0),
)
const filtering = computed(
  () =>
    filter.keyword !== '' ||
    filter.onlyFavorites ||
    filter.minRewardYen !== '' ||
    filter.maxWalkMinutes !== '' ||
    filter.onlyApplicable ||
    filter.range !== '',
)

function locate(): Promise<GeoPoint | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    )
  })
}

// 範囲の選び方が変わったら、要るもの（現在地・地図）をそろえてから検索する
watch(
  () => filter.range,
  async (range) => {
    locationError.value = null
    if (range in RADIUS_KM) {
      // 移動しているかもしれないので、選ぶたびに現在地を取り直す
      locating.value = true
      here.value = await locate()
      locating.value = false
      if (!here.value) {
        locationError.value =
          '現在地を取得できませんでした。端末の設定で位置情報を許可するか、地図から範囲を選んでください'
        filter.range = ''
        return
      }
    }
    if (range === 'map') {
      showMap.value = true
      // 地図がまだ出ていなければ、表示範囲が届いたとき（onMapMoved）に絞り込む
      appliedBounds.value ??= currentBounds.value
    } else appliedBounds.value = null
    void search.run()
  },
)
watch(
  () => [
    filter.keyword,
    filter.onlyFavorites,
    filter.minRewardYen,
    filter.maxWalkMinutes,
    filter.onlyApplicable,
  ],
  () => void search.run(),
)

function onMapMoved(bounds: GeoBounds): void {
  currentBounds.value = bounds
  if (filter.range === 'map' && !appliedBounds.value) {
    appliedBounds.value = bounds
    void search.run()
  }
}

// 「この範囲で探す」: 地図がいま表示している範囲で絞り込む
function searchThisArea(): void {
  if (!currentBounds.value) return
  appliedBounds.value = currentBounds.value
  if (filter.range === 'map') void search.run()
  else filter.range = 'map'
}

// 案件が複数ある場所の札を押したら、その場所の案件だけに絞って一覧を見せる
const listTop = ref<HTMLElement | null>(null)
function searchAtPlace(point: GeoPoint): void {
  const d = 0.0003
  appliedBounds.value = {
    west: point.lng - d,
    south: point.lat - d,
    east: point.lng + d,
    north: point.lat + d,
  }
  if (filter.range === 'map') void search.run()
  else filter.range = 'map'
  listTop.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function reset(): void {
  appliedBounds.value = null
  keywordInput.value = ''
  Object.assign(filter, {
    keyword: '',
    onlyFavorites: false,
    minRewardYen: '',
    maxWalkMinutes: '',
    onlyApplicable: false,
    range: '',
  })
}

onMounted(() => {
  void me.run()
  void search.run()
})
</script>

<template>
  <PageHeader title="ミッションを探す">
    <p v-if="me.data.value" class="myrank">あなたは <RankBadge :rank="me.data.value.rank" /></p>
  </PageHeader>

  <label class="keyword">
    <span class="keyword__label">駅名・エリア・住所で探す</span>
    <span class="keyword__box">
      <AppIcon name="search" />
      <input
        v-model="keywordInput"
        class="keyword__input"
        type="search"
        inputmode="search"
        enterkeyhint="search"
        maxlength="60"
        placeholder="例: 新宿駅、渋谷区、神奈川県"
      />
    </span>
  </label>

  <div class="bar">
    <button
      type="button"
      class="bar__button cut-line"
      :class="{ 'bar__button--on cut-line--on': activeCount > 0 }"
      @click="showFilter = true"
    >
      <AppIcon name="filter" />
      <span>絞り込み{{ activeCount > 0 ? `（${activeCount}）` : '' }}</span>
    </button>
    <button
      type="button"
      class="bar__button cut-line"
      :class="{ 'bar__button--on cut-line--on': showMap }"
      :aria-pressed="showMap"
      @click="showMap = !showMap"
    >
      <AppIcon name="map" />
      <span>{{ showMap ? '地図を閉じる' : '地図で探す' }}</span>
    </button>
  </div>
  <p v-if="locationError" class="notice" role="alert">{{ locationError }}</p>

  <ChoiceSheet v-if="showFilter" title="絞り込み" @close="showFilter = false">
    <form class="filter" aria-label="絞り込み" @submit.prevent>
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
      <label class="filter__field filter__field--wide">
        <span class="filter__label">近さ</span>
        <select v-model="filter.range" class="filter__select" :disabled="locating">
          <option value="">指定なし</option>
          <option value="near1">現在地から 1 km 以内</option>
          <option value="near3">現在地から 3 km 以内</option>
          <option value="near5">現在地から 5 km 以内</option>
          <option value="map">地図に表示している範囲</option>
        </select>
      </label>
      <p v-if="locating" class="filter__msg" role="status">現在地を確認しています</p>
      <label class="filter__toggle">
        <input v-model="filter.onlyApplicable" type="checkbox" class="filter__check" />
        <span>今のランクで出撃できるものだけ</span>
      </label>
      <label class="filter__toggle">
        <input v-model="filter.onlyFavorites" type="checkbox" class="filter__check" />
        <span>お気に入りに入れたものだけ</span>
      </label>
    </form>
    <PrimaryButton @click="showFilter = false">{{ missions.length }} 件を見る</PrimaryButton>
    <button v-if="filtering" type="button" class="reset cut-line" @click="reset">
      条件をリセット
    </button>
  </ChoiceSheet>

  <section v-if="showMap" class="mapbox" aria-label="地図で探す">
    <p v-if="mapFailed" class="mapbox__failed" role="alert">
      地図を読み込めませんでした。下の一覧と「近さ」の条件で探せます。
    </p>
    <template v-else>
      <p class="mapbox__hint">
        地図を動かして「この範囲で探す」を押すと、下の一覧が地図の範囲のミッションだけになります。
      </p>
      <button
        type="button"
        class="mapbox__apply cut"
        :disabled="!currentBounds"
        @click="searchThisArea"
      >
        この範囲で探す
      </button>
      <div class="mapbox__frame">
        <MissionMap
          :missions="missions"
          :locked-ids="lockedIds"
          :here="here"
          @select="(id) => router.push({ name: 'mission', params: { id } })"
          @place="searchAtPlace"
          @moved="onMapMoved"
          @failed="mapFailed = true"
        />
      </div>
    </template>
  </section>

  <div ref="listTop" />
  <p v-if="!search.loading.value && !search.error.value" class="count" aria-live="polite">
    <span class="count__num">{{ missions.length }}</span> 件{{
      filter.keyword ? `（「${filter.keyword}」で検索中）` : filtering ? '（絞り込み中）' : ''
    }}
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
    <button v-if="filtering" type="button" class="reset cut-line" @click="reset">
      条件をリセット
    </button>
  </StateBlock>

  <TransitionGroup v-if="!search.error.value" tag="ul" name="rows" class="list">
    <li v-for="mission in missions" :key="mission.id" class="list__item">
      <FavoriteButton
        class="list__fav"
        compact
        :mission-id="mission.id"
        :favorite="favoriteIds.has(mission.id)"
        @change="(value) => onFavorite(mission.id, value)"
      />
      <MissionCard
        :mission="mission"
        :worker-rank="me.data.value?.rank ?? null"
        :now="now"
        :here="filter.range in RADIUS_KM ? here : null"
        :offered="offeredIds.has(mission.id)"
      />
    </li>
  </TransitionGroup>
</template>

<style scoped>
.keyword {
  display: block;
  margin-bottom: var(--space-3);
}

.keyword__label {
  display: block;
  margin-bottom: var(--space-1);
  font-size: 13px;
  font-weight: 700;
  color: var(--text-dim);
}

.keyword__box {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--tap-min);
  padding: 0 var(--space-3);
  border: 1px solid var(--line-strong);
  background: var(--bg);
  color: var(--text-dim);
}

.keyword__box:focus-within {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}

.keyword__input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
  color: var(--text);
}

/* お気に入りのボタンは、カード（全体がリンク）の外に重ねて置く */
.list__item {
  position: relative;
}

.list__fav {
  position: absolute;
  z-index: 1;
  top: var(--space-2);
  right: var(--space-2);
}

/* 条件を変えたとき、残る行が新しい位置へ動く */
.rows-move {
  transition: transform var(--dur-state) var(--ease-out);
}

.rows-enter-active {
  transition: opacity var(--dur-state) var(--ease-out);
}

.rows-enter-from {
  opacity: 0;
}

.myrank {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 13px;
  color: var(--text-dim);
}

.bar {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
}

.bar__button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--tap-min);
  font-size: 15px;
  font-weight: 700;
  color: var(--accent);
  background: var(--bg);
  border: 1px solid var(--accent);
  border-radius: var(--radius);
}

/* 条件が効いている・地図が開いているあいだは灰色の面にして、状態を示す */
.bar__button--on {
  background: var(--bg-inset);
  border-color: var(--line-strong);
}

.notice {
  margin-top: var(--space-2);
  font-size: 14px;
  color: var(--warn);
}

.filter {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.filter__field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.filter__field--wide {
  grid-column: 1 / -1;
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
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
}

.filter__msg {
  grid-column: 1 / -1;
  font-size: 13px;
  color: var(--text-dim);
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
  background: var(--bg);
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

.mapbox {
  margin-top: var(--space-3);
}

.mapbox__frame {
  position: relative;
}

.mapbox__failed {
  padding: var(--space-3);
  font-size: 14px;
  color: var(--warn);
  border: 1px solid var(--warn);
  border-radius: var(--radius);
}

.mapbox__apply {
  width: 100%;
  min-height: var(--tap-min);
  margin-bottom: var(--space-2);
  font-weight: 800;
  color: var(--accent-ink);
  background: var(--accent);
  border: 0;
  border-radius: var(--radius);
}

.mapbox__hint {
  margin-bottom: var(--space-2);
  font-size: 13px;
  color: var(--text-dim);
}

.count {
  margin: var(--space-4) 0 var(--space-2);
  font-size: 14px;
  color: var(--text-dim);
}

.count__num {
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
  width: 100%;
  min-height: var(--tap-min);
  padding: 0 var(--space-5);
  color: var(--accent);
  background: transparent;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
}
</style>
