export const ribbonPipelineFlowI18n = {
  zh: {
    resolve: ['1. 规范化', 'resolveRibbon'],
    spineWidth: ['2. 骨架与带宽', 'buildSpine · buildWidths'],
    sections: ['3. 端面求解', 'buildSections'],
    outline: ['4. 轮廓拟合', 'buildOutline'],
    outlineModes: ['解析和弦 / 保直平移', '或自适应 Hermite 拟合'],
    layout: ['5. 按需标签下沉', 'layoutRibbon'],
    skipMeasure: ['无 label 时跳过文本测量', '统一封装为 Core Scope'],
  },
  en: {
    resolve: ['1. Resolve', 'resolveRibbon'],
    spineWidth: ['2. Spine & width', 'buildSpine · buildWidths'],
    sections: ['3. End sections', 'buildSections'],
    outline: ['4. Outline fitting', 'buildOutline'],
    outlineModes: ['Analytic chord / exact shift', 'or adaptive Hermite fit'],
    layout: ['5. On-demand labels', 'layoutRibbon'],
    skipMeasure: ['Skip text measure if no label', 'Emit single Core Scope'],
  },
} as const;
