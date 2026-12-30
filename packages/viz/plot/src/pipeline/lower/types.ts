import type { IRChild, TextBlockMeasurer } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';

import type { CoordinateFrame, PlotWarning } from '../../contract';
import type { MarkChannelResolution, MarkDataView, PlotWarningReporter } from '../../resolve';
import type { PlotMark } from '../../schemas';
import type { CompiledPlotPlan, PlotCompileDefinitions, PlotCompileOptions } from '../compile';
import type { MarkProvenance } from '../provenance';
import type { AnchorRegistry, MarkTargetResolution } from './anchors';
import type { AnyMarkLowerDefinition, ValidatedMarkLower } from './mark/contract';

/** Plot 运行时完整扩展定义集合（扩展纯编译定义，在下沉层新增 `markLowers`） */
export type PlotDefinitions = PlotCompileDefinitions & {
  /** 自定义 Mark 下沉定义列表（与内置 `'point'`/`'interval'`/`'path'`/`'link'` 共用统一注册表） */
  markLowers?: ReadonlyArray<AnyMarkLowerDefinition>;
};

/** `createPlotCompositeDefinitions` 及各下沉入口的完整运行时选项 */
export type PlotsLoweringOptions = Omit<PlotCompileOptions, 'definitions'> & {
  /** 本次运行注入的扩展定义（含纯编译扩展与下沉层 `markLowers`） */
  definitions?: PlotDefinitions;
};

/** 下沉入口使用的布局环境选项（不写入 Plot IR） */
export type PlotLayoutOptions = PlotsLoweringOptions & {
  /** 当前 Core 编译环境的文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
};

/** 单个已下沉 datum 图元（Point / Interval / Link）的正向定位事实 */
export type RenderedDatumFact = Readonly<{
  position: Position;
  meta: JsonObject;
  id?: string;
  transformedIndex: number;
  markIndex: number;
}>;

/** 已下沉 Path 路径单条有限数值端点的正向系列定位事实 */
export type PathSeriesEndpointFact = Readonly<{
  position: Position;
  meta: JsonObject;
  markIndex: number;
}>;

/** 已下沉非空 Path 图层的正向结构定位事实（供 `locator.datum` 与无渲染命中时的 `locator.series` 使用） */
export type RenderedPathScopeFact = Readonly<{
  markDataView: MarkDataView;
  frame: CoordinateFrame;
  offset: Vector2;
  scopeContext?: JsonObject;
  /** 仅当声明了显式 `encodings.series` 且开启溯源时提供，用于过滤未实际绘出的单点系列 */
  renderedSeries?: ReadonlySet<string | number>;
  /** 仅当外部 `replace` 跳过至少一个编译分段时提供，用于按已发射分段覆盖行精确过滤定位与回退质心 */
  emittedRowIndices?: ReadonlySet<number>;
}>;

/** 带显式 `encodings.series` 的 Interval 图元编译期已投影几何事实（供无渲染命中时 `locator.series` 零重投影回退） */
export type CompiledIntervalSeriesScopeFact = Readonly<{
  markIndex: number;
  markType: PlotMark;
  scopeContext?: JsonObject;
  entries: ReadonlyArray<Readonly<{ seriesValue: unknown; anchorPosition: Position }>>;
}>;

/** 系列定位器在无渲染命中时按图元声明顺序消费的回退作用域条目 */
export type SeriesFallbackScopeFact =
  | Readonly<{ kind: 'path'; fact: RenderedPathScopeFact }>
  | Readonly<{ kind: 'interval'; fact: CompiledIntervalSeriesScopeFact }>;

/** 下沉阶段正向收集的全部定位事实集合 */
export type PlotLoweredFacts = Readonly<{
  datumFacts: ReadonlyArray<RenderedDatumFact>;
  pathSeriesFacts: ReadonlyArray<PathSeriesEndpointFact>;
  pathScopes: ReadonlyArray<RenderedPathScopeFact>;
  seriesFallbackScopes: ReadonlyArray<SeriesFallbackScopeFact>;
}>;

/** 下沉过程中由各图元发射器正向推送定位事实的收集器 */
export type PlotLocationCollector = Readonly<{
  recordDatumFact: (fact: RenderedDatumFact) => void;
  recordPathSeriesEndpoint: (fact: PathSeriesEndpointFact) => void;
  recordPathScope: (fact: RenderedPathScopeFact) => void;
  recordIntervalSeriesScope: (fact: CompiledIntervalSeriesScopeFact) => void;
  snapshot: () => PlotLoweredFacts;
}>;

/** 共享空定位事实快照（供不启用定位收集的下沉路径复用） */
export const EMPTY_LOWERED_FACTS: PlotLoweredFacts = Object.freeze({
  datumFacts: Object.freeze([]),
  pathSeriesFacts: Object.freeze([]),
  pathScopes: Object.freeze([]),
  seriesFallbackScopes: Object.freeze([]),
});

/** 创建一次 Plot 下沉使用的正向定位事实收集器 */
export const createPlotLocationCollector = (): PlotLocationCollector => {
  const datumFacts: Array<RenderedDatumFact> = [];
  const pathSeriesFacts: Array<PathSeriesEndpointFact> = [];
  const pathScopes: Array<RenderedPathScopeFact> = [];
  const seriesFallbackScopes: Array<SeriesFallbackScopeFact> = [];

  return {
    recordDatumFact: fact => {
      datumFacts.push(fact);
    },
    recordPathSeriesEndpoint: fact => {
      pathSeriesFacts.push(fact);
    },
    recordPathScope: fact => {
      pathScopes.push(fact);
      seriesFallbackScopes.push({ kind: 'path', fact });
    },
    recordIntervalSeriesScope: fact => {
      seriesFallbackScopes.push({ kind: 'interval', fact });
    },
    snapshot: () =>
      Object.freeze({
        datumFacts: Object.freeze(datumFacts),
        pathSeriesFacts: Object.freeze(pathSeriesFacts),
        pathScopes: Object.freeze(pathScopes),
        seriesFallbackScopes: Object.freeze(seriesFallbackScopes),
      }),
  };
};

/** 单个已编译图元下沉到 Core IR 所需的宿主上下文 */
export type CoreMarkLoweringContext = Readonly<{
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
  /** 已合并的内置与外部 Mark 下沉器注册表 */
  markLowerRegistry?: ReadonlyMap<string, AnyMarkLowerDefinition>;
  /** 已通过声明级校验的当前图元下沉定义与参数（省略时按 `markLowerRegistry` 现场查找校验） */
  resolvedMarkLower?: ValidatedMarkLower;
  /** 当前图元的完整通道解析结果（提供标签通道求值器、字段名与文本诊断绑定） */
  channelResolution?: MarkChannelResolution;
  /** 当前图元的运行期数据异常诊断上报器 */
  diagnostics?: PlotWarningReporter;
  /** 当前作用域外层容器（根 / 分面面板）继承的元数据 */
  containerMeta?: JsonObject;
  /** 当前坐标作用域上下文元数据 */
  scopeContext?: JsonObject;
  /** 当前作用域相对 Plot 根坐标系的平移偏移 */
  offset?: Vector2;
  /** 当前图元视图（供非空 Path 图层正向登记 `pathScope`） */
  markDataView?: MarkDataView;
  /** 当前作用域坐标帧（供非空 Path 图层正向登记 `pathScope`） */
  frame?: CoordinateFrame;
  /** 正向定位事实收集器（仅在需要定位能力时传入） */
  locationCollector?: PlotLocationCollector;
}>;

/** Plot 单次候选编译与 Core 下沉的完整产物 */
export type LoweredPlotCandidate = Readonly<{
  /** 下沉得到的 Core IR 根节点 */
  child: IRChild;
  /** 本次下沉消费的纯领域编译计划 */
  plan: CompiledPlotPlan;
  /** 正向收集的定位事实（未启用收集时为空事实集） */
  loweredFacts: PlotLoweredFacts;
  /** 本次候选编译与下沉封存后的不可变聚合告警列表 */
  warnings: ReadonlyArray<PlotWarning>;
}>;
