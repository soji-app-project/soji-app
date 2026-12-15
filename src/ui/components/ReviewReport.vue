<script setup lang="ts">
// 企業の確認カードの中に出す、現場の報告（チェックシートと写真）と評価の入力
import { computed } from 'vue'
import type { CrewMemberDto, MissionDto, PhotoDto, RatingDto } from '@/contract/api'
import ProtectedPhoto from './ProtectedPhoto.vue'

type RatingInput = { speed: number | null; care: number | null; skill: number | null }

const props = defineProps<{
  mission: MissionDto
  member: CrewMemberDto
  // 写真の置き場所（/api/company/photos か /api/site/photos）と、運営の合言葉
  photoBase: string
  siteKey?: string
  rating: RatingInput
}>()
const emit = defineEmits<{ 'update:rating': [rating: RatingInput] }>()

const checked = computed(() => props.member.assignment.checked ?? [])
const unchecked = computed(() =>
  props.mission.checklist.filter((_, index) => !checked.value.includes(index)),
)
const photoAt = (kind: 'before' | 'after', spot: number): PhotoDto | undefined =>
  props.member.photos.find((p) => p.kind === kind && p.spot === spot)
const issues = computed(() => props.member.photos.filter((p) => p.kind === 'issue'))
const src = (photo: PhotoDto): string => `${props.photoBase}/${encodeURIComponent(photo.id)}`

const DIRT_LABEL: Record<number, string> = { 1: '軽い', 2: 'ふつう', 3: 'ひどい' }
const AXES: { key: keyof RatingDto; label: string; hint: string }[] = [
  { key: 'speed', label: 'スピード', hint: '時間内に手際よく進めたか' },
  { key: 'care', label: '丁寧さ', hint: '仕上がりと現場の扱い' },
  { key: 'skill', label: '専門性', hint: '手順や道具の知識' },
]
const SCORES = [5, 4, 3, 2, 1]
const SCORE_NOTE: Record<number, string> = {
  5: 'とても良い',
  4: '良い',
  3: 'ふつう',
  2: 'やや不足',
  1: '不足',
}

function setScore(key: keyof RatingDto, value: string): void {
  emit('update:rating', { ...props.rating, [key]: value === '' ? null : Number(value) })
}
</script>

<template>
  <div class="rr">
    <section v-if="mission.checklist.length > 0" class="rr__block">
      <h4 class="rr__title">
        完了チェックシート（{{ checked.length }} / {{ mission.checklist.length }} 項目）
      </h4>
      <ul class="rr__checks">
        <li
          v-for="(item, index) in mission.checklist"
          :key="item"
          :class="{ 'rr__check--off': !checked.includes(index) }"
        >
          <span class="rr__mark">{{ checked.includes(index) ? '済' : '未' }}</span>
          {{ item }}
        </li>
      </ul>
      <p v-if="unchecked.length > 0" class="rr__warn">
        チェックの無い項目が {{ unchecked.length }} 件あります。
      </p>
    </section>

    <section v-if="mission.photoSpots.length > 0" class="rr__block">
      <h4 class="rr__title">作業前と作業後の写真</h4>
      <p class="rr__hint">写真を押すと、別の画面で大きく見られます。</p>
      <ul class="rr__spots">
        <li v-for="(spot, index) in mission.photoSpots" :key="spot">
          <p class="rr__spot">{{ spot }}</p>
          <div class="rr__pair">
            <figure v-for="kind in ['before', 'after'] as const" :key="kind" class="rr__fig">
              <ProtectedPhoto
                v-if="photoAt(kind, index)"
                :src="src(photoAt(kind, index)!)"
                :alt="`${spot}の${kind === 'before' ? '作業前' : '作業後'}`"
                :site-key="siteKey"
              />
              <span v-else class="rr__none">写真はありません</span>
              <figcaption>{{ kind === 'before' ? '作業前' : '作業後' }}</figcaption>
            </figure>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="issues.length > 0 || member.assignment.dirtLevel !== null" class="rr__block">
      <h4 class="rr__title">ワーカーからの報告</h4>
      <p v-if="member.assignment.dirtLevel !== null">
        現場の汚れ具合: {{ DIRT_LABEL[member.assignment.dirtLevel] }}
      </p>
      <div v-if="issues.length > 0" class="rr__issues">
        <ProtectedPhoto
          v-for="photo in issues"
          :key="photo.id"
          :src="src(photo)"
          alt="ワーカーが報告した写真"
          :site-key="siteKey"
        />
      </div>
    </section>

    <fieldset class="rr__block rr__rating">
      <legend class="rr__title">評価（任意）</legend>
      <p class="rr__hint">
        3
        つとも選ぶと、承認のときに記録され、ワーカーの能力グラフに反映されます。あとから変更できません。
      </p>
      <div class="rr__axes">
        <label v-for="axis in AXES" :key="axis.key" class="rr__axis">
          <span class="rr__axis-label">{{ axis.label }}</span>
          <span class="rr__hint">{{ axis.hint }}</span>
          <select
            class="field__input"
            :value="rating[axis.key] ?? ''"
            @change="(e) => setScore(axis.key, (e.target as HTMLSelectElement).value)"
          >
            <option value="">選ばない</option>
            <option v-for="score in SCORES" :key="score" :value="score">
              {{ score }}（{{ SCORE_NOTE[score] }}）
            </option>
          </select>
        </label>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.rr__block {
  margin: var(--space-4) 0 0;
  padding: var(--space-5) 0 0;
  border: 0;
  border-top: 1px solid var(--line);
}

.rr__title {
  margin-bottom: var(--space-1);
  padding: 0;
  font-size: 1em;
  font-weight: 700;
}

.rr__hint {
  font-size: 0.9em;
  color: var(--text-dim);
}

.rr__checks {
  margin-top: 0;
  line-height: 1.9;
}

.rr__mark {
  display: inline-block;
  min-width: 2em;
  margin-right: var(--space-2);
  border: 2px solid var(--accent);
  font-size: 0.8em;
  font-weight: 700;
  line-height: 1.5;
  color: var(--accent);
  text-align: center;
}

.rr__check--off {
  font-weight: 700;
}

.rr__check--off .rr__mark {
  border-color: var(--warn);
  color: var(--warn);
}

.rr__warn {
  margin-top: var(--space-1);
  font-weight: 700;
  color: var(--warn);
}

.rr__spot {
  margin-top: var(--space-2);
}

.rr__pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-1);
}

.rr__fig {
  margin: 0;
}

.rr__fig figcaption {
  font-size: 0.9em;
  color: var(--text-dim);
}

.rr__none {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 4 / 3;
  border: 2px dashed var(--line-strong);
  font-size: 0.9em;
  color: var(--text-dim);
}

.rr__issues {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 200px));
  gap: var(--space-3);
  margin-top: var(--space-2);
}

.rr__axes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-2);
}

.rr__axis {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.rr__axis-label {
  font-weight: 700;
}

@media (max-width: 720px) {
  .rr__axes {
    grid-template-columns: 1fr;
  }
}
</style>
