<script setup lang="ts">
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { MissionDto } from '@/contract/api'
import type { GeoBounds, GeoPoint } from '@/domain/geo'
import { formatYen } from '../lib/format'

const props = defineProps<{
  missions: MissionDto[]
  // 応募できない案件（ランク不足）の ID
  lockedIds: string[]
  // 現在地（分かっているときだけ印を出す）
  here: GeoPoint | null
}>()
const emit = defineEmits<{
  // 案件が 1 件の札を押した
  select: [id: string]
  // 案件が複数ある場所の札を押した
  place: [point: GeoPoint]
  // 地図の表示範囲が決まった・変わった
  moved: [bounds: GeoBounds]
  // 地図を表示できなかった
  failed: []
}>()

// 地図の絵は OpenFreeMap（無料・キー不要）から取る
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const TOKYO: [number, number] = [139.74, 35.68]

// 地図の描画を手伝う別スレッドの部品の場所を教える（ビルド時に 1 つのファイルにまとめられる）
maplibregl.setWorkerUrl(workerUrl)

const container = ref<HTMLDivElement | null>(null)
let map: maplibregl.Map | null = null
let markers: maplibregl.Marker[] = []
let hereMarker: maplibregl.Marker | null = null
// 最初に案件が届いたときだけ、全部が入るように地図を合わせる
let fitted = false
let resizeObserver: ResizeObserver | null = null

// 同じ場所（同じ建物）の案件は 1 つの札にまとめる
function groupByPlace(missions: MissionDto[]): MissionDto[][] {
  const groups = new Map<string, MissionDto[]>()
  for (const mission of missions) {
    const key = `${mission.lat.toFixed(4)},${mission.lng.toFixed(4)}`
    groups.set(key, [...(groups.get(key) ?? []), mission])
  }
  return [...groups.values()]
}

function drawMarkers(): void {
  if (!map) return
  for (const marker of markers) marker.remove()
  markers = groupByPlace(props.missions).flatMap((group) => {
    const first = group[0]
    if (!first) return []
    const lowest = Math.min(...group.map((m) => m.rewardYen))
    const allLocked = group.every((m) => props.lockedIds.includes(m.id))
    const pin = document.createElement('button')
    pin.type = 'button'
    pin.className = allLocked ? 'map-pin map-pin--locked' : 'map-pin'
    if (group.length === 1) {
      // 応募できない案件は、必要なランクを札に添える
      pin.textContent = allLocked ? `${first.requiredRank} ${formatYen(lowest)}` : formatYen(lowest)
      pin.setAttribute('aria-label', `${first.title} ${formatYen(lowest)}`)
      pin.addEventListener('click', () => emit('select', first.id))
    } else {
      pin.textContent = `${formatYen(lowest)}〜 ${group.length}件`
      pin.setAttribute(
        'aria-label',
        `${first.companyName} ${group.length} 件 ${formatYen(lowest)} から`,
      )
      pin.addEventListener('click', () => emit('place', { lat: first.lat, lng: first.lng }))
    }
    return [
      new maplibregl.Marker({ element: pin, anchor: 'bottom' })
        .setLngLat([first.lng, first.lat])
        .addTo(map as maplibregl.Map),
    ]
  })
  if (!fitted && props.missions.length > 0) {
    fitted = true
    const bounds = new maplibregl.LngLatBounds()
    for (const m of props.missions) bounds.extend([m.lng, m.lat])
    map.fitBounds(bounds, { padding: 56, maxZoom: 14, animate: false })
    reportBounds()
  }
}

function reportBounds(): void {
  if (!map) return
  const b = map.getBounds()
  emit('moved', { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() })
}

function drawHere(): void {
  hereMarker?.remove()
  hereMarker = null
  if (!map || !props.here) return
  const dot = document.createElement('div')
  dot.className = 'map-here'
  dot.setAttribute('aria-label', '現在地')
  hereMarker = new maplibregl.Marker({ element: dot })
    .setLngLat([props.here.lng, props.here.lat])
    .addTo(map)
  map.easeTo({ center: [props.here.lng, props.here.lat], zoom: 12.5 })
}

// 地名を日本語だけで出す（元の設定は英語と現地語の 2 行）
function useJapaneseLabels(target: maplibregl.Map): void {
  for (const layer of target.getStyle().layers) {
    if (layer.type !== 'symbol' || layer.layout?.['text-field'] === undefined) continue
    // 道路番号の印は、金額の札と紛らわしいので消す
    if (layer.id.includes('shield')) {
      target.setLayoutProperty(layer.id, 'visibility', 'none')
      continue
    }
    target.setLayoutProperty(layer.id, 'text-field', [
      'coalesce',
      ['get', 'name:ja'],
      ['get', 'name'],
    ])
  }
}

onMounted(() => {
  if (!container.value) return
  try {
    map = new maplibregl.Map({
      container: container.value,
      style: STYLE_URL,
      center: TOKYO,
      zoom: 10.5,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    })
  } catch {
    // 端末が地図の描画に対応していないとき
    emit('failed')
    return
  }
  let loaded = false
  map.touchZoomRotate.disableRotation()
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  map.on('style.load', () => map && useJapaneseLabels(map))
  map.on('load', () => (loaded = true))
  // 地図の絵を 1 度も読み込めないまま失敗したとき
  map.on('error', () => {
    if (!loaded) emit('failed')
  })
  map.on('moveend', reportBounds)
  // 枠の大きさが変わったら（読み込み直後の配置の確定を含む）、地図の描画の大きさを合わせ直す
  resizeObserver = new ResizeObserver(() => map?.resize())
  resizeObserver.observe(container.value)
  drawMarkers()
  drawHere()
  reportBounds()
})

watch(() => [props.missions, props.lockedIds], drawMarkers)
watch(() => props.here, drawHere)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  map?.remove()
  map = null
})
</script>

<template>
  <div ref="container" class="map" role="region" aria-label="ミッションの地図" />
</template>

<style scoped>
.map {
  width: 100%;
  height: min(56dvh, 420px);
  background: var(--bg-inset);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
}
</style>

<!-- 地図の上の印は地図ライブラリが作る要素なので、スコープなしで書く -->
<style>
/* 地図の絵は灰色にして、紺の札を目立たせる（色の決まり: 色相を増やさない） */
.maplibregl-canvas {
  filter: grayscale(1);
}

.map-pin {
  min-height: 40px;
  padding: 4px 12px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--accent-ink);
  background: var(--reward);
  border: 2px solid var(--bg);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  cursor: pointer;
}

.map-pin::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: -7px;
  width: 10px;
  height: 10px;
  background: inherit;
  border-right: 2px solid var(--bg);
  border-bottom: 2px solid var(--bg);
  transform: translateX(-50%) rotate(45deg);
}

.map-pin--locked {
  color: var(--text);
  background: var(--bg-inset);
}

.map-here {
  width: 18px;
  height: 18px;
  /* 現在地は地図の慣習どおり丸のまま、色は信号の水色 */
  background: var(--signal);
  border: 3px solid var(--bg);
  border-radius: 50%;
  box-shadow: 0 0 0 6px color-mix(in srgb, var(--signal) 30%, transparent);
}
</style>
