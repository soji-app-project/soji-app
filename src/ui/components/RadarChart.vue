<script setup lang="ts">
// 能力グラフ: 軸ごとの値（0〜max）を多角形で見せる。値はグラフの下に数字でも並べる
import { computed } from 'vue'

const props = defineProps<{
  // 軸の名前と値（まだ材料が無い軸は null。グラフでは 0 の位置に置き、数字は「—」にする）
  axes: { label: string; value: number | null }[]
  max: number
}>()

const SIZE = 240
const CENTER = SIZE / 2
const RADIUS = 78
const LABEL_RADIUS = 100

function point(index: number, ratio: number, radius = RADIUS): { x: number; y: number } {
  // 最初の軸を真上に置き、時計回りに並べる
  const angle = (Math.PI * 2 * index) / props.axes.length - Math.PI / 2
  return {
    x: CENTER + Math.cos(angle) * radius * ratio,
    y: CENTER + Math.sin(angle) * radius * ratio,
  }
}

const toPoints = (ratios: number[]): string =>
  ratios
    .map((ratio, i) => {
      const p = point(i, ratio)
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`
    })
    .join(' ')

// 目盛りの枠（外側から 5・4・3・2・1 に当たる位置）
const rings = computed(() =>
  Array.from({ length: props.max }, (_, i) => toPoints(props.axes.map(() => (i + 1) / props.max))),
)
const shape = computed(() =>
  toPoints(props.axes.map((a) => Math.min(1, Math.max(0, (a.value ?? 0) / props.max)))),
)
const spokes = computed(() => props.axes.map((_, i) => point(i, 1)))
const labels = computed(() =>
  props.axes.map((axis, i) => ({ ...point(i, 1, LABEL_RADIUS), text: axis.label })),
)
const summary = computed(() =>
  props.axes.map((a) => `${a.label} ${a.value === null ? '記録なし' : a.value}`).join('、'),
)
</script>

<template>
  <figure class="radar">
    <svg class="radar__svg" :viewBox="`0 0 ${SIZE} ${SIZE}`" role="img" :aria-label="summary">
      <polygon v-for="(ring, i) in rings" :key="i" class="radar__ring" :points="ring" />
      <line
        v-for="(p, i) in spokes"
        :key="`s${i}`"
        class="radar__spoke"
        :x1="CENTER"
        :y1="CENTER"
        :x2="p.x"
        :y2="p.y"
      />
      <polygon class="radar__shape" :points="shape" />
      <text
        v-for="label in labels"
        :key="label.text"
        class="radar__label"
        :x="label.x"
        :y="label.y"
        text-anchor="middle"
        dominant-baseline="middle"
      >
        {{ label.text }}
      </text>
    </svg>
    <figcaption>
      <dl class="radar__values">
        <div v-for="axis in axes" :key="axis.label">
          <dt>{{ axis.label }}</dt>
          <dd class="num">{{ axis.value === null ? '—' : axis.value.toFixed(1) }}</dd>
        </div>
      </dl>
    </figcaption>
  </figure>
</template>

<style scoped>
.radar {
  margin: 0;
}

.radar__svg {
  display: block;
  width: 100%;
  max-width: 300px;
  margin: 0 auto;
}

.radar__ring {
  fill: none;
  stroke: var(--line);
  stroke-width: 1;
}

.radar__spoke {
  stroke: var(--line);
  stroke-width: 1;
}

.radar__shape {
  fill: var(--accent);
  fill-opacity: 0.2;
  stroke: var(--accent);
  stroke-width: 2.5;
  stroke-linejoin: round;
}

.radar__label {
  fill: var(--text);
  font-size: 13px;
  font-weight: 700;
}

.radar__values {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--space-1);
  margin-top: var(--space-2);
  text-align: center;
}

.radar__values dt {
  font-size: 12px;
  color: var(--text-dim);
}

.radar__values dd {
  font-size: 18px;
  font-weight: 800;
  color: var(--accent);
}
</style>
