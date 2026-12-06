import type { Resolution, ResolutionOutcome } from '../core/types'

// 离线标片底稿：两组拿同一份孔心底稿各自圈记疑点，回课后在此合并。
export type DoubtKind = '疑似反光' | '看不清'

export type DraftMark = {
  section: string
  slot: number
  kind: DoubtKind
  photo: string
}

export type Draft = { id: string; group: string; marks: DraftMark[] }

export type MergedDoubt = {
  key: string
  section: string
  slot: number
  kind: DoubtKind
  changesMissing: boolean
  photo: string
  by: string[]
}

export type SectionPlan = {
  section: string
  doubts: MergedDoubt[]
  decisionChanging: number
  photoCoverage: number
}

export type ReshootPlan = {
  recommended?: SectionPlan
  others: SectionPlan[]
  reason: string
}

// 疑点类型决定是否牵动缺孔判断：反光认错会多报一个缺孔，看不清只需近照确认读数。
const kindRules: Record<DoubtKind, { changesMissing: boolean }> = {
  疑似反光: { changesMissing: true },
  看不清: { changesMissing: false },
}

export const seedDrafts: Draft[] = [
  {
    id: 'draft-jia',
    group: '甲组',
    marks: [
      { section: '甲段', slot: 12, kind: '疑似反光', photo: '甲段接缝近照' },
      { section: '乙段', slot: 27, kind: '看不清', photo: '乙段连续近照' },
      { section: '乙段', slot: 33, kind: '看不清', photo: '乙段连续近照' },
    ],
  },
  {
    id: 'draft-yi',
    group: '乙组',
    marks: [
      { section: '甲段', slot: 12, kind: '疑似反光', photo: '甲段接缝近照' },
      { section: '乙段', slot: 33, kind: '看不清', photo: '乙段连续近照' },
      { section: '乙段', slot: 41, kind: '看不清', photo: '乙段连续近照' },
    ],
  },
]

export function spotKey(section: string, slot: number) {
  return section + '#' + slot
}

// 合并各组底稿：同一处被两组圈到只算一个疑点；已补拍认清的孔退出候选，
// 因此拿同一份旧底稿重试合并不会重复提请补拍。
export function mergeDrafts(drafts: Draft[], resolved: Resolution[]): MergedDoubt[] {
  const done = new Set(resolved.map(entry => entry.key))
  const spots = new Map<string, MergedDoubt>()
  for (const draft of drafts) {
    for (const mark of draft.marks) {
      const key = spotKey(mark.section, mark.slot)
      if (done.has(key)) continue
      const existing = spots.get(key)
      if (existing) {
        if (!existing.by.includes(draft.group)) existing.by.push(draft.group)
      } else {
        spots.set(key, {
          key,
          section: mark.section,
          slot: mark.slot,
          kind: mark.kind,
          changesMissing: kindRules[mark.kind].changesMissing,
          photo: mark.photo,
          by: [draft.group],
        })
      }
    }
  }
  return [...spots.values()].sort((a, b) => a.section.localeCompare(b.section, 'zh-CN') || a.slot - b.slot)
}

function sectionPlans(doubts: MergedDoubt[]): SectionPlan[] {
  const grouped = new Map<string, MergedDoubt[]>()
  for (const doubt of doubts) {
    const list = grouped.get(doubt.section) ?? []
    list.push(doubt)
    grouped.set(doubt.section, list)
  }
  return [...grouped.entries()].map(([section, list]) => {
    const coverage = new Map<string, number>()
    for (const doubt of list) coverage.set(doubt.photo, (coverage.get(doubt.photo) ?? 0) + 1)
    return {
      section,
      doubts: list,
      decisionChanging: list.filter(doubt => doubt.changesMissing).length,
      photoCoverage: Math.max(...coverage.values()),
    }
  })
}

// 只来得及补拍一段：先查会改变缺孔判断的地方，再比一张近照能多解几处疑点。
export function planReshoot(doubts: MergedDoubt[]): ReshootPlan {
  const plans = sectionPlans(doubts).sort((a, b) =>
    b.decisionChanging - a.decisionChanging ||
    b.photoCoverage - a.photoCoverage ||
    b.doubts.length - a.doubts.length ||
    a.section.localeCompare(b.section, 'zh-CN'))
  const [recommended, ...others] = plans
  if (!recommended) return { others: [], reason: '旧底稿的疑点都已核实退出候选，无需补拍。' }
  const decision = recommended.decisionChanging
    ? `${recommended.section}有 ${recommended.decisionChanging} 处会改变缺孔判断的疑点`
    : `${recommended.section}的疑点都不改变缺孔判断`
  const rule = recommended.decisionChanging
    ? '先查会改变缺孔判断的地方，再比一张近照多解几处疑点'
    : '各段都不牵动缺孔判断，按一张近照多解几处疑点'
  const rival = others[0]
  const tradeoff = rival && rival.photoCoverage > recommended.photoCoverage
    ? rival.decisionChanging
      ? `${rival.section}一张近照能一起核实 ${rival.photoCoverage} 处，也有 ${rival.decisionChanging} 处会改变缺孔判断，可作下一段。`
      : `${rival.section}一张近照虽能一起核实 ${rival.photoCoverage} 处，但不改变缺孔判断，排在其次。`
    : ''
  return {
    recommended,
    others,
    reason: `只来得及补拍一段。${decision}，一张近照能核实 ${recommended.photoCoverage} 处；${rule}，建议先拍${recommended.section}。${tradeoff}`,
  }
}

// 说明暂未选中的段落还有什么没弄清。
export function describeRemaining(plan: SectionPlan): string {
  const spots = plan.doubts.map(doubt => `底稿槽 ${doubt.slot}（${doubt.kind}，${doubt.by.join('、')}圈记）`).join('、')
  const decision = plan.decisionChanging ? `其中 ${plan.decisionChanging} 处会改变缺孔判断` : '都不改变缺孔判断'
  return `${plan.section}还有 ${plan.doubts.length} 处没弄清：${spots}；一张近照能一起核实 ${plan.photoCoverage} 处，${decision}。`
}

export function resolutionEffect(doubt: MergedDoubt, outcome: ResolutionOutcome): string {
  if (outcome === '认清为孔') {
    return doubt.changesMissing ? '反光处认清为孔，更正多报的 1 个缺孔。' : '孔心读数已认清，维持原判断。'
  }
  return doubt.changesMissing ? '确认此槽确缺，缺孔判断维持不变。' : '确认此槽无孔，请回补底稿登记缺孔。'
}
