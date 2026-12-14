<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { AssignmentWithMissionDto } from '@/contract/api'
import { api, ApiError } from '../api/client'
import HudPanel from '../components/HudPanel.vue'
import NextLink from '../components/NextLink.vue'
import PageHeader from '../components/PageHeader.vue'
import PrimaryButton from '../components/PrimaryButton.vue'
import QrScanner from '../components/QrScanner.vue'
import StateBlock from '../components/StateBlock.vue'
import StatusSteps from '../components/StatusSteps.vue'
import { useAsync } from '../composables/use-async'
import { useNow } from '../composables/use-now'
import {
  extractCheckinCode,
  formatCountdown,
  formatDay,
  formatTimeRange,
  formatYen,
} from '../lib/format'
import { messageFor } from '../lib/messages'

const list = useAsync(() => api.myAssignments())
const now = useNow()
const scanningId = ref<string | null>(null)
const busyId = ref<string | null>(null)
const scanError = ref<string | null>(null)
const actionError = ref<{ id: string; message: string } | null>(null)

const items = computed(() => list.data.value?.assignments ?? [])

function approvalCountdown(item: AssignmentWithMissionDto): string | null {
  const dueAt = item.assignment.autoApprovalDueAt
  if (item.assignment.status !== 'completed' || dueAt === null) return null
  return formatCountdown(dueAt - now.value)
}

function openScanner(id: string): void {
  scanError.value = null
  scanningId.value = id
}

async function checkIn(code: string): Promise<void> {
  const id = scanningId.value
  if (!id) return
  busyId.value = id
  scanError.value = null
  try {
    await api.checkIn(id, code)
    scanningId.value = null
    await list.run()
  } catch (e) {
    scanError.value = messageFor(e)
  } finally {
    busyId.value = null
  }
}

// 自動確定の時刻を過ぎた応募があれば、1 回だけ読み直して確定の表示に変える
const refreshedAt = new Set<string>()
watch(now, (current) => {
  const due = items.value.find(
    ({ assignment: a }) =>
      a.status === 'completed' &&
      a.autoApprovalDueAt !== null &&
      a.autoApprovalDueAt <= current &&
      !refreshedAt.has(a.id),
  )
  if (!due) return
  refreshedAt.add(due.assignment.id)
  void list.run()
})

async function checkOut(id: string): Promise<void> {
  busyId.value = id
  actionError.value = null
  try {
    await api.checkOut(id)
  } catch (e) {
    actionError.value = { id, message: messageFor(e) }
  }
  // 読み直しが終わるまでボタンを押せないままにする（二重に押されないように）
  await list.run()
  busyId.value = null
}

const route = useRoute()
const router = useRouter()
const linkNotice = ref<string | null>(null)

// 標準カメラで QR を読んで開いたとき（?c=コード）は、合う出撃登録を探して到着を記録する
async function checkInFromLink(rawCode: string): Promise<void> {
  const code = extractCheckinCode(rawCode)
  await router.replace({ query: {} })
  const waiting = items.value.filter((i) => i.assignment.status === 'applied')
  let lastError: unknown = null
  for (const item of waiting) {
    try {
      await api.checkIn(item.assignment.id, code)
      await list.run()
      return
    } catch (e) {
      // コード違いは別の案件の QR なので次を試す
      if (!(e instanceof ApiError && e.code === 'WRONG_CODE')) lastError = e
    }
  }
  linkNotice.value = lastError
    ? messageFor(lastError)
    : 'この QR に合う出撃登録が見つかりませんでした'
}

onMounted(async () => {
  await list.run()
  const code = route.query.c
  // 一覧を読めなかったときは到着を試さない（読み込みの失敗として表示される）
  if (typeof code === 'string' && code !== '' && !list.error.value) await checkInFromLink(code)
})
</script>

<template>
  <PageHeader code="Sortie log" title="ミッション" />

  <StateBlock
    :loading="list.loading.value && items.length === 0"
    :error="items.length === 0 ? list.error.value : null"
    :empty="items.length === 0 ? '出撃登録したミッションはまだありません' : null"
    @retry="list.run()"
  >
    <NextLink to="/">ミッションを探す</NextLink>
  </StateBlock>

  <p v-if="linkNotice" class="notice" role="alert">{{ linkNotice }}</p>
  <p v-if="items.length > 0 && list.error.value" class="notice" role="alert">
    最新の状態を読み込めませんでした。{{ list.error.value }}
  </p>

  <ul class="list">
    <li v-for="item in items" :key="item.assignment.id">
      <HudPanel :tone="item.assignment.status === 'working' ? 'accent' : 'default'">
        <p class="sortie__when">
          {{ formatDay(item.mission.startsAt) }}
          <span class="hud">{{ formatTimeRange(item.mission.startsAt, item.mission.endsAt) }}</span>
        </p>
        <h2 class="sortie__title">{{ item.mission.title }}</h2>
        <p class="sortie__company">{{ item.mission.companyName }}・{{ item.mission.siteName }}</p>

        <StatusSteps class="sortie__steps" :status="item.assignment.status" />

        <p
          v-if="
            actionError &&
            actionError.id === item.assignment.id &&
            item.assignment.status === 'working'
          "
          class="sortie__error"
          role="alert"
        >
          {{ actionError.message }}
        </p>

        <PrimaryButton
          v-if="item.assignment.status === 'applied'"
          sub="Scan QR"
          @click="openScanner(item.assignment.id)"
        >
          到着して QR を読み取る
        </PrimaryButton>
        <PrimaryButton
          v-else-if="item.assignment.status === 'working'"
          :busy="busyId === item.assignment.id"
          sub="Mission complete"
          @click="checkOut(item.assignment.id)"
        >
          作業を終えて退勤する
        </PrimaryButton>
        <div v-else-if="item.assignment.status === 'completed'" class="sortie__result">
          <p>企業の確認を待っています</p>
          <p class="sortie__countdown">
            あと <span class="sortie__time">{{ approvalCountdown(item) }}</span> で自動で確定します
          </p>
        </div>
        <div v-else class="sortie__result sortie__result--ok">
          <p>報酬が確定しました</p>
          <p class="sortie__reward">{{ formatYen(item.mission.rewardYen) }}</p>
        </div>
      </HudPanel>
    </li>
  </ul>

  <QrScanner
    v-if="scanningId"
    :busy="busyId === scanningId"
    :error="scanError"
    @code="checkIn"
    @close="scanningId = null"
  />
</template>

<style scoped>
.notice {
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  font-size: 14px;
  color: var(--warn);
  background: var(--bg-raised);
  border: 1px solid var(--warn);
  border-radius: var(--radius);
}

.list {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.sortie__when {
  font-size: 13px;
  color: var(--text-dim);
}

.sortie__when .hud {
  margin-left: var(--space-2);
  color: var(--text);
  letter-spacing: 0.04em;
}

.sortie__title {
  margin-top: var(--space-1);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.4;
}

.sortie__company {
  font-size: 13px;
  color: var(--text-dim);
}

.sortie__steps {
  margin: var(--space-4) 0;
}

.sortie__error {
  margin-bottom: var(--space-2);
  font-size: 14px;
  color: var(--warn);
}

.sortie__result {
  padding: var(--space-3);
  font-size: 14px;
  text-align: center;
  background: var(--bg-inset);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

.sortie__countdown {
  margin-top: 2px;
  color: var(--text-dim);
}

.sortie__time {
  font-size: 17px;
  font-weight: 700;
  color: var(--accent);
}

.sortie__result--ok {
  color: var(--ok);
  border-color: var(--ok);
}

.sortie__reward {
  font-family: var(--font-hud);
  font-size: 26px;
  font-weight: 700;
  color: var(--reward);
}
</style>
