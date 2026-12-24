import type { IRNode, IRPath, IRScope } from '@retikz/core';
import type { JsonValue, ValueOf, WithOptionalProperties } from '@retikz/foundation';

import type { IRPlotChannel, IRPlotMark } from '../../schemas';
import type { DimensionRole } from '../coordinate';
import type {
  ChannelBindingResolver,
  ChannelDefinitionResolveContext,
  ChannelOutputSpace,
  ChannelResolution,
  LabelChannelTarget,
  LabelHost,
  MarkChannelResolution,
  NodeChannelDeliveryContext,
  PathChannelDeliveryContext,
  PositionScalePolicy,
  ScopeChannelDeliveryContext,
  ScopeChannelResolution,
} from './types';

/** 通道 definition 类型 */
export const ChannelDefinitionKind = {
  /** 位置通道：由坐标系 role 消费 */
  Position: 'position',
  /** 附属标签的字段外观通道 */
  Label: 'label',
  /** Mark 通道：解析后交给 mark definition 按图元语义消费 */
  Mark: 'mark',
  /** Scope 通道：解析后直接交付到 core IRScope 级联属性或 defaults 默认配置 */
  Scope: 'scope',
  /** Node 通道：解析后直接交付到 core IRNode 属性 */
  Node: 'node',
  /** Path 通道：解析后直接交付到 core IRPath 属性 */
  Path: 'path',
} as const;

/** 通道 definition 类型值 */
export type ChannelDefinitionKind = ValueOf<typeof ChannelDefinitionKind>;

/**
 * 通道 definition 的公共基座
 * @template TKind 决定通道消费方式的类型判别值
 */
type BaseChannelDefinition<TKind extends ChannelDefinitionKind> = {
  /** 通道注册键 */
  channel: string;
  /** 通道类型：position / label / mark / scope / node / path */
  kind: TKind;
};

/** 位置通道定义：角色由 CoordinateDefinition.roles 提供，本 definition 只承接统一命名和绑定读取 */
export type PositionChannelDefinition = BaseChannelDefinition<typeof ChannelDefinitionKind.Position> & {
  /** 该位置通道明确接受的数学映射及消费策略 */
  scales?: Readonly<Partial<Record<string, PositionScalePolicy>>>;
  /** 坐标系 role 名 */
  role: DimensionRole;
  /** 从 mark 上读取该位置角色的 channel 绑定 */
  pick: ChannelBindingResolver;
};

/**
 * Mark 通道定义：解析成 MarkChannels.values/defaults，供 mark definition 消费
 * @template T 通道解析、传递或整层共享的视觉值类型
 */
export type MarkChannelDefinition<T extends JsonValue = JsonValue> = BaseChannelDefinition<
  typeof ChannelDefinitionKind.Mark
> & {
  /** 结合数据上下文与图元绑定，返回逐行解析器及可选图例描述；无绑定时返回 undefined */
  resolve: (ctx: ChannelDefinitionResolveContext, mark: IRPlotMark) => MarkChannelResolution<T> | undefined;
};

/**
 * Node 通道定义（运行时对象，不进 IR）
 * @description 解析通道值后直接落到 core IRNode 既有属性。`size`、`shape`、`opacity` 这类点图元属性属于这一类
 * @template T 通道解析、传递或整层共享的视觉值类型
 */
export type NodeChannelDefinition<T extends JsonValue = JsonValue> = BaseChannelDefinition<
  typeof ChannelDefinitionKind.Node
> & {
  /** 输出空间与默认范围或调色板 */
  output: ChannelOutputSpace;
  /** 图例呈现形式（如 `size` 对应分级符号、`opacity` 对应连续色带、`shape` 对应符号）；无图例时省略 */
  legend?: 'swatch' | 'ramp' | 'size' | 'symbol';
  /** 结合数据上下文与图元绑定，返回逐行解析器及可选图例描述；无绑定时返回 undefined */
  resolve: (ctx: ChannelDefinitionResolveContext, mark: IRPlotMark) => ChannelResolution<T> | undefined;
  /**
   * 把逐行解析值落到 core IRNode 的既有属性
   * @description 不写 position / 几何；新渲染能力应先下沉到 core
   */
  deliver: (node: IRNode, value: T, context: NodeChannelDeliveryContext) => void;
};

/**
 * Scope 通道定义（运行时对象，不进 IR）
 * @description 用于一一落到 core IRScope 既有属性，或写入 `defaults.style` / `defaults.node` / `defaults.path` / `defaults.label` / `defaults.arrow`。
 *   它表达“这一层共享默认值”；逐 datum 的属性应使用 NodeChannelDefinition / PathChannelDefinition
 * @template T 通道解析、传递或整层共享的视觉值类型
 */
export type ScopeChannelDefinition<T extends JsonValue = JsonValue> = BaseChannelDefinition<
  typeof ChannelDefinitionKind.Scope
> & {
  /** 输出空间 + 默认范围 / 调色板 */
  output: ChannelOutputSpace;
  /** legend 形态；无 legend 的通道省略 */
  legend?: 'swatch' | 'ramp' | 'size' | 'symbol';
  /** 结合数据上下文与图元绑定，返回整层共享值及可选图例描述；无绑定时返回 undefined */
  resolve: (ctx: ChannelDefinitionResolveContext, mark: IRPlotMark) => ScopeChannelResolution<T> | undefined;
  /** 把解析值落到 core IRScope 的既有属性或 defaults 默认配置 */
  deliver: (scope: IRScope, value: T, context: ScopeChannelDeliveryContext) => void;
};

/**
 * Path 通道定义（运行时对象，不进 IR）
 * @description 用于一一落到 core IRPath 既有标量属性的通道，例如 strokeWidth / opacity 这类路径级属性。
 *   `color` 这种不同 mark 会映射到 node fill、path stroke 或 path fill 的通道应保持为 MarkChannelDefinition
 * @template T 通道解析、传递或整层共享的视觉值类型
 */
export type PathChannelDefinition<T extends JsonValue = JsonValue> = BaseChannelDefinition<
  typeof ChannelDefinitionKind.Path
> & {
  /** 输出空间与默认范围或调色板 */
  output: ChannelOutputSpace;
  /** 图例呈现形式（如 `opacity` 对应连续色带、`strokeWidth` 对应分级符号）；无图例时省略 */
  legend?: 'swatch' | 'ramp' | 'size' | 'symbol';
  /** 结合数据上下文与图元绑定，返回逐行解析器及可选图例描述；无绑定时返回 undefined */
  resolve: (ctx: ChannelDefinitionResolveContext, mark: IRPlotMark) => ChannelResolution<T> | undefined;
  /** 把逐行解析值落到 core IRPath 的既有属性 */
  deliver: (path: IRPath, value: T, context: PathChannelDeliveryContext) => void;
};

/** 标签字段通道定义，内置与自定义共用注册、解析和投递入口 */
export type LabelChannelDefinition = BaseChannelDefinition<typeof ChannelDefinitionKind.Label> & {
  /** 允许消费本通道的标签宿主 */
  hosts: ReadonlyArray<LabelHost>;
  /** 根据字段绑定与宿主解析逐行值 */
  resolve: (
    context: ChannelDefinitionResolveContext,
    binding: IRPlotChannel,
    host: LabelHost,
    mark: IRPlotMark,
  ) => ChannelResolution<JsonValue>;
  /** 将确定值写入 Core 标签 */
  deliver: (label: LabelChannelTarget, value: JsonValue, host: LabelHost) => void;
};

/**
 * 通道定义：所有通道类型共用的 registry 元素
 * @template T 通道解析、传递或整层共享的视觉值类型
 */
export type ChannelDefinition<T extends JsonValue = JsonValue> =
  | LabelChannelDefinition
  | PositionChannelDefinition
  | MarkChannelDefinition<T>
  | ScopeChannelDefinition<T>
  | NodeChannelDefinition<T>
  | PathChannelDefinition<T>;

/**
 * 定义通用通道，按 `kind` 决定解析后进入 position、label、mark、scope、node 或 path 消费路径
 * @template T 原样返回的具体通道定义类型
 * @param definition 包含种类判别、绑定读取或解析回调的通道定义
 * @returns 原样返回传入的通道定义对象
 */
export const defineChannel = <T extends ChannelDefinition>(definition: T): T => definition;

/**
 * 定义一个 Scope 通道（保留 resolve / deliver 的输出强类型）
 * @template T 通道解析、传递或整层共享的视觉值类型
 * @param definition 通道定义；kind 可省略，返回时固定为对应种类
 * @returns 补充种类判别后的新定义对象；回调保持原引用
 */
export const defineScopeChannel = <T extends JsonValue>(
  definition: WithOptionalProperties<ScopeChannelDefinition<T>, 'kind'>,
): ScopeChannelDefinition<T> => ({ ...definition, kind: ChannelDefinitionKind.Scope });

/**
 * 定义一个 Node 通道（对齐 defineScale / defineCoordinate / defineDataTransform；保留 resolve / deliver 的输出强类型）
 * @template T 通道解析、传递或整层共享的视觉值类型
 * @param definition 通道定义；kind 可省略，返回时固定为对应种类
 * @returns 补充种类判别后的新定义对象；回调保持原引用
 */
export const defineNodeChannel = <T extends JsonValue>(
  definition: WithOptionalProperties<NodeChannelDefinition<T>, 'kind'>,
): NodeChannelDefinition<T> => ({ ...definition, kind: ChannelDefinitionKind.Node });

/**
 * 定义一个 Path 通道（对齐 defineNodeChannel；保留 resolve / deliver 的输出强类型）
 * @template T 通道解析、传递或整层共享的视觉值类型
 * @param definition 通道定义；kind 可省略，返回时固定为对应种类
 * @returns 补充种类判别后的新定义对象；回调保持原引用
 */
export const definePathChannel = <T extends JsonValue>(
  definition: WithOptionalProperties<PathChannelDefinition<T>, 'kind'>,
): PathChannelDefinition<T> => ({ ...definition, kind: ChannelDefinitionKind.Path });

/** registry / options 注入用的通用宽类型 */
export type AnyChannelDefinition =
  | LabelChannelDefinition
  | PositionChannelDefinition
  | {
      /** 在通道注册表中唯一的名称 */
      channel: string;
      /** 决定通道由 mark 消费还是交付给 Node、Scope 或 Path */
      kind: typeof ChannelDefinitionKind.Mark;
      /** 结合数据上下文与图元绑定解析通道；无绑定时可返回 undefined */
      resolve: (
        context: ChannelDefinitionResolveContext,
        mark: IRPlotMark,
      ) => MarkChannelResolution<JsonValue> | undefined;
    }
  | {
      /** 在通道注册表中唯一的名称 */
      channel: string;
      /** 决定通道由 mark 消费还是交付给 Node、Scope 或 Path */
      kind: typeof ChannelDefinitionKind.Node;
      /** 视觉值的输出种类与数值范围或符号候选 */
      output: ChannelOutputSpace;
      /** 该通道用于图例展示的视觉形式 */
      legend?: 'swatch' | 'ramp' | 'size' | 'symbol';
      /** 结合数据上下文与图元绑定解析通道；无绑定时可返回 undefined */
      resolve: (context: ChannelDefinitionResolveContext, mark: IRPlotMark) => ChannelResolution<JsonValue> | undefined;
      /** 把已解析的视觉值写入对应 Core 宿主的已有属性 */
      deliver: (node: IRNode, value: never, context: NodeChannelDeliveryContext) => void;
    }
  | {
      /** 在通道注册表中唯一的名称 */
      channel: string;
      /** 决定通道由 mark 消费还是交付给 Node、Scope 或 Path */
      kind: typeof ChannelDefinitionKind.Scope;
      /** 视觉值的输出种类与数值范围或符号候选 */
      output: ChannelOutputSpace;
      /** 该通道用于图例展示的视觉形式 */
      legend?: 'swatch' | 'ramp' | 'size' | 'symbol';
      /** 结合数据上下文与图元绑定解析通道；无绑定时可返回 undefined */
      resolve: (
        context: ChannelDefinitionResolveContext,
        mark: IRPlotMark,
      ) => ScopeChannelResolution<JsonValue> | undefined;
      /** 把已解析的视觉值写入对应 Core 宿主的已有属性 */
      deliver: (scope: IRScope, value: never, context: ScopeChannelDeliveryContext) => void;
    }
  | {
      /** 在通道注册表中唯一的名称 */
      channel: string;
      /** 决定通道由 mark 消费还是交付给 Node、Scope 或 Path */
      kind: typeof ChannelDefinitionKind.Path;
      /** 视觉值的输出种类与数值范围或符号候选 */
      output: ChannelOutputSpace;
      /** 该通道用于图例展示的视觉形式 */
      legend?: 'swatch' | 'ramp' | 'size' | 'symbol';
      /** 结合数据上下文与图元绑定解析通道；无绑定时可返回 undefined */
      resolve: (context: ChannelDefinitionResolveContext, mark: IRPlotMark) => ChannelResolution<JsonValue> | undefined;
      /** 把已解析的视觉值写入对应 Core 宿主的已有属性 */
      deliver: (path: IRPath, value: never, context: PathChannelDeliveryContext) => void;
    };

/**
 * 定义标签字段通道，复用统一通道注册、解析与投递链路
 * @param definition 标签通道定义；`kind` 可省略，返回时固定为 `ChannelDefinitionKind.Label`
 * @returns 补充种类判别后的标签通道定义对象
 */
export const defineLabelChannel = (
  definition: WithOptionalProperties<LabelChannelDefinition, 'kind'>,
): LabelChannelDefinition => ({ ...definition, kind: ChannelDefinitionKind.Label });
