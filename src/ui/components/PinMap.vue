<script setup lang="ts">
// 地図を押して 1 つの場所を決める（店舗の位置の登録に使う）
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { GeoPoint } from '@/domain/geo'

const point = defineModel<GeoPoint | null>({ required: true })
const emit = defineEmits<{ failed: [] }>()

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const TOKYO: [number, number] = [139.74, 35.68]

maplibregl.setWorkerUrl(workerUrl)

const container = ref<HTMLDivElement | null>(null)
let map: maplibregl.Map | null = null
let marker: maplibregl.Marker | null = null

function place(next: GeoPoint): void {
  if (!map) return
  if (!marker) {
    const mark = document.createElement('div')
    mark.className = 'pin-mark'
    marker = new maplibregl.Marker({ element: mark, anchor: 'bottom' })
  }
  marker.setLngLat([next.lng, next.lat]).addTo(map)
}

onMounted(() => {
  if (!container.value) return
  try {
    map = new maplibregl.Map({
      container: container.value,
      style: STYLE_URL,
      center: point.value ? [point.value.lng, point.value.lat] : TOKYO,
      zoom: point.value ? 15 : 10.5,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    })
  } catch {
    emit('failed')
    return
  }
  map.touchZoomRotate.disableRotation()
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  if (point.value) place(point.value)
  map.on('click', (event) => {
    // 位置は小数 6 桁（約 10 cm）までで十分
    const next = {
      lat: Number(event.lngLat.lat.toFixed(6)),
      lng: Number(event.lngLat.lng.toFixed(6)),
    }
    point.value = next
    place(next)
  })
})

onBeforeUnmount(() => {
  map?.remove()
  map = null
})
</script>

<template>
  <div ref="container" class="pinmap" role="application" aria-label="施設の場所を決める地図" />
</template>

<style scoped>
.pinmap {
  width: 100%;
  height: 360px;
  border: 2px solid var(--line-strong);
}
</style>

<!-- 印は地図の部品が Vue の外に作るので、scoped にしない -->
<style>
/* 地図の絵は灰色にする（色の決まり: 色相を増やさない） */
.pinmap .maplibregl-canvas {
  filter: grayscale(1);
}

/* 拡大・縮小は、企業側の押せるものの大きさに合わせる */
.pinmap .maplibregl-ctrl-group button {
  width: 64px;
  height: 64px;
}

.pin-mark {
  width: 28px;
  height: 36px;
  background: var(--accent);
  clip-path: polygon(50% 100%, 0 40%, 0 0, 100% 0, 100% 40%);
}
</style>
