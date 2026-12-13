import type { Lang } from '@/i18n';

/** Core 测量与布局双向协议流程图的双语文案 */
export const protocolFlowI18n = {
  zh: {
    proposal: ['收到父级提案', 'proposal + evaluation'],
    mode: ['按求值模式分流', 'contribution / layout'],
    edgeContrib: 'contribution',
    edgeLayout: 'layout',
    measure: ['单轴贡献查询', 'measureChild（可缓存）'],
    contribOut: ['提前返回尺寸贡献', "{ kind: 'contribution' }"],
    probe: ['隔离试算子项', 'layoutChild → LayoutChildResult'],
    unused: ['未选候选与失败', '丢弃或 raise 上报'],
    replay: ['选中重放并封装作用域', 'replay + createScope'],
  },
  en: {
    proposal: ['Receive parent proposal', 'proposal + evaluation'],
    mode: ['Branch by evaluation mode', 'contribution / layout'],
    edgeContrib: 'contribution',
    edgeLayout: 'layout',
    measure: ['Axis contribution query', 'measureChild (cached)'],
    contribOut: ['Return contribution early', "{ kind: 'contribution' }"],
    probe: ['Isolated trial probe', 'layoutChild → LayoutChildResult'],
    unused: ['Unused or failed probes', 'Drop or raise failure'],
    replay: ['Replay selected & wrap scope', 'replay + createScope'],
  },
} as const satisfies Record<
  Lang,
  {
    proposal: readonly [string, string];
    mode: readonly [string, string];
    edgeContrib: string;
    edgeLayout: string;
    measure: readonly [string, string];
    contribOut: readonly [string, string];
    probe: readonly [string, string];
    unused: readonly [string, string];
    replay: readonly [string, string];
  }
>;
