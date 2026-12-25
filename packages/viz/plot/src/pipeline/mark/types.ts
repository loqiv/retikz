import type { MarkPositionResolution, PlotWarningReporter } from '../../contract';
import type { CoordinateProjectionBinding } from '../../resolve';
import type { AnchorRegistry, MarkTargetResolution } from '../anchors';
import type { MarkProvenance } from '../provenance';
import type { MarkChannelDeliveries } from './delivery';

/** 单个图元下沉时可用的 provenance、锚点、通道投递与诊断上下文 */
export type MarkLoweringContext = {
  /** 当前 mark 在声明列表中的索引 */
  markIndex: number;
  /** 当前 Plot 的作者身份 */
  plotId?: string;
  /** 当前 mark 的数据来源追踪上下文 */
  provenance?: MarkProvenance;
  /** 当前下沉过程共享的锚点注册与引用能力 */
  anchors?: AnchorRegistry;
  /** 当前实际视图的 Mark 身份引用 */
  targets?: MarkTargetResolution;
  /** Mark Placement pipeline 已解析的最终屏幕位置 */
  positions?: MarkPositionResolution;
  /** 当前图元的已绑定 Core 宿主通道投递集合 */
  deliveries?: MarkChannelDeliveries;
  /** 当前图元的运行期数据异常诊断上报器 */
  diagnostics?: PlotWarningReporter;
  /** 当前图元视图在按分面展平行序列中的起始 0-based 偏移量 */
  rowIndexOffset?: number;
  /** 由 `CoordinateDefinition` 单源派生的独立投影校验与伴生通道绑定 */
  coordinateProjection?: CoordinateProjectionBinding;
};
