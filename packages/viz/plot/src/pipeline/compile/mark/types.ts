import type { PathCommand } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type {
  CellGeometry,
  CoordinateFrame,
  MarkInstance,
  MarkPositionResolution,
  PlotWarningReporter,
} from '../../../contract';
import type { CoordinateProjectionBinding } from '../../../resolve';
import type {
  IRPlotIntervalMark,
  IRPlotLinkMark,
  IRPlotMarkTarget,
  IRPlotPathMark,
  IRPlotPointMark,
} from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import type { MarkProvenance } from '../../provenance';

/** Catmull-Rom 开放或闭合平滑曲线的纯领域几何表示（在下沉层映射为 Core `smooth` 步骤） */
export type SmoothPathCurve = Readonly<{
  kind: 'smooth';
  start: Position;
  points: ReadonlyArray<Position>;
  tension: number;
  closed: boolean;
}>;

/** 基于纯领域 `PathCommand` 序列的路径曲线表示 */
export type CommandPathCurve = Readonly<{
  kind: 'commands';
  commands: ReadonlyArray<PathCommand>;
  /** 是否允许规范顺时针整圈圆/轴对齐整椭圆折叠为 `circlePath`/`ellipsePath`；闭合区域拼合半边传 `false` */
  standaloneFullArc?: boolean;
}>;

/** 路径图元编译产出的纯领域曲线描述（零 Core `IRStep` 依赖，保留 `catmullRom` 平滑意图） */
export type CompiledPathCurve =
  | CommandPathCurve
  | SmoothPathCurve
  | Readonly<{
      kind: 'smoothClosure';
      top: SmoothPathCurve;
      bottom:
        | SmoothPathCurve
        | Readonly<{ kind: 'point'; position: Position }>
        | Readonly<{ kind: 'commands'; commands: ReadonlyArray<PathCommand> }>;
    }>;

/** 单个图元编译阶段共享的纯领域上下文 */
export type MarkCompileContext = Readonly<{
  /** 当前 mark 在声明列表中的索引 */
  markIndex: number;
  /** 当前 Plot 的作者身份 */
  plotId?: string;
  /** 当前 mark 的数据来源追踪上下文（仅用于编译期系列锚点冲突校验） */
  provenance?: MarkProvenance;
  /** Mark Placement 管线已解析的最终屏幕位置 */
  positions?: MarkPositionResolution;
  /** 当前图元的运行期数据异常诊断上报器 */
  diagnostics?: PlotWarningReporter;
  /** 当前图元视图在按分面展平行序列中的起始 0-based 偏移量 */
  rowIndexOffset?: number;
  /** 由 `CoordinateDefinition` 单源派生的独立投影校验与伴生通道绑定 */
  coordinateProjection?: CoordinateProjectionBinding;
}>;

/** 编译后的单个点图元实例（含一次性 `(dx, dy)` 偏移与供下沉期惰性求切向的 `mappedRoles`） */
export type CompiledPointItem = Readonly<{
  instance: MarkInstance;
  key: string;
  occurrenceIndex?: number;
  position: Position;
  mappedRoles?: ReadonlyArray<number> | null;
}>;

/** 点图元编译产物 */
export type CompiledPointMark = Readonly<{
  kind: 'point';
  mark: IRPlotPointMark;
  markIndex: number;
  frame: CoordinateFrame;
  orientationRole?: DimensionRole;
  items: ReadonlyArray<CompiledPointItem>;
}>;

/** 编译后的单个区间图元单元（已在编译期完成单次单元投影，下沉与定位共享且不重投影） */
export type CompiledIntervalItem = Readonly<{
  instance: MarkInstance;
  occurrenceIndex?: number;
  geometry: CellGeometry;
  seriesValue?: unknown;
}>;

/** 区间图元编译产物 */
export type CompiledIntervalMark = Readonly<{
  kind: 'interval';
  mark: IRPlotIntervalMark;
  markIndex: number;
  /** 标识本区间图元走自定义 `projectCell` 还是默认轮廓采样（决定定位器读取未污染锚点或 post-writer 节点位置） */
  locationSource: 'projectCell' | 'defaultContour';
  /** 是否声明了显式 `encodings.series`（仅此时允许系列回退） */
  hasExplicitSeries: boolean;
  items: ReadonlyArray<CompiledIntervalItem>;
}>;

/** 编译后的单条路径分段（含代表行索引与跨缺值桥段标记） */
export type CompiledPathSegment = Readonly<{
  rows: Array<DataRecord>;
  curve: CompiledPathCurve;
  bridgesNulls?: boolean;
  representativeRowIndex?: number;
}>;

/** 编译后的单个路径系列分组 */
export type CompiledPathSeriesGroup = Readonly<{
  series: string | number;
  segments: ReadonlyArray<CompiledPathSegment>;
}>;

/** 路径图元在 `anchorId` 启用时于编译期预投影的坐标锚点 */
export type CompiledPathAnchorPoint = Readonly<{
  transformedIndex: number;
  row: DataRecord;
  position: Position;
}>;

/** 路径图元编译产物 */
export type CompiledPathMark = Readonly<{
  kind: 'path';
  mark: IRPlotPathMark;
  markIndex: number;
  hasConnectNullsStyle: boolean;
  mode: 'single' | 'series';
  segments: ReadonlyArray<CompiledPathSegment>;
  seriesGroups: ReadonlyArray<CompiledPathSeriesGroup>;
  anchorPoints: ReadonlyArray<CompiledPathAnchorPoint>;
}>;

/** 混合端点模式下单端的编译态表示（保留缺失态，确保下沉层先解析两端符号目标再跳过缺测坐标） */
export type CompiledLinkEndpoint =
  | Readonly<{ kind: 'position'; position: Position }>
  | Readonly<{ kind: 'missing' }>
  | Readonly<{ kind: 'mark'; reference: IRPlotMarkTarget }>;

/** 坐标投影链接单实例编译产物 */
export type CompiledLinkCommandsItem = Readonly<{
  instance: MarkInstance;
  occurrenceIndex?: number;
  commands: ReadonlyArray<PathCommand>;
}>;

/** 含符号图元目标的链接单实例编译产物 */
export type CompiledLinkEndpointsItem = Readonly<{
  instance: MarkInstance;
  occurrenceIndex?: number;
  from: CompiledLinkEndpoint;
  to: CompiledLinkEndpoint;
}>;

/** 显式 steps 链接单实例编译产物 */
export type CompiledLinkStepsItem = Readonly<{
  instance: MarkInstance;
  occurrenceIndex?: number;
}>;

/** 链接图元编译产物（区分显式 steps、混合符号端点与坐标投影命令三种形态） */
export type CompiledLinkMark =
  | Readonly<{
      kind: 'link';
      mode: 'steps';
      mark: IRPlotLinkMark;
      markIndex: number;
      frame: CoordinateFrame;
      items: ReadonlyArray<CompiledLinkStepsItem>;
    }>
  | Readonly<{
      kind: 'link';
      mode: 'endpoints';
      mark: IRPlotLinkMark;
      markIndex: number;
      items: ReadonlyArray<CompiledLinkEndpointsItem>;
    }>
  | Readonly<{
      kind: 'link';
      mode: 'commands';
      mark: IRPlotLinkMark;
      markIndex: number;
      items: ReadonlyArray<CompiledLinkCommandsItem>;
    }>;

/** 四类内置图元编译产物的判别联合 */
export type CompiledMark = CompiledPointMark | CompiledIntervalMark | CompiledPathMark | CompiledLinkMark;

/** 格式化坐标系不支持指定图元时的统一 fail-loud 错误文案 */
export const formatUnsupportedMarkMessage = (markType: string, frameType: string): string =>
  `plot: ${markType} mark is not supported under the ${frameType} coordinate system (this coordinate system does not provide the geometry for ${markType} marks this round)`;
