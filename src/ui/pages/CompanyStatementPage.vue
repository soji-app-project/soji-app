<script setup lang="ts">
// 月ごとの請求明細: その月（日本時間）に確定した支払いを、1 件ずつと合計で見せる
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { isSelectableMonth, shiftMonth, tokyoYearMonth } from '@/domain/statement'
import { api, ApiError } from '../api/client'
import { useAsync } from '../composables/use-async'
import { formatDay, formatTime, formatYen } from '../lib/format'

const router = useRouter()
// 選んでいる月
const selected = ref(tokyoYearMonth(Date.now()))
const monthKey = computed(
  () => `${selected.value.year}-${String(selected.value.month).padStart(2, '0')}`,
)
// 前後の月へ移れるか（見られる範囲は domain の決まり）
const canGoBack = computed(() => isSelectableMonth(shiftMonth(selected.value, -1), Date.now()))
const canGoNext = computed(() => isSelectableMonth(shiftMonth(selected.value, 1), Date.now()))

// 続けて月を変えても、最後に選んだ月の結果だけを表示する
const loaded = useAsync(async () => {
  try {
    return await api.statement(monthKey.value)
  } catch (e) {
    // ログインが切れていたら、ログインの画面へ送る
    if (e instanceof ApiError && e.code === 'UNAUTHORIZED')
      await router.replace({ name: 'company-login' })
    throw e
  }
})
// 表示している明細が、選んでいる月のものか（読み込み中は前の月の数字を出さない）
const statement = computed(() => {
  const data = loaded.data.value
  return data && data.year === selected.value.year && data.month === selected.value.month
    ? data
    : null
})

const load = (): Promise<void> => loaded.run()

function move(delta: number): void {
  selected.value = shiftMonth(selected.value, delta)
}

watch(monthKey, () => void load())
onMounted(() => void load())
</script>

<template>
  <div class="sheet">
    <p class="sheet__brand">SOJI 企業管理画面</p>
    <h1 class="sheet__title">請求明細</h1>
    <p class="sheet__lead">
      その月に確定した支払いの一覧です。月の区切りは日本時間です。運営の手数料と消費税は、まだ含めていません。
    </p>

    <div class="months">
      <button
        v-if="canGoBack"
        type="button"
        class="sbtn sbtn--plain cut-line cut-line--quiet"
        @click="move(-1)"
      >
        前の月を見る
      </button>
      <p class="months__now" aria-live="polite">{{ selected.year }} 年 {{ selected.month }} 月</p>
      <button
        v-if="canGoNext"
        type="button"
        class="sbtn sbtn--plain cut-line cut-line--quiet"
        @click="move(1)"
      >
        次の月を見る
      </button>
      <p v-else class="months__edge">今月です</p>
    </div>

    <p v-if="loaded.error.value" class="notice" role="alert">{{ loaded.error.value }}</p>
    <p v-else-if="!statement" class="months__loading" role="status">読み込んでいます</p>

    <template v-if="statement">
      <dl class="totals">
        <div>
          <dt>確定した件数</dt>
          <dd>{{ statement.total.count }} 件</dd>
        </div>
        <div>
          <dt>報酬</dt>
          <dd>{{ formatYen(statement.total.payYen) }}</dd>
        </div>
        <div>
          <dt>交通費</dt>
          <dd>{{ formatYen(statement.total.transportYen) }}</dd>
        </div>
        <div class="totals__sum">
          <dt>支払う額の合計</dt>
          <dd>{{ formatYen(statement.total.totalYen) }}</dd>
        </div>
      </dl>

      <p v-if="statement.lines.length === 0" class="empty">
        この月に確定した支払いはありません。作業を承認すると、ここに 1 件ずつ並びます。
      </p>
      <div v-else class="tablewrap">
        <table class="lines">
          <caption class="lines__caption">
            {{
              statement.year
            }}
            年
            {{
              statement.month
            }}
            月に確定した支払い
          </caption>
          <thead>
            <tr>
              <th scope="col">確定した日時</th>
              <th scope="col">案件</th>
              <th scope="col">ワーカー</th>
              <th scope="col" class="lines__num">報酬</th>
              <th scope="col" class="lines__num">交通費</th>
              <th scope="col" class="lines__num">支払う額</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="line in statement.lines" :key="line.assignmentId">
              <td>{{ formatDay(line.approvedAt) }} {{ formatTime(line.approvedAt) }}</td>
              <td>
                {{ line.missionTitle }}
                <span class="lines__sub">{{ line.venueName }}</span>
              </td>
              <td>{{ line.workerName }}</td>
              <td class="lines__num">
                {{ formatYen(line.payYen) }}
                <span v-if="line.partial" class="lines__sub">途中で終了</span>
              </td>
              <td class="lines__num">{{ formatYen(line.transportYen) }}</td>
              <td class="lines__num lines__total">
                {{ formatYen(line.totalYen) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <div class="actions">
      <RouterLink class="sbtn sbtn--plain cut-line cut-line--quiet" :to="{ name: 'company' }">
        案件の一覧に戻る
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.months .sbtn {
  flex: 0 0 auto;
  width: auto;
  padding-right: var(--space-6);
  padding-left: var(--space-6);
}

.months {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
  margin-top: var(--space-5);
}

.months__now {
  min-width: 9em;
  font-size: 1.4em;
  font-weight: 700;
  text-align: center;
}

.months__loading {
  margin-top: var(--space-5);
}

.months__edge {
  color: var(--text-dim);
}

.totals {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-5);
  padding: var(--space-4);
  border: 2px solid var(--line-strong);
}

.totals dt {
  font-size: 0.9em;
  color: var(--text-dim);
}

.totals dd {
  font-size: 1.2em;
  font-weight: 700;
}

.totals__sum dd {
  font-size: 1.6em;
  color: var(--accent);
}

.empty {
  margin-top: var(--space-5);
  padding: var(--space-4);
  background: var(--bg-inset);
}

.tablewrap {
  margin-top: var(--space-5);
  overflow-x: auto;
}

.lines {
  width: 100%;
  border-collapse: collapse;
}

.lines__caption {
  padding-bottom: var(--space-2);
  font-weight: 700;
  text-align: left;
}

.lines th,
.lines td {
  padding: var(--space-3) var(--space-2);
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
}

.lines th {
  border-bottom: 2px solid var(--line-strong);
  font-size: 0.9em;
  white-space: nowrap;
}

.lines .lines__num {
  text-align: right;
  white-space: nowrap;
}

.lines__total {
  font-weight: 700;
  color: var(--accent);
}

.lines__sub {
  display: block;
  font-size: 0.9em;
  color: var(--text-dim);
}

@media (max-width: 720px) {
  .totals {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
