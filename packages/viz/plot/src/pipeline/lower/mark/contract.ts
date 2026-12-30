import type {
  CssColorValue,
  IRChild,
  IRGraphicStyle,
  IRNode,
  IRNodeLabel,
  IRPaintValue,
  IRPath,
  IRPathLabel,
  IRScope,
  IRStep,
  IRTextBlock,
} from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { JsonObject, JsonValue, NonEmptyReadonlyArray } from '@retikz/foundation';
import type { Position } from '@retikz/math';

import type { CellGeometry, CoordinateFrame, MappedRoleValue, MarkInstance } from '../../../contract';
import type {
  IRPlotIntervalMark,
  IRPlotLinkMark,
  IRPlotMark,
  IRPlotPathMark,
  IRPlotPointMark,
  PlotMark,
} from '../../../schemas';
import type { DimensionRole } from '../../../shared';

type RequireAtLeastOne<TObject, TKeys extends keyof TObject = keyof TObject> = TKeys extends keyof TObject
  ? Required<Pick<TObject, TKeys>> & Partial<Omit<TObject, TKeys>>
  : never;

type NodePlotMark = typeof PlotMark.Point | typeof PlotMark.Interval;
type PathPlotMark = typeof PlotMark.Path | typeof PlotMark.Link;
type RawMarkLowerParams = Readonly<JsonObject> | undefined;

/** 分布替换联合上下文中的 `params` 字段，完整保留各分支专有成员 */
type WithMarkLowerParams<TContext, TParams> = TContext extends unknown
  ? Omit<TContext, 'params'> & Readonly<{ params: TParams }>
  : never;

/** 单个数据实例项的补丁上下文（Point / Interval / Link） */
export type MarkLowerDatumPatchContext<TMark extends IRPlotMark = IRPlotMark> = Readonly<{
  /** 正在下沉的图元声明 */
  mark: TMark;
  /** 图元在 Plot `marks` 中的声明索引 */
  markIndex: number;
  /** 当前项在编译项数组中的 0-based 索引 */
  itemIndex: number;
  /** 当前几何目标对应的数据实例身份 */
  instance: MarkInstance;
  /** 当前项对应的数据行（独立无数据实例为 `undefined`） */
  row: DataRecord | undefined;
  /** 当前面板的坐标系运行时帧 */
  frame: CoordinateFrame;
  /** 来自 `mark.lower.params` 的只读参数 */
  params: RawMarkLowerParams;
  /** 懒求值当前项（自动绑定精确行游标）指定主通道值 */
  channel: (name: string) => JsonValue | undefined;
  /** 懒求值当前项（自动绑定精确行游标）指定附属标签通道值 */
  labelChannel: (labelIndex: number, name: string) => JsonValue | undefined;
  /** 合并 Core 图形样式（含 `opacity` 各通道因子的权威合并语义） */
  mergeGraphicStyle: (base: IRGraphicStyle | undefined, patch: IRGraphicStyle) => IRGraphicStyle;
}>;

/** 路径分段的补丁上下文（Path 多行分段，不虚构单行 MarkInstance） */
export type MarkLowerPathSegmentPatchContext = Readonly<{
  /** 正在下沉的路径图元声明 */
  mark: IRPlotPathMark;
  /** 图元在 Plot `marks` 中的声明索引 */
  markIndex: number;
  /** 当前分段在 `compiled.segments` 中的 0-based 索引 */
  segmentIndex: number;
  /** 当前分段包含的数据行序列 */
  rows: ReadonlyArray<DataRecord>;
  /** 分段代表行（`rows[0]`） */
  row: DataRecord | undefined;
  /** 当前分段所属系列标识（非系列模式省略） */
  series?: string | number;
  /** 当前面板的坐标系运行时帧 */
  frame: CoordinateFrame;
  /** 来自 `mark.lower.params` 的只读参数 */
  params: RawMarkLowerParams;
  /** 懒求值代表行（自动绑定 `representativeRowIndex` 游标）指定主通道值 */
  channel: (name: string) => JsonValue | undefined;
  /** 懒求值代表行指定附属标签通道值 */
  labelChannel: (labelIndex: number, name: string) => JsonValue | undefined;
  /** 合并 Core 图形样式（含 `opacity` 各通道因子的权威合并语义） */
  mergeGraphicStyle: (base: IRGraphicStyle | undefined, patch: IRGraphicStyle) => IRGraphicStyle;
}>;

/** 节点类图元（Point / Interval）的补丁上下文 */
export type MarkLowerNodePatchContext = MarkLowerDatumPatchContext<IRPlotPointMark | IRPlotIntervalMark>;

/** 路径类图元（Path 分段 / Link 实例）的补丁上下文 */
export type MarkLowerPathPatchContext = MarkLowerPathSegmentPatchContext | MarkLowerDatumPatchContext<IRPlotLinkMark>;

/** 各内置图元完成领域编译与目标解析后的只读几何输入 */
export type MarkLowerCompiledInputByType = {
  /** 点图元编译后的项列表与定向角色 */
  point: Readonly<{
    orientationRole?: DimensionRole;
    items: ReadonlyArray<
      Readonly<{
        instance: MarkInstance;
        key: string;
        occurrenceIndex?: number;
        position: Position;
        mappedValues?: ReadonlyArray<MappedRoleValue> | null;
      }>
    >;
  }>;
  /** 区间图元编译后的投影单元列表 */
  interval: Readonly<{
    locationSource: 'projectCell' | 'defaultContour';
    items: ReadonlyArray<
      Readonly<{
        instance: MarkInstance;
        occurrenceIndex?: number;
        geometry: CellGeometry;
        seriesValue?: unknown;
      }>
    >;
  }>;
  /** 路径图元编译并转为 Core `IRStep[]` 后的分段列表 */
  path: Readonly<{
    hasConnectNullsStyle: boolean;
    mode: 'single' | 'series';
    segments: ReadonlyArray<
      Readonly<{
        series?: string | number;
        rows: ReadonlyArray<DataRecord>;
        steps: ReadonlyArray<IRStep>;
        bridgesNulls?: boolean;
        representativeRowIndex?: number;
      }>
    >;
  }>;
  /** 连线图元完成符号目标解析与缺测端点过滤后的项列表 */
  link: Readonly<{
    items: ReadonlyArray<
      Readonly<{
        instance: MarkInstance;
        occurrenceIndex?: number;
        steps: ReadonlyArray<IRStep>;
      }>
    >;
  }>;
};

/** 完整下沉上下文（内置四类图元与外部 `replace` 定义完全共用；不暴露原始 evaluator 与内部 collector） */
export type MarkLowerContext<TMarkType extends PlotMark = PlotMark, TParams = RawMarkLowerParams> = Readonly<{
  /** 正在下沉的图元声明 */
  mark: Extract<IRPlotMark, { type: TMarkType }>;
  /** 图元在 Plot `marks` 中的声明索引 */
  markIndex: number;
  /** 当前面板的坐标系运行时帧 */
  frame: CoordinateFrame;
  /** 当前图元完成领域编译与前置解析后的只读几何输入 */
  compiled: MarkLowerCompiledInputByType[TMarkType];
  /** 来自 `mark.lower.params`（或经 `parseParams` 校验收窄后）的只读参数 */
  params: TParams;
  /** 当前图层未绑定颜色时的默认系列色 */
  defaultColor?: CssColorValue;
  /** 解析期确定的未编码共享静态样式默认值 */
  scopeStyle?: IRGraphicStyle;
  /** 按编译项或分段索引懒求值主通道（自动绑定该项精确诊断行游标） */
  readItemChannel: (itemIndex: number, name: string) => JsonValue | undefined;
  /** 按编译项或分段索引懒求值附属标签通道（自动绑定该项精确诊断行游标） */
  readItemLabelChannel: (itemIndex: number, labelIndex: number, name: string) => JsonValue | undefined;
  /** 读取当前项主文本（如 Point 文本图元） */
  readItemText: (itemIndex: number) => IRTextBlock | undefined;
  /** 读取当前项指定附属标签文本 */
  readItemLabelText: (itemIndex: number, labelIndex: number) => IRTextBlock | undefined;
  /** 仅 `path` 可用：按分段代表行（绑定 `representativeRowIndex`）求值 `fill` / `stroke` 通道与静态属性优先级 */
  readSegmentPaint?: (
    segmentIndex: number,
    channel: 'fill' | 'stroke',
    fallback?: () => IRPaintValue | undefined,
  ) => IRPaintValue | undefined;
  /** 合并 Core 图形样式（含 `opacity` 各通道因子的权威合并语义） */
  mergeGraphicStyle: (base: IRGraphicStyle | undefined, patch: IRGraphicStyle) => IRGraphicStyle;
}>;

/** 已发射附属标签及其原始声明索引（兼容节点、路径与 Ribbon `kindOptions.label`） */
export type MarkLowerEmittedLabel = Readonly<{
  /** 对应 `properties.label` / `encodings.label` 的原始 0-based 声明索引 */
  index: number;
  /** 已写入 Core IR 中的目标标签对象引用 */
  label: IRNodeLabel | IRPathLabel;
}>;

/** 单条数据项或路径分段的结构化下沉输出条目 */
export type MarkLowerEmittedEntry = Readonly<{
  /** 对应 `compiled.items` 或 `compiled.segments` 的 0-based 索引（不得越界或重复） */
  itemIndex: number;
  /** 产出的单个或多个 Core IR 子元素（数组不得为空） */
  children: IRChild | NonEmptyReadonlyArray<IRChild>;
  /** 可选已发射附属标签及原始索引列表，供 `patch.nodeLabel` / `patch.pathLabel` 精准定位 */
  labels?: ReadonlyArray<MarkLowerEmittedLabel>;
  /** 可选显式正向定位坐标（省略时由框架从首项有效数组 position / 首条 move 推导） */
  locatorPosition?: Position;
  /** 多子元素时显式指定承接 `anchorId` 与 `datumProvenance` 的主节点（须位于当前 `children` 中） */
  anchorTarget?: IRNode;
  /** 可选已渲染系列标识 */
  series?: string | number;
}>;

/** 可选分组作用域输出（支持按色提升 `defaults` 与按系列分组） */
export type MarkLowerEmittedGroup = Readonly<{
  /** 分组子作用域的默认样式与属性 */
  defaults?: IRScope['defaults'];
  /** 分组对应的系列标识（如有） */
  series?: string | number;
  /** 分组内包含的已发射条目 */
  entries: ReadonlyArray<MarkLowerEmittedEntry>;
}>;

/** `mode: 'replace'` 完整下沉器的统一结构化输出（支持顶层 `defaults` 与分组子作用域 `defaults` 两级结构） */
export type MarkLowerOutput =
  | null
  | ReadonlyArray<MarkLowerEmittedEntry>
  | Readonly<{
      defaults?: IRScope['defaults'];
      entries: ReadonlyArray<MarkLowerEmittedEntry>;
      groups?: never;
    }>
  | Readonly<{
      defaults?: IRScope['defaults'];
      groups: ReadonlyArray<MarkLowerEmittedGroup>;
      entries?: never;
    }>;

type NodePatchHandlers<TParams> = RequireAtLeastOne<{
  node?: (node: IRNode, context: WithMarkLowerParams<MarkLowerNodePatchContext, TParams>) => void;
  nodeLabel?: (
    label: IRNodeLabel,
    context: WithMarkLowerParams<MarkLowerNodePatchContext, TParams> & Readonly<{ labelIndex: number }>,
  ) => void;
}>;

type PathPatchHandlers<TParams> = RequireAtLeastOne<{
  path?: (path: IRPath, context: WithMarkLowerParams<MarkLowerPathPatchContext, TParams>) => void;
  pathLabel?: (
    label: IRPathLabel,
    context: WithMarkLowerParams<MarkLowerPathPatchContext, TParams> & Readonly<{ labelIndex: number }>,
  ) => void;
}>;

type PatchMarkLowerBody<TParams> =
  | Readonly<{
      /** 下沉器全局唯一注册名 */
      name: string;
      /** 局部补丁模式：先运行内置下沉器，再对产物执行补丁回调 */
      mode: 'patch';
      /** 可选适用图元范围；省略时由 `patch` 宿主槽位决定 */
      marks?: NonEmptyReadonlyArray<NodePlotMark>;
      /** 节点宿主补丁处理器（至少声明 `node` 或 `nodeLabel` 之一，禁止混入路径宿主处理器） */
      patch: NodePatchHandlers<TParams> & Readonly<{ path?: never; pathLabel?: never }>;
    }>
  | Readonly<{
      /** 下沉器全局唯一注册名 */
      name: string;
      /** 局部补丁模式：先运行内置下沉器，再对产物执行补丁回调 */
      mode: 'patch';
      /** 可选适用图元范围；省略时由 `patch` 宿主槽位决定 */
      marks?: NonEmptyReadonlyArray<PathPlotMark>;
      /** 路径宿主补丁处理器（至少声明 `path` 或 `pathLabel` 之一，禁止混入节点宿主处理器） */
      patch: PathPatchHandlers<TParams> & Readonly<{ node?: never; nodeLabel?: never }>;
    }>
  | Readonly<{
      /** 下沉器全局唯一注册名 */
      name: string;
      /** 局部补丁模式：先运行内置下沉器，再对产物执行补丁回调 */
      mode: 'patch';
      /** 可选适用图元范围；省略时适用于所有四类图元 */
      marks?: NonEmptyReadonlyArray<PlotMark>;
      /** 同时支持节点与路径宿主的补丁处理器 */
      patch: NodePatchHandlers<TParams> & PathPatchHandlers<TParams>;
    }>;

/** 局部插入（`patch`）下沉定义（已由 `defineMarkLower` 闭包封装可选 `parseParams`，对外统一消费 `RawMarkLowerParams`） */
export type PatchMarkLowerDefinition = PatchMarkLowerBody<RawMarkLowerParams>;

/** 完整下沉 / 完全自定义（`replace`）定义（按 `PlotMark` 分发以强绑定 `mark` 与 `compiled`，已由 `defineMarkLower` 闭包封装可选 `parseParams`） */
export type ReplaceMarkLowerDefinition<TMarkType extends PlotMark = PlotMark> = TMarkType extends PlotMark
  ? Readonly<{
      /** 下沉器全局唯一注册名 */
      name: string;
      /** 完整替换模式：由 `lower` 全权产出结构化 Core IR 条目与分组 */
      mode: 'replace';
      /** 绑定的单一内置图元类型 */
      mark: TMarkType;
      /** 将编译后的图元几何与通道下沉为结构化 Core IR 输出 */
      lower: (context: MarkLowerContext<TMarkType, RawMarkLowerParams>) => MarkLowerOutput;
    }>
  : never;

/** 图元下沉定义（内置与外部一等公民共用） */
export type MarkLowerDefinition<TMarkType extends PlotMark = PlotMark> =
  | PatchMarkLowerDefinition
  | ReplaceMarkLowerDefinition<TMarkType>;

/** 异构注册表存储的宽类型定义（零类型擦除、不暴露 `parseParams`，天然免疫裸对象错配与对象展开替换） */
export type AnyMarkLowerDefinition = MarkLowerDefinition<PlotMark>;

/** 内部统一补丁处理器形态 */
export type MarkLowerPatchHandlers = Partial<{
  node: (node: IRNode, context: MarkLowerNodePatchContext) => void;
  nodeLabel: (label: IRNodeLabel, context: MarkLowerNodePatchContext & Readonly<{ labelIndex: number }>) => void;
  path: (path: IRPath, context: MarkLowerPathPatchContext) => void;
  pathLabel: (label: IRPathLabel, context: MarkLowerPathPatchContext & Readonly<{ labelIndex: number }>) => void;
}>;

type ParsedHandlerMeta<TKey extends keyof MarkLowerPatchHandlers = keyof MarkLowerPatchHandlers> = Readonly<{
  parseParams: (raw: RawMarkLowerParams) => unknown;
  bind: (parsed: unknown) => NonNullable<MarkLowerPatchHandlers[TKey]>;
}>;

const PARSED_HANDLER_META = new WeakMap<(...args: Array<never>) => void, ParsedHandlerMeta>();

/**
 * 内部辅助：为单次图元下沉按 parser 身份仅解析一次 `parseParams` 并返回已绑定参数的补丁处理器集合
 * （支持外层对象展开与嵌套 `patch` 展开副本，保证单次图元下沉不重复解析）
 * @param definition 已注册的 `patch` 下沉定义
 * @param rawParams 来自 `mark.lower.params` 的原始 JSON 参数
 * @returns 当前图元下沉周期内可直接调用的补丁处理器集合
 */
export const bindMarkLowerPatchHandlers = (
  definition: PatchMarkLowerDefinition,
  rawParams: RawMarkLowerParams,
): MarkLowerPatchHandlers => {
  const source = definition.patch as MarkLowerPatchHandlers;
  let parsedByParser: Map<(raw: RawMarkLowerParams) => unknown, unknown> | undefined;
  let bound: MarkLowerPatchHandlers | undefined;

  const bindSlot = <TKey extends keyof MarkLowerPatchHandlers>(key: TKey): void => {
    const handler = source[key];
    if (handler === undefined) return;
    const meta = PARSED_HANDLER_META.get(handler);
    if (meta === undefined) return;
    parsedByParser ??= new Map();
    let parsed: unknown;
    if (parsedByParser.has(meta.parseParams)) {
      parsed = parsedByParser.get(meta.parseParams);
    } else {
      parsed = meta.parseParams(rawParams);
      parsedByParser.set(meta.parseParams, parsed);
    }
    bound ??= { ...source };
    (bound as Record<string, unknown>)[key] = meta.bind(parsed);
  };

  bindSlot('node');
  bindSlot('nodeLabel');
  bindSlot('path');
  bindSlot('pathLabel');

  return bound ?? source;
};

/** 定义具名 Mark 下沉器（无 `parseParams` 的 `patch` 模式） */
export function defineMarkLower(
  definition: PatchMarkLowerBody<RawMarkLowerParams> & Readonly<{ parseParams?: never }>,
): PatchMarkLowerDefinition;
/** 定义具名 Mark 下沉器（带 `parseParams` 的 `patch` 模式，在编译期关联参数并在运行时不可逆闭包封装） */
export function defineMarkLower<TParams>(
  definition: PatchMarkLowerBody<TParams> & Readonly<{ parseParams: (raw: RawMarkLowerParams) => TParams }>,
): PatchMarkLowerDefinition;
/** 定义具名 Mark 下沉器（无 `parseParams` 的 `replace` 模式） */
export function defineMarkLower<TMarkType extends PlotMark>(
  definition: Readonly<{
    name: string;
    mode: 'replace';
    mark: TMarkType;
    parseParams?: never;
    lower: (context: MarkLowerContext<TMarkType, RawMarkLowerParams>) => MarkLowerOutput;
  }>,
): ReplaceMarkLowerDefinition<TMarkType>;
/** 定义具名 Mark 下沉器（带 `parseParams` 的 `replace` 模式，在编译期关联参数并在运行时不可逆闭包封装） */
export function defineMarkLower<TMarkType extends PlotMark, TParams>(
  definition: Readonly<{
    name: string;
    mode: 'replace';
    mark: TMarkType;
    parseParams: (raw: RawMarkLowerParams) => TParams;
    lower: (context: MarkLowerContext<TMarkType, TParams>) => MarkLowerOutput;
  }>,
): ReplaceMarkLowerDefinition<TMarkType>;
export function defineMarkLower(
  definition: Readonly<{
    name: string;
    mode: 'patch' | 'replace';
    mark?: PlotMark;
    marks?: NonEmptyReadonlyArray<PlotMark>;
    parseParams?: (raw: RawMarkLowerParams) => unknown;
    // Implementation signature bridges all 4 strict public overloads
    lower?: (context: never) => MarkLowerOutput;
    patch?: Readonly<{
      node?: (node: IRNode, context: never) => void;
      nodeLabel?: (label: IRNodeLabel, context: never) => void;
      path?: (path: IRPath, context: never) => void;
      pathLabel?: (label: IRPathLabel, context: never) => void;
    }>;
  }>,
): AnyMarkLowerDefinition {
  if (!definition.parseParams) {
    return definition as AnyMarkLowerDefinition;
  }

  const parseParams = definition.parseParams;

  if (definition.mode === 'replace') {
    const originalLower = definition.lower as (context: MarkLowerContext<PlotMark, unknown>) => MarkLowerOutput;
    return {
      name: definition.name,
      mode: 'replace',
      mark: definition.mark!,
      lower: (context: MarkLowerContext<PlotMark, RawMarkLowerParams>) => {
        const parsed = parseParams(context.params);
        return originalLower({ ...context, params: parsed });
      },
    };
  }

  const originalPatch = definition.patch as Partial<{
    node: (node: IRNode, context: WithMarkLowerParams<MarkLowerNodePatchContext, unknown>) => void;
    nodeLabel: (
      label: IRNodeLabel,
      context: WithMarkLowerParams<MarkLowerNodePatchContext, unknown> & Readonly<{ labelIndex: number }>,
    ) => void;
    path: (path: IRPath, context: WithMarkLowerParams<MarkLowerPathPatchContext, unknown>) => void;
    pathLabel: (
      label: IRPathLabel,
      context: WithMarkLowerParams<MarkLowerPathPatchContext, unknown> & Readonly<{ labelIndex: number }>,
    ) => void;
  }>;

  // Fallback closures ensure even unwrapped invocations run original `parseParams` safely,
  // while `PARSED_HANDLER_META` preserves once-per-mark parsing even across outer or nested `{ ...def, patch: { ...def.patch } }` spreads.
  const fallbackPatch: MarkLowerPatchHandlers = {};
  if (originalPatch.node) {
    const handler = originalPatch.node;
    const wrappedNode: NonNullable<MarkLowerPatchHandlers['node']> = (node, context) =>
      handler(node, { ...context, params: parseParams(context.params) });
    fallbackPatch.node = wrappedNode;
    PARSED_HANDLER_META.set(wrappedNode, {
      parseParams,
      bind: parsed => (node: IRNode, context: MarkLowerNodePatchContext) =>
        handler(node, { ...context, params: parsed }),
    });
  }
  if (originalPatch.nodeLabel) {
    const handler = originalPatch.nodeLabel;
    const wrappedNodeLabel: NonNullable<MarkLowerPatchHandlers['nodeLabel']> = (label, context) =>
      handler(label, { ...context, params: parseParams(context.params) });
    fallbackPatch.nodeLabel = wrappedNodeLabel;
    PARSED_HANDLER_META.set(wrappedNodeLabel, {
      parseParams,
      bind: parsed => (label: IRNodeLabel, context: MarkLowerNodePatchContext & Readonly<{ labelIndex: number }>) =>
        handler(label, { ...context, params: parsed }),
    });
  }
  if (originalPatch.path) {
    const handler = originalPatch.path;
    const wrappedPath: NonNullable<MarkLowerPatchHandlers['path']> = (path, context) =>
      handler(path, { ...context, params: parseParams(context.params) });
    fallbackPatch.path = wrappedPath;
    PARSED_HANDLER_META.set(wrappedPath, {
      parseParams,
      bind: parsed => (path: IRPath, context: MarkLowerPathPatchContext) =>
        handler(path, { ...context, params: parsed }),
    });
  }
  if (originalPatch.pathLabel) {
    const handler = originalPatch.pathLabel;
    const wrappedPathLabel: NonNullable<MarkLowerPatchHandlers['pathLabel']> = (label, context) =>
      handler(label, { ...context, params: parseParams(context.params) });
    fallbackPatch.pathLabel = wrappedPathLabel;
    PARSED_HANDLER_META.set(wrappedPathLabel, {
      parseParams,
      bind: parsed => (label: IRPathLabel, context: MarkLowerPathPatchContext & Readonly<{ labelIndex: number }>) =>
        handler(label, { ...context, params: parsed }),
    });
  }

  return {
    name: definition.name,
    mode: 'patch',
    ...(definition.marks ? { marks: definition.marks } : {}),
    patch: fallbackPatch,
  } as PatchMarkLowerDefinition;
}

/** 通过声明校验的单个图元下沉定义与原始参数 */
export type ValidatedMarkLower = Readonly<{
  definition: AnyMarkLowerDefinition;
  params: Readonly<JsonObject> | undefined;
}>;
