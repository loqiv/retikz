/** Plot 语义图层的默认 core zIndex（仅表达跨层默认堆叠） */
export const PlotLayerZIndex = Object.freeze({
  /** Plot 背景层，位于所有可视内容下方 */
  Background: -1000,
  /** 坐标网格层，位于背景之上、数据图元之下 */
  Grid: -300,
  /** 数据图元层，作为 Plot 内容的默认堆叠基线 */
  Mark: 0,
  /** 坐标轴层，用于轴线、刻度及其标签 */
  Axis: 200,
  /** 分面标签层，用于各分面区域的标题或标识 */
  FacetLabel: 300,
  /** 图例层，位于其它绘图内容之上 */
  Legend: 500,
} as const);
