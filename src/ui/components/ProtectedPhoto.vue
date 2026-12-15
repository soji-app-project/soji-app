<script setup lang="ts">
// 見る人を確かめてから返す写真を表示する
// （企業は Cookie で通るのでそのまま、運営は合言葉をヘッダで送って受け取る）
import { onBeforeUnmount, ref, watchEffect } from 'vue'

const props = defineProps<{ src: string; alt: string; siteKey?: string }>()

const url = ref<string | null>(null)
const failed = ref(false)
let objectUrl: string | null = null

function release(): void {
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = null
}

watchEffect(async () => {
  release()
  failed.value = false
  if (props.siteKey === undefined) {
    url.value = props.src
    return
  }
  try {
    const response = await fetch(props.src, { headers: { 'x-site-key': props.siteKey } })
    if (!response.ok) throw new Error('not allowed')
    objectUrl = URL.createObjectURL(await response.blob())
    url.value = objectUrl
  } catch {
    failed.value = true
  }
})
onBeforeUnmount(release)
</script>

<template>
  <span v-if="failed" class="photo photo--failed">写真を読み込めませんでした</span>
  <a v-else-if="url" class="photo" :href="url" target="_blank" rel="noopener">
    <img class="photo__img" :src="url" :alt="alt" @error="failed = true" />
  </a>
  <span v-else class="photo photo--failed">読み込み中</span>
</template>

<style scoped>
.photo {
  display: block;
  border: 1px solid var(--line-strong);
}

.photo__img {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
}

.photo--failed {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 4 / 3;
  padding: var(--space-2);
  font-size: 0.8em;
  color: var(--text-dim);
  background: var(--bg-inset);
}
</style>
