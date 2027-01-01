import type { RibbonSchema } from '@retikz/standard/ribbon';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof RibbonSchema>> = [
  {
    id: 'ribbon-sankey',
    task: '一条 S 曲线流带，起点坐标简写 (0, 20)，终点坐标简写 (180, 90)，全局带宽 24，带宽居中分布，沿首尾端面截口方向展开截面，填充色 #3b82f6、描边色 #1d4ed8，整圈描边。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: [0, 20],
      end: [180, 90],
      curve: 's-curve',
      width: 24,
      align: 'center',
      crossSection: 'section',
      style: { fill: '#3b82f6', stroke: '#1d4ed8' },
      strokeSides: 'all',
    },
    wrong: { crossSection: 'normal' },
  },
  {
    id: 'ribbon-line-align',
    task: '一条直线流带，起点在 (10, 0)、截口竖直、平截口简写，终点在 (210, 40)、截口水平、方头端帽简写；默认带宽 20，在全长一半处收窄到 8，采用线性宽度插值；带宽完全向行进方向左侧展开、沿法向测量厚度，仅描两条开放侧边。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: { position: [10, 0], direction: 'vertical', cap: 'flat' },
      end: { position: [210, 40], direction: 'horizontal', cap: 'square' },
      curve: 'line',
      width: { value: 20, stops: [{ offset: 0.5, width: 8 }], interpolation: 'linear' },
      align: 'left',
      crossSection: 'normal',
      strokeSides: 'edges',
    },
    wrong: { align: 'right' },
  },
  {
    id: 'ribbon-smooth-via',
    task: '一条平滑样条流带，全局张力 0.8，带宽向行进方向右侧展开，仅描首尾端帽。起点在 (0, 0)，端宽 18，出射切向 0 度，截口角度 90 度，圆头端帽简写；依次经过坐标简写 (80, 30) 和第二个中间点 (140, 10)（端宽 12、切向向量 [1, 0]、入段改用直线、入段张力 0.6）；终点在 (220, 40)，端宽 22，入射切向向量 [1, 0]，截口轴向量 [0, 1]，内凹折角端帽简写，末段改用圆弧连接且入段张力 0.5。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: { position: [0, 0], width: 18, tangent: 0, direction: 90, cap: 'round' },
      via: [[80, 30], { position: [140, 10], width: 12, tangent: [1, 0], curve: 'line', tension: 0.6 }],
      end: {
        position: [220, 40],
        width: 22,
        tangent: [1, 0],
        direction: [0, 1],
        cap: 'chevron',
        curve: 'arc',
        tension: 0.5,
      },
      curve: 'smooth',
      tension: 0.8,
      align: 'right',
      strokeSides: 'caps',
    },
    wrong: { strokeSides: 'edges' },
  },
  {
    id: 'ribbon-chord-center-arc',
    task: '一条和弦流带，收敛焦点在 (100, 100)，带宽对象指定默认宽 16 且显式采用平滑宽度插值。起点在 (200, 100)，端帽为以 (100, 100) 为圆心的圆弧且带身位于圆内侧；终点在 (100, 200)，端帽为以 (100, 100) 为圆心的圆弧且带身位于圆外侧。附着单个标签，文本为"东"，挂在起点端帽外侧，间距 10，起始对齐，沿径向旋转且不自动翻转倒置文字。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: { position: [200, 100], cap: { kind: 'arc', center: [100, 100], side: 'inner' } },
      end: { position: [100, 200], cap: { kind: 'arc', center: [100, 100], side: 'outer' } },
      curve: 'chord',
      focus: [100, 100],
      width: { value: 16, interpolation: 'smooth' },
      label: {
        text: '东',
        position: 'start',
        placement: 'outside',
        distance: 10,
        align: 'start',
        rotate: 'radial',
        keepUpright: false,
      },
    },
    wrong: { focus: [120, 100] },
  },
  {
    id: 'ribbon-cap-square-bulge',
    task: '一条流带，起点在 (0, 0) 使用外延长度 12 的方头端帽对象，终点在 (200, 0) 使用拱高 -6 的圆弧端帽；默认带宽 24，在 0.25 处宽 14、0.75 处宽 30，采用阶跃宽度插值。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: { position: [0, 0], cap: { kind: 'square', length: 12 } },
      end: { position: [200, 0], cap: { kind: 'arc', bulge: -6 } },
      width: {
        value: 24,
        stops: [
          { offset: 0.25, width: 14 },
          { offset: 0.75, width: 30 },
        ],
        interpolation: 'step',
      },
    },
    wrong: {
      width: {
        value: 24,
        stops: [
          { offset: 0.25, width: 14 },
          { offset: 0.75, width: 30 },
        ],
        interpolation: 'linear',
      },
    },
  },
  {
    id: 'ribbon-cap-radius-outward',
    task: '一条流带，起点在 (0, 0) 使用对象形态的平截口端帽，终点在 (160, 0) 使用半径 24、向外凸出、劣弧的圆弧端帽；附着单个标签，文本为"A"，位于全带中点带内，居中对齐，不旋转，显式保持正向。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: { position: [0, 0], cap: { kind: 'flat' } },
      end: { position: [160, 0], cap: { kind: 'arc', radius: 24, bend: 'outward', sweep: 'short' } },
      label: {
        text: 'A',
        position: 0.5,
        placement: 'inside',
        align: 'middle',
        rotate: 'none',
        keepUpright: true,
      },
    },
    wrong: { end: { position: [160, 0], cap: { kind: 'arc', radius: 24, bend: 'inward', sweep: 'short' } } },
  },
  {
    id: 'ribbon-cap-radius-inward',
    task: '一条流带，起点在 (0, 0) 使用对象形态的圆头端帽，终点在 (160, 40) 使用半径 30、向内凹入、优弧的圆弧端帽；附着单个标签，文本为"B"，位于第 0 段 0.2 处带外左侧，间距 8，末尾对齐，沿切线旋转并保持正向。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: { position: [0, 0], cap: { kind: 'round' } },
      end: { position: [160, 40], cap: { kind: 'arc', radius: 30, bend: 'inward', sweep: 'long' } },
      label: {
        text: 'B',
        position: { segment: 0, offset: 0.2 },
        placement: 'outside',
        side: 'left',
        distance: 8,
        align: 'end',
        rotate: 'tangent',
        keepUpright: true,
      },
    },
    wrong: {
      label: {
        text: 'B',
        position: { segment: 0, offset: 0.2 },
        placement: 'outside',
        side: 'right',
        distance: 8,
        align: 'end',
        rotate: 'tangent',
        keepUpright: true,
      },
    },
  },
  {
    id: 'ribbon-cap-arrow-align',
    task: '一条流带，起点在 (0, 0) 使用深度 8 的内凹折角端帽，终点在 (200, 0) 使用长 18、翼宽 32、尖端对齐端点的箭头端帽；附着两个标签：第一个文本"侧"，位于全带 0.6 处带外右侧、间距 4、顺时针旋转 30 度；第二个文本"尾"，位于终点端帽内侧、间距 4、不旋转。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: { position: [0, 0], cap: { kind: 'chevron', depth: 8 } },
      end: { position: [200, 0], cap: { kind: 'arrow', length: 18, wing: 32, tip: 'align' } },
      label: [
        { text: '侧', position: 0.6, placement: 'outside', side: 'right', distance: 4, rotate: 30 },
        { text: '尾', position: 'end', placement: 'inside', distance: 4, rotate: 'none' },
      ],
    },
    wrong: {
      end: { position: [200, 0], cap: { kind: 'arrow', length: 18, wing: 32, tip: 'extend' } },
    },
  },
  {
    id: 'ribbon-cap-arrow-extend',
    task: '一条流带，收敛焦点在 (100, 50)，起点在 (0, 0)、截口方向显式自动、箭头端帽简写，终点在 (200, 0)、截口方向显式自动、长 20 翼宽 36 且向外延伸的箭头端帽，末段改用和弦连接。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      focus: [100, 50],
      start: { position: [0, 0], direction: 'auto', cap: 'arrow' },
      end: {
        position: [200, 0],
        direction: 'auto',
        cap: { kind: 'arrow', length: 20, wing: 36, tip: 'extend' },
        curve: 'chord',
      },
    },
    wrong: {
      end: {
        position: [200, 0],
        direction: 'auto',
        cap: { kind: 'arrow', length: 20, wing: 36, tip: 'align' },
        curve: 'chord',
      },
    },
  },
  {
    id: 'ribbon-via-segment-curves',
    task: '一条分段流带，起点坐标简写 (0, 0)，依次经过 (60, 0)（入段用 S 曲线）和 (120, 40)（入段用平滑样条），终点在 (180, 40) 且末段改用直线连接；附着单个标签，文本为"S1"，位于第二段（(60, 0) 到 (120, 40)）中点带内。',
    expected: {
      namespace: 'standard',
      type: 'ribbon',
      start: [0, 0],
      via: [
        { position: [60, 0], curve: 's-curve' },
        { position: [120, 40], curve: 'smooth' },
      ],
      end: { position: [180, 40], curve: 'line' },
      label: { text: 'S1', position: { segment: 1, offset: 0.5 }, placement: 'inside' },
    },
    wrong: {
      label: { text: 'S1', position: { segment: 0, offset: 0.5 }, placement: 'inside' },
    },
  },
];
