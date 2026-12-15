<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { isLowStamina, STAMINA_MAX } from '@/domain/admin'
import { api } from '../api/client'
import HudPanel from '../components/HudPanel.vue'
import PageHeader from '../components/PageHeader.vue'
import RadarChart from '../components/RadarChart.vue'
import RankBadge from '../components/RankBadge.vue'
import RankScale from '../components/RankScale.vue'
import StateBlock from '../components/StateBlock.vue'
import { useAsync } from '../composables/use-async'
import { formatYen } from '../lib/format'

const KYC_LABEL = {
  none: '未提出',
  pending: '確認中',
  verified: '確認済み',
  rejected: '不備あり',
} as const

const me = useAsync(() => api.me())
// 能力グラフの軸（上から時計回り）
const axes = computed(() => {
  const skill = me.data.value?.skill
  if (!skill) return []
  return [
    { label: 'スピード', value: skill.speed },
    { label: '丁寧さ', value: skill.care },
    { label: '専門性', value: skill.skill },
    { label: '信頼', value: skill.trust },
    { label: '経験', value: skill.experience },
  ]
})
onMounted(() => void me.run())
</script>

<template>
  <PageHeader title="プロフィール" />

  <StateBlock
    :loading="me.loading.value && !me.data.value"
    :error="me.data.value ? null : me.error.value"
    @retry="me.run()"
  />

  <template v-if="me.data.value">
    <HudPanel>
      <div class="id">
        <RankBadge :rank="me.data.value.rank" size="lg" />
        <div class="id__text">
          <p class="id__name">{{ me.data.value.name }}</p>
          <p class="id__no">ID {{ me.data.value.id.slice(0, 8) }}</p>
        </div>
      </div>
    </HudPanel>

    <HudPanel class="reach">
      <p class="reach__title">出撃できるミッション</p>
      <RankScale :own="me.data.value.rank" />
      <p class="reach__note">
        必要なランクが {{ me.data.value.rank }} までのミッションに出撃できます。
      </p>
    </HudPanel>

    <HudPanel class="reach">
      <p class="reach__title">スタミナ</p>
      <p class="stamina" :class="{ 'stamina--low': isLowStamina(me.data.value.stamina) }">
        {{ me.data.value.stamina }}<span class="stamina__max"> / {{ STAMINA_MAX }}</span>
      </p>
      <div
        class="stamina__bar"
        role="img"
        :aria-label="`スタミナ ${me.data.value.stamina} / ${STAMINA_MAX}`"
      >
        <span :style="{ width: `${(me.data.value.stamina / STAMINA_MAX) * 100}%` }"></span>
      </div>
      <p class="reach__note">
        約束を守るための持ち点です。無断欠勤や直前の取り消しがあると、運営が減らします。
      </p>
      <p class="reach__note">本人確認: {{ KYC_LABEL[me.data.value.kycStatus] }}</p>
    </HudPanel>

    <HudPanel class="ability">
      <p class="reach__title">能力グラフ</p>
      <RadarChart :axes="axes" :max="5" />
      <p class="reach__note">
        {{
          me.data.value.skill.ratedCount > 0
            ? `スピード・丁寧さ・専門性は、企業が承認のときに付けた評価（${me.data.value.skill.ratedCount} 件）の平均です。`
            : 'スピード・丁寧さ・専門性は、企業が承認のときに付ける評価の平均です。まだ評価はありません。'
        }}
        信頼は約束を守った割合、経験は終えた件数（20 件で満点）です。
      </p>
    </HudPanel>

    <dl class="stats">
      <HudPanel>
        <dt class="stats__label">確定したミッション</dt>
        <dd class="stats__value">
          {{ me.data.value.completedCount - me.data.value.pendingCount
          }}<span class="stats__unit">件</span>
        </dd>
        <dd v-if="me.data.value.pendingCount > 0" class="stats__pending">
          ほかに承認待ち {{ me.data.value.pendingCount }} 件
        </dd>
      </HudPanel>
      <HudPanel>
        <dt class="stats__label">確定した報酬</dt>
        <dd class="stats__value stats__value--reward">
          {{ formatYen(me.data.value.confirmedRewardYen) }}
        </dd>
        <dd v-if="me.data.value.confirmedTransportYen > 0" class="stats__note">
          ＋ 交通費 {{ formatYen(me.data.value.confirmedTransportYen) }}
        </dd>
      </HudPanel>
    </dl>

    <HudPanel v-if="me.data.value.lateCancelCount + me.data.value.noShowCount > 0" class="trust">
      <p class="trust__title">信頼の記録</p>
      <p class="trust__row" :class="{ 'trust__row--warn': me.data.value.lateCancelCount > 0 }">
        直前の取り消し {{ me.data.value.lateCancelCount }} 回
      </p>
      <p class="trust__row" :class="{ 'trust__row--warn': me.data.value.noShowCount > 0 }">
        無断欠勤 {{ me.data.value.noShowCount }} 回
      </p>
      <p class="trust__note">企業がワーカーを選ぶときの目安になる記録です。</p>
    </HudPanel>

    <p class="note">
      いまはお試し用のアカウントです。この端末のブラウザでだけ記録が引き継がれます。
    </p>
    <p class="note">
      <RouterLink class="note__link" :to="{ name: 'company' }">
        清掃を依頼する企業の方はこちら（企業管理画面）
      </RouterLink>
    </p>
  </template>
</template>

<style scoped>
.stamina {
  font-size: 28px;
  font-weight: 800;
  color: var(--accent);
}

.stamina--low {
  color: var(--warn);
}

.stamina__max {
  font-size: 14px;
  color: var(--text-dim);
}

.stamina__bar {
  height: 8px;
  margin-top: var(--space-2);
  background: var(--bg-inset);
}

.stamina__bar > span {
  display: block;
  height: 100%;
  background: var(--accent);
}

.ability {
  margin-top: var(--space-3);
}

.stats__note {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-dim);
}

.reach {
  margin-top: var(--space-3);
}

.reach__title {
  margin-bottom: var(--space-2);
  font-size: 13px;
  color: var(--text-dim);
}

.reach__note {
  margin-top: var(--space-2);
  font-size: 15px;
}

.id {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.id__text {
  min-width: 0;
}

.id__label {
  font-size: 11px;
  color: var(--accent);
}

.id__name {
  font-size: 20px;
  font-weight: 800;
  overflow-wrap: anywhere;
}

.id__no {
  font-size: 13px;
  color: var(--text-dim);
}

.stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.stats__pending {
  font-size: 13px;
  color: var(--text-dim);
}

.stats__label {
  font-size: 13px;
  color: var(--text-dim);
}

.stats__value {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--accent);
}

.stats__value--reward {
  color: var(--reward);
}

.stats__unit {
  margin-left: 4px;
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 400;
  color: var(--text-dim);
}

.trust {
  margin-top: var(--space-3);
}

.trust__title {
  font-size: 13px;
  color: var(--text-dim);
}

.trust__row {
  font-size: 15px;
  color: var(--text);
}

.trust__row--warn {
  color: var(--warn);
}

.trust__note {
  margin-top: var(--space-1);
  font-size: 13px;
  color: var(--text-dim);
}

.note {
  margin-top: var(--space-4);
  font-size: 13px;
  color: var(--text-dim);
}

.note__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap-min);
  font-weight: 700;
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 4px;
}
</style>
