export const ribbonCrossSectionI18n = {
  zh: {
    normalTitle: "crossSection: 'normal'",
    normalSub: '沿局部法向等厚 w，斜坡竖直截高变大',
    sectionTitle: "crossSection: 'section'",
    sectionSub: '沿首尾竖直截口平行展开，竖直截高恒为 w',
    normalAxis: '局部法向 n(s)',
    sectionAxis: '截口轴 a(s)',
    verticalCut: '竖直截高 > w',
    verticalEqual: '竖直截高 = w',
  },
  en: {
    normalTitle: "crossSection: 'normal'",
    normalSub: 'Constant normal thickness w; taller vertical slice on slope',
    sectionTitle: "crossSection: 'section'",
    sectionSub: 'Expands along end cut axis; vertical height stays w',
    normalAxis: 'Local normal n(s)',
    sectionAxis: 'Cut axis a(s)',
    verticalCut: 'Vertical slice > w',
    verticalEqual: 'Vertical slice = w',
  },
} as const;
