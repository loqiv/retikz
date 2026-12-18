import type { IRNode } from '@retikz/core';
import type { BoundsRect, BoundsInsets } from '@retikz/math';

import type { InputFlowLayoutComputation } from '../contract';
import type { CanonicalFlowDiagram } from '../resolve';

/** 单个 Flow 节点经 Core 探测后的最终输入与布局结果 */
export type FlowLeafMeasurement = Readonly<{
  /** 应用容器宽度策略后的最终 Core Node IR */
  node: IRNode;
  /** 节点在原点处经布局探测得到的占位和视觉几何 */
  probe: { allocationBounds: Readonly<BoundsRect>; visualBounds: Readonly<BoundsRect> };
}>;

/** Flow 元素测量记录：节点保存探测结果，分组与布局容器保存正文内缩量 */
export type FlowElementMeasurement = FlowLeafMeasurement | Readonly<{ contentInsets: Readonly<BoundsInsets> }>;

/** 布局回调执行前汇总的完整测量快照 */
export type FlowMeasurement = Readonly<{
  /** 已解析的规范 Flow 流程图模型 */
  diagram: CanonicalFlowDiagram;
  /** 准备传入布局回调的已测量计算输入 */
  input: InputFlowLayoutComputation;
  /** 按元素 `id` 索引的节点探测与容器内缩记录 */
  elementMeasurements: ReadonlyMap<string, FlowElementMeasurement>;
}>;
