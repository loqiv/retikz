/** 复合组件求值流程图的双语标签 */
export const compositeEvalFlowI18n = {
  zh: {
    bind: ['绑定定义与深度校验', 'resolveCompositeCallable'],
    callback: ['结构、布局与选中输出', 'prepare · layout · compose'],
    probeGroup: '布局组件按需试算（可选）',
    measure: ['查询子项尺寸', 'tryMeasureChild'],
    probe: ['求子项局部布局', 'tryLayoutChild → handle'],
    preflight: ['原子预检句柄与凭证', 'preflightCompositeOutputs'],
    commit: ['分派输出与重放提交', 'outputChildren · commitCompositeReplay'],
  },
  en: {
    bind: ['Bind & depth guard', 'resolveCompositeCallable'],
    callback: ['Structure, layout & output', 'prepare · layout · compose'],
    probeGroup: 'Optional layout probing',
    measure: ['Measure child', 'tryMeasureChild'],
    probe: ['Solve local layout', 'tryLayoutChild → handle'],
    preflight: ['Atomic preflight', 'preflightCompositeOutputs'],
    commit: ['Dispatch & replay commit', 'outputChildren · commitCompositeReplay'],
  },
} as const;
