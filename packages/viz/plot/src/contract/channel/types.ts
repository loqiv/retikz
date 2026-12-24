import type { IRGraphicStyle, IRNode, IRNodeLabel, IRPath, IRPathLabel, IRShapeValue } from '@retikz/core';
import type {
  DataRecord,
  FieldMeasurementType,
  FieldModel,
  IRDataFieldDefinition,
  IRDataScalarValue,
  ScaleResolution,
  ScaleResolveContext,
} from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type { IRPlot, IRPlotChannel, IRPlotMark, IRPlotScaleOperation } from '../../schemas';
import type { PlotWarningReporter } from '../runtime';
import type { ChannelScaleResolution, ChannelScaleResolveContext } from '../scale';

/** 通道解析可见的 palette 默认值；由 IRPlot.defaultPlot 在 lowering 前解析 */
export type ChannelPaletteContext = {
  /** 分类 scale 默认颜色 */
  categorical: ReadonlyArray<string>;
  /** 无 color 编码的 mark / series 默认颜色 */
  series: ReadonlyArray<string>;
  /** 连续单向色阶默认 scheme */
  sequential: string;
  /** 发散色阶默认 scheme */
  diverging: string;
  /** 分类 shape 通道默认形状 */
  shape: ReadonlyArray<IRShapeValue>;
};

/**
 * 逐行通道值解析器；返回 undefined 表示该行不应用该通道
 * @template T 通道解析产出的视觉值类型
 * @param row 当前图元使用的数据行
 * @returns 该行的视觉值；undefined 表示该行不应用此通道
 */
export type ChannelValueResolver<T extends JsonValue = JsonValue> = (row: DataRecord) => T | undefined;

/**
 * 从当前数据行生成标签文本的运行时回调，不写入 IR
 * @param row 当前图元使用的数据行
 * @returns 该行的标签文本
 */
export type LabelResolver = (row: DataRecord) => string;

/** Node 通道交付上下文：definition 可据 mark / row / point 形态决定是否落值 */
export type NodeChannelDeliveryContext = {
  /** 正在下沉的 mark */
  mark: IRPlotMark;
  /** 当前真实数据行；独立实例没有数据行 */
  row: DataRecord | undefined;
  /** point mark 的具体 node 形态；文本点和 glyph 点的可写样式不同 */
  nodeKind: 'pointGlyph' | 'pointText' | 'cell';
};

/** 单个 Node 通道的逐行交付项：从数据行取值并落到 core IRNode */
export type NodeChannelDelivery = {
  /** 通道名（诊断 / 调试用；不参与 IR） */
  channel: string;
  /** 逐行通道值解析器；返回 undefined 时不覆盖静态基线属性 */
  resolver: ChannelValueResolver;
  /** 把解析值落到 core IRNode 的既有属性 */
  deliver: (node: IRNode, value: JsonValue, context: NodeChannelDeliveryContext) => void;
};

/** Path 通道交付上下文：definition 可据 mark / row 决定是否落值 */
export type PathChannelDeliveryContext = {
  /** 正在下沉的 mark */
  mark: IRPlotMark;
  /** 当前数据行；series / 聚合 path 暂以代表行传入 */
  row: DataRecord;
};

/** 单个 Path 通道的逐行交付项：从数据行取值并落到 core IRPath */
export type PathChannelDelivery = {
  /** 通道名（诊断 / 调试用；不参与 IR） */
  channel: string;
  /** 逐行通道值解析器；返回 undefined 时不覆盖静态基线属性 */
  resolver: ChannelValueResolver;
  /** 把解析值落到 core IRPath 的既有属性 */
  deliver: (path: IRPath, value: JsonValue, context: PathChannelDeliveryContext) => void;
};

/** Label 通道交付上下文：提供所属图元、当前行与标签索引 */
export type LabelChannelDeliveryContext = {
  /** 正在下沉的 mark */
  mark: IRPlotMark;
  /** 当前真实数据行 */
  row: DataRecord;
  /** 当前标签在声明列表中的索引 */
  labelIndex: number;
};

/**
 * 通道 scale 描述符：legend 据此画 swatch / ramp / 分箱 / 梯度符号
 * @description lowering 内部类型，不进 IR。resolver 与 legend 共读同一 descriptor，保证图例与实绘同源
 */
export type ScaleDescriptor = {
  /** 图元实际使用的数学映射，图例按通道解释而不重建算法 */
  mapping?: ScaleResolution;
  /** 描述的非位置通道（color / size / opacity / shape / 自定义通道） */
  channel: string;
  /** 绑定 scale 的 type 串 */
  scaleType: string;
  /** 域：连续 = [min, max]、分类 = 类别序、离散化 = 边界 / 类别 */
  domain: ReadonlyArray<IRDataScalarValue>;
  /** 值域：色串 / 半径 / 不透明度 / shape 名 */
  range: ReadonlyArray<JsonValue>;
  /** 未绑定分类颜色时，mark 使用的有效默认颜色 */
  defaultColor?: string;
  /** 绑定字段名；常量通道无字段 */
  field?: string;
  /** 绑定字段类型；常量 / 类型未知时省略 */
  fieldType?: FieldMeasurementType;
  /** 绑定 scale 名；legend.scale 据此在同通道多 scale 时消歧 */
  scaleName?: string;
  /** color scale 的 legend 解析结果；仅 color-like mark 通道需要 */
  colorScale?: ChannelScaleResolution;
};

/** 标签通道共用的 Core 投递目标 */
export type LabelChannelTarget = IRNodeLabel | IRPathLabel;

/** 保留声明索引与宿主判别的标签样式投递 */
export type LabelChannelDelivery =
  | {
      /** 节点标签宿主 */
      host: 'node';
      /** 原始标签索引 */
      index: number;
      /** 已绑定节点标签宿主与诊断上下文的逐行投递 */
      apply: (label: IRNodeLabel, row: DataRecord) => void;
    }
  | {
      /** 路径标签宿主 */
      host: 'path';
      /** 原始标签索引 */
      index: number;
      /** 已绑定路径标签宿主与诊断上下文的逐行投递 */
      apply: (label: IRPathLabel, row: DataRecord) => void;
    };

/**
 * 一个 mark 下沉时消费的通道集合
 * @description `values` 统一存放所有已解析图元级通道的逐行求值器（含语义通道与直接投递通道）；
 *   `text` 与 `labelTexts` 独立保存内置文本与附属标签内容求值器，避免与自定义通道名碰撞；
 *   `scopeStyle` 存放解析期确定的未编码共享静态样式默认值；
 *   `defaultColor` 存放当前图层未绑定颜色时的默认系列色；
 *   `nodeDeliveries` / `pathDeliveries` / `labelDeliveries` 存放直接落到 Core IR 宿主的逐行交付项
 */
export type MarkChannels = {
  /** 当前图层未绑定颜色时的默认系列色 */
  defaultColor?: string;
  /** 解析期确定的未编码共享静态样式默认值，供图层下沉提升至 `IRScope.defaults.style` */
  scopeStyle?: IRGraphicStyle;
  /** 点图元主文本的逐行内容求值器（含 `encodings.text`、`properties.text` 与运行时 `resolveLabel`） */
  text?: ChannelValueResolver<NonNullable<IRNode['text']>>;
  /** 按原始标签索引保存的附属标签文本求值器 */
  labelTexts?: Readonly<Record<number, ChannelValueResolver<IRNodeLabel['text']>>>;
  /** 按原始标签索引投递的字段样式 */
  labelDeliveries?: ReadonlyArray<LabelChannelDelivery>;
  /** 按通道名称索引的逐行视觉值解析函数 */
  values?: Readonly<Record<string, ChannelValueResolver>>;
  /** 应用于各 Node 图元的逐行通道交付项 */
  nodeDeliveries?: ReadonlyArray<NodeChannelDelivery>;
  /** 应用于各 Path 图元的逐行通道交付项 */
  pathDeliveries?: ReadonlyArray<PathChannelDelivery>;
  /** 与实际通道映射同源的图例尺度描述 */
  descriptors?: ReadonlyArray<ScaleDescriptor>;
};

/** 字段收集器：把 mark 声明中引用外部数据源的字段加入集合 */
export type PlotFieldCollector = {
  /** 加入一个字段名；undefined 表示该位置没有字段引用 */
  addField: (field?: string) => void;
  /** 批量加入多个字段名；其中的 `undefined` 会被自动忽略 */
  addFields: (...fields: Array<string | undefined>) => void;
  /** 加入编码引用的字段路径，固定属性不经过字段收集器 */
  addChannel: (channel?: IRPlotChannel) => void;
};

/**
 * 单通道解析结果：逐行通道值函数 + 供 legend 的可复用 descriptor
 * @template T 通道解析产出的视觉值类型
 */
export type ChannelResolution<T> = {
  /** 逐行通道值解析器 */
  resolver: (row: DataRecord) => T | undefined;
  /** scale descriptor；常量或无图例通道省略 */
  descriptor?: ScaleDescriptor;
};

/**
 * 通道的输出空间定义
 * @description 按输出值类型区分默认区间或符号调色板，避免不兼容的值域组合
 */
export type ChannelOutputSpace =
  | {
      /** 颜色输出空间 */
      outputKind: 'color';
    }
  | {
      /** 数值输出空间 */
      outputKind: 'number';
      /** 数值通道缺省的输出区间 */
      range: readonly [number, number];
      /** 是否将连续映射结果限制在输出区间内 */
      clamp?: boolean;
    }
  | {
      /** 符号形状输出空间 */
      outputKind: 'symbol';
      /** 符号通道可选用的形状序列 */
      palette: ReadonlyArray<IRShapeValue>;
    }
  | {
      /** 布尔输出空间 */
      outputKind: 'boolean';
    }
  | {
      /** 数组输出空间 */
      outputKind: 'array';
    }
  | {
      /** 对象输出空间 */
      outputKind: 'object';
    }
  | {
      /** 任意 JSON 值输出空间 */
      outputKind: 'json';
    };

/** 通道提交给数学映射的输入与字段语义 */
export type ChannelScaleMappingContext = Partial<ScaleResolveContext> & {
  /** 消费方已确定的字段语义 */
  fieldType?: FieldMeasurementType;
};

/** 通道解析上下文：当前 Plot、有效数据行与完整字段模型 */
export type ChannelDefinitionResolveContext = {
  /** 解析数学映射；通道负责默认配置、输出校验和展示语义 */
  resolveScaleMapping: (operation: IRPlotScaleOperation, context?: ChannelScaleMappingContext) => ScaleResolution;
  /** 当前通道所属的完整 Plot 源描述 */
  node: IRPlot;
  /** 当前解析作用域内的有效数据行 */
  rows: Array<DataRecord>;
  /** 当前数据的完整字段模型；未定类型字段仍保留 */
  model: FieldModel;
  /** 解析 channel scale；由 resolve 层注入，provider 不直接依赖 scale resolver */
  resolveChannelScale: (
    operation: IRPlotScaleOperation,
    values: Array<unknown>,
    context: ChannelScaleResolveContext,
  ) => ChannelScaleResolution;
  /** 按 IR data.model 的 order 计算分类 domain；由 resolve 层注入 */
  resolveCategoryDomain: (
    values: Array<unknown>,
    order?: NonNullable<IRDataFieldDefinition['order']>,
  ) => Array<string | number>;
  /** 按注册名称取得从归一化位置到颜色的插值函数 */
  resolveColorScheme: (name: string) => (t: number) => string;
  /** 当前主题提供的分类与连续颜色上下文 */
  palette?: ChannelPaletteContext;
  /** 当前图元的运行期数据异常诊断上报器（未启用对应告警类型时短路无分配） */
  diagnostics?: PlotWarningReporter;
};
