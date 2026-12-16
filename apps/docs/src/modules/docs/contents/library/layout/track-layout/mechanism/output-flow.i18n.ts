import type { Lang } from '@/i18n';

/** TrackLayout 路径绑定、终测回放与产物投影流程图双语文案 */
export const outputFlowI18n = {
  zh: {
    bindSlots: ['双形态槽路径绑定', 'slots[j] / slots[j].child'],
    runtimeInputs: ['运行期输入透传', 'runtimeInputs / guides(subtree)'],
    finalProbe: ['筛选非空槽终测候选', '跳过空槽 · 舍弃前期试测'],
    alignReplay: ['对齐回放与裁切', 'replayPlacedChildren / overflow'],
    placementRules: ['对齐与外边距边界', 'justify / alignItems / margin'],
    projectArtifact: ['投影 TrackLayoutArtifact', '条目边界 · 槽位 · 物理列/行轨道'],
  },
  en: {
    bindSlots: ['Bind slot source paths', 'slots[j] / slots[j].child'],
    runtimeInputs: ['Runtime input binding', 'runtimeInputs / guides(subtree)'],
    finalProbe: ['Select non-empty candidates', 'Skip null · drop trial probes'],
    alignReplay: ['Align, replay & clip', 'replayPlacedChildren / overflow'],
    placementRules: ['Placement & margins', 'justify / alignItems / margin'],
    projectArtifact: ['Project TrackLayoutArtifact', 'Items · slots(null) · line tracks'],
  },
} satisfies Record<Lang, Record<string, readonly [string, string]>>;
