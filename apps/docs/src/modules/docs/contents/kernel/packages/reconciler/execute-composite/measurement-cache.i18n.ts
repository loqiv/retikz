/** 测量缓存命中与未命中路径的双语标签 */
export const measurementCacheI18n = {
  zh: {
    request: ['发起测量请求', 'tryMeasureChild(A, proposal, "x")'],
    hit: ['同位置、提案、环境和轴', '复用该轴的成功贡献'],
    missGroup: '未命中：按需求值',
    probe: ['读取局部布局', 'solveChildLayout'],
    write: ['保存当前子项的贡献', 'answers.x'],
    result: ['返回轴向尺寸贡献', '{ axis: "x", width: 80 }'],
  },
  en: {
    request: ['Measure request', 'tryMeasureChild(A, proposal, "x")'],
    hit: ['Same child, proposal, context and axis', 'Reuse this contribution'],
    missGroup: 'Miss: solve on demand',
    probe: ['Solve child contribution', 'solveChildLayout'],
    write: ['Save on the child variant', 'answers.x'],
    result: ['Axis contribution', '{ axis: "x", width: 80 }'],
  },
} as const;
