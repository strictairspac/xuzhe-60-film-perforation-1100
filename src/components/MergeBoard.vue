<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ResolutionOutcome } from '../core/types'
import { rowTime } from '../core/workspace'
import { describeRemaining, mergeDrafts, planReshoot, resolutionEffect, seedDrafts } from '../domain/merge'
import { useWorkspace, workspace } from '../store'

const app = useWorkspace()
const error = ref('')
const circles = seedDrafts.reduce((count, draft) => count + draft.marks.length, 0)
const draftsSummary = seedDrafts.map(draft => `${draft.group}圈记 ${draft.marks.length} 处`).join('，')
const known = computed(() => mergeDrafts(seedDrafts, []))
const doubts = computed(() => mergeDrafts(seedDrafts, app.state.resolutions))
const plan = computed(() => planReshoot(doubts.value))
const sections = computed(() => plan.value.recommended ? [plan.value.recommended, ...plan.value.others] : [])
const resolved = computed(() => app.state.resolutions.map(entry => {
  const doubt = known.value.find(spot => spot.key === entry.key)
  return { ...entry, doubt, effect: doubt ? resolutionEffect(doubt, entry.outcome) : '' }
}))
const readonly = computed(() => app.state.role === 'reader')
function coverage(photo: string) {
  return doubts.value.filter(doubt => doubt.photo === photo).length
}
function resolve(key: string, outcome: ResolutionOutcome) {
  error.value = workspace.resolve(key, outcome)
}
</script>

<template>
  <section class="merge-board" aria-label="离线底稿合并与补拍推荐">
    <div class="work-grid">
      <section class="panel">
        <h2>离线底稿合并</h2>
        <p>两组拿同一份孔心底稿离线标片，回课后合并：{{ draftsSummary }}，共 {{ circles }} 处圈记。
          两组圈到同一处只算一个疑点，合并后共 {{ known.length }} 个疑点。</p>
        <ul v-if="doubts.length" class="findings">
          <li v-for="doubt in doubts" :key="doubt.key">
            <div>
              <h3>{{ doubt.section }} · 底稿槽 {{ doubt.slot }}</h3>
              <p>{{ doubt.kind }} · {{ doubt.by.join('、') }}圈记 · {{ doubt.photo }}同照 {{ coverage(doubt.photo) }} 处</p>
            </div>
            <div class="doubt-side">
              <StatusPill :tone="doubt.changesMissing ? 'warn' : 'neutral'">{{ doubt.changesMissing ? '认错会多报缺孔' : '待近照确认' }}</StatusPill>
              <div class="actions doubt-actions">
                <AppButton :disabled="readonly" @click="resolve(doubt.key, '认清为孔')">认清为孔</AppButton>
                <AppButton :disabled="readonly" @click="resolve(doubt.key, '确认缺孔')">确认缺孔</AppButton>
              </div>
            </div>
          </li>
        </ul>
        <p v-else>旧底稿的疑点都已核实退出候选。</p>
        <small v-if="readonly">访客仅可查看，切换身份后可登记补拍结果。</small>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
      </section>
      <section class="panel">
        <div class="actions heading-row"><h2>补拍推荐</h2><StatusPill v-if="plan.recommended" tone="warn">只来得及补拍一段</StatusPill></div>
        <template v-if="plan.recommended">
          <h3 class="pick">建议补拍：{{ plan.recommended.section }}</h3>
          <p>{{ plan.reason }}</p>
          <div class="table-scroll"><table aria-label="各段疑点对比">
            <thead><tr><th scope="col">段落</th><th scope="col">未决疑点</th><th scope="col">会改变缺孔判断</th><th scope="col">一张近照可核实</th></tr></thead>
            <tbody><tr v-for="section in sections" :key="section.section">
              <th scope="row">{{ section.section }} <StatusPill v-if="section === plan.recommended" tone="good">推荐</StatusPill></th>
              <td>{{ section.doubts.length }}</td><td>{{ section.decisionChanging }}</td><td>{{ section.photoCoverage }}</td>
            </tr></tbody>
          </table></div>
          <template v-if="plan.others.length">
            <h3>另一段还没弄清</h3>
            <p v-for="section in plan.others" :key="section.section">{{ describeRemaining(section) }}</p>
          </template>
        </template>
        <p v-else>{{ plan.reason }}</p>
        <template v-if="resolved.length">
          <h3>已核实退出候选</h3>
          <ul class="findings">
            <li v-for="entry in resolved" :key="entry.key">
              <div>
                <h3>{{ entry.doubt?.section }} · 底稿槽 {{ entry.doubt?.slot }}</h3>
                <p>{{ entry.effect }} <small>{{ rowTime(entry.at) }}</small></p>
              </div>
              <StatusPill tone="good">{{ entry.outcome }}</StatusPill>
            </li>
          </ul>
          <p>已核实认清的孔退出候选，重试合并旧底稿不会重复提请补拍。</p>
        </template>
      </section>
    </div>
  </section>
</template>
