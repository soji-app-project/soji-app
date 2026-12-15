<script setup lang="ts">
// 気になる案件に印を付ける・外す（応募とは別。いつでも付け外しできる）
import { ref, watch } from 'vue'
import { api } from '../api/client'

const props = defineProps<{ missionId: string; favorite: boolean; compact?: boolean }>()
const emit = defineEmits<{ change: [favorite: boolean] }>()

const on = ref(props.favorite)
const busy = ref(false)
watch(
  () => props.favorite,
  (value) => (on.value = value),
)

async function toggle(): Promise<void> {
  if (busy.value) return
  busy.value = true
  const next = !on.value
  // 押した結果をすぐ見せ、失敗したら元に戻す
  on.value = next
  try {
    await api.setFavorite(props.missionId, next)
    emit('change', next)
  } catch {
    on.value = !next
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <button
    type="button"
    class="fav cut-line"
    :class="{ 'fav--on': on, 'fav--compact': compact, 'cut-line--quiet': !on }"
    :aria-pressed="on"
    @click.stop.prevent="toggle"
  >
    <svg class="fav__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 20.5 4.6 13a4.9 4.9 0 0 1 0-7 5 5 0 0 1 7 0l.4.4.4-.4a5 5 0 0 1 7 0 4.9 4.9 0 0 1 0 7L12 20.5Z"
      />
    </svg>
    <span>{{ on ? 'お気に入り済み' : 'お気に入り' }}</span>
  </button>
</template>

<style scoped>
.fav {
  --cut: 12px;
  display: inline-flex;
  gap: var(--space-1);
  align-items: center;
  justify-content: center;
  /* 付けたときと外したときで幅が変わらないようにする */
  min-width: 152px;
  min-height: var(--tap-min);
  padding: 0 var(--space-4);
  color: var(--text-dim);
  font-weight: 700;
  font-size: 14px;
}

.fav--compact {
  min-width: 140px;
  padding: 0 var(--space-3);
  font-size: 13px;
}

.fav--on {
  color: var(--accent);
}

.fav__icon {
  width: 1.3em;
  height: 1.3em;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
}

.fav--on .fav__icon {
  fill: currentColor;
}
</style>
