import type { PropertyPath } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type {
  IRBoundaryLabel,
  IRPathBase,
  IRPathLabel,
  IRPosition,
  IRStep,
  PathLineCap,
  PathLineJoin,
  PathPositionGeometry,
  PathPositionMode,
  StrokeDashPattern,
} from '../../schemas';
import type { CanonicalAnimationTrack, PathCommand, PathPrimitiveAppearance, ScenePrimitive } from '../scene';
import type { TextBlockContent } from '../text';

/**
 * 路径扩展消费的确定态标签，位置与文本样式已完成解析
 * @template TLabel 原始路径标签类型，默认为 `IRPathLabel`
 */
export type PathDefinitionLabel<TLabel extends IRPathLabel = IRPathLabel> = Omit<
  TLabel,
  | 'position'
  | 'side'
  | 'distance'
  | 'keepUpright'
  | 'interrupt'
  | 'gap'
  | 'text'
  | 'font'
  | 'textColor'
  | 'textAlign'
  | 'lineHeight'
  | 'maxTextWidth'
  | 'textWrap'
  | 'textOverflow'
> & {
  /** 已解析字体、颜色和排版配置的共享文本块 */
  text: TextBlockContent;
  /** 归一化路径位置 */
  position: number;
  /** 已确定的比例解释方式 */
  positionMode: PathPositionMode;
  /** 继承合并后确定的定位几何 */
  positionGeometry: PathPositionGeometry;
  /** 路径相对放置方向 */
  side: NonNullable<IRPathLabel['side']>;
  /** 与路径的距离 */
  distance: number;
  /** 是否自动翻正倒置的倾斜标签 */
  keepUpright: boolean;
  /** 是否中断描边 */
  interrupt: boolean;
  /** 断口留白 */
  gap: number;
};

type PathDefinitionStep<TStep extends IRStep> = TStep extends unknown
  ? TStep extends { kind: 'rectangle' }
    ? Omit<TStep, 'cornerRadius'> & { cornerRadius?: number }
    : 'label' extends keyof TStep
      ? Omit<TStep, 'label'> & { label?: PathDefinitionLabel<Extract<NonNullable<TStep['label']>, IRPathLabel>> }
      : TStep
  : never;

/** 扩展回调的确定化配置，保留自定义字段；绘制外观通过 appearance 消费 */
type ProviderLabelOf<TLabel> =
  TLabel extends ReadonlyArray<infer TItem extends IRPathLabel> ? TItem : Extract<TLabel, IRPathLabel>;

/**
 * 路径扩展消费的规范化配置，保留 schema 子类型与联合分支的字段关联
 * @template TPath 经路径定义 schema 解析后的路径类型，默认为 `IRPathBase`
 */
export type PathDefinitionConfig<TPath extends IRPathBase = IRPathBase> = TPath extends unknown
  ? Omit<TPath, 'class' | 'style' | 'children' | 'label' | 'animations' | 'cornerRadius'> & {
      /** 已物化的路径几何圆角半径 */
      cornerRadius?: number;
      /** 已校验并物化 Token 的路径动画 */
      animations?: Array<CanonicalAnimationTrack>;
      /** 已确定步骤默认值和标签位置的路径 */
      children?: Array<PathDefinitionStep<NonNullable<TPath['children']>[number]>>;
      /** 已确定位置并统一为数组的宿主标签 */
      label?: [ProviderLabelOf<TPath['label']>] extends [never]
        ? never
        : Array<PathDefinitionLabel<ProviderLabelOf<TPath['label']>>>;
    }
  : never;

/** Path 可消费的宿主外观，不包含领域专属字段 */
export type CompiledPathAppearance = Readonly<
  {
    /** 宿主生效的主色，保留至选定的路径定义消费 */
    color?: string;
    /** 宿主声明了有效描边或描边宽度，供填充型扩展决定是否绘制轮廓 */
    isStrokeEnabled: boolean;
  } & PathPrimitiveAppearance
>;

/** Path 请求宿主标签编译时提供的已定位几何信息，不包含 Stroke 专属 interruption */
export type HostPathLabel = Omit<PathDefinitionLabel, 'interrupt' | 'gap'>;

/** Path 请求宿主标签编译时提供的已定位几何信息 */
export type InputPathLabel = Readonly<{
  /** 标签配置相对宿主的来源路径，用于诊断 */
  sourcePath: PropertyPath;
  /** 按请求顺序排列的宿主标签 */
  labels: ReadonlyArray<HostPathLabel>;
  /** 与标签逐项对应的几何采样点及切线 */
  samples: ReadonlyArray<
    Readonly<{
      /** 宿主局部坐标中的采样位置 */
      point: IRPosition;
      /** 宿主在采样点的切向量 */
      tangent: IRPosition;
      /** 已由路径定义计算的侧向距离，省略时使用标签 distance */
      sideOffset?: number;
    }>
  >;
}>;

/** 由宿主几何确定边界基点的标签请求 */
export type InputPathBoundaryLabel = Readonly<{
  /** Kernel 共享标签配置 */
  label: IRBoundaryLabel;
  /** 宿主局部坐标中的边界支撑点 */
  point: IRPosition;
  /** 单位外向向量 */
  outward: IRPosition;
  /** 相对宿主的字段路径，用于失败诊断 */
  sourcePath: PropertyPath;
}>;

declare const pathPartBrand: unique symbol;

/**
 * 宿主布局部件句柄，只能交还给同一布局对应的绘制阶段
 * @template TKind 部件类别（`'stroke'` 或 `'labels'`）
 */
export type PathLayoutPart<TKind extends 'stroke' | 'labels'> = Readonly<{
  [pathPartBrand]: TKind;
  /** 局部坐标中的完整占位点集 */
  boundsPoints: ReadonlyArray<IRPosition>;
}>;

/** 影响路径布局的描边参数，不含绘制资源 */
export type PathStrokeGeometry = Readonly<{
  /** 已补齐缺省值的描边宽度 */
  strokeWidth: number;
  /** 宿主声明了有效描边或描边宽度 */
  isStrokeEnabled: boolean;
  /** 描边端帽形状 */
  lineCap: PathLineCap;
  /** 描边拐角连接形状 */
  lineJoin: PathLineJoin;
  /** 虚线样式；实线时为空数组 */
  dashPattern: StrokeDashPattern;
  /** 虚线起始偏移 */
  dashOffset: number;
}>;

/**
 * 路径布局服务，只在本次布局回调内有效
 * @template TPath 经路径定义 schema 解析后的路径类型，默认为 `IRPathBase`
 */
export type PathDefinitionLayoutContext<TPath extends IRPathBase = IRPathBase> = Readonly<{
  /** 已解析的路径配置 */
  path: PathDefinitionConfig<TPath>;
  /** 按宿主精度舍入 */
  round: (value: number) => number;
  /** 当前描边几何参数 */
  strokeGeometry: PathStrokeGeometry;
  /** 将步骤求解为局部路径命令，不绘制图元 */
  materializePath: (input?: Readonly<{ children?: ReadonlyArray<IRStep> }>) => ReadonlyArray<PathCommand>;
  /** 按宿主默认值解析新建的原始标签 */
  resolveHostLabel: (label: IRPathLabel) => PathDefinitionLabel;
  /** 求解当前描边或另一份原始路径，无输出时返回 null */
  layoutStroke: (source?: IRPathBase) => PathLayoutPart<'stroke'> | null;
  /** 按给定采样位置布局宿主标签 */
  layoutHostLabels: (input: InputPathLabel) => PathLayoutPart<'labels'>;
  /** 在边界支撑点布局标签 */
  layoutBoundaryLabels: (input: ReadonlyArray<InputPathBoundaryLabel>) => PathLayoutPart<'labels'>;
}>;

/**
 * 选定路径的绘制服务，仅在本次绘制内有效
 * @template TPath 经路径定义 schema 解析后的路径类型，默认为 `IRPathBase`
 */
export type PathDefinitionEmitContext<TPath extends IRPathBase = IRPathBase> = Readonly<{
  /** 已解析的路径配置 */
  path: PathDefinitionConfig<TPath>;
  /** 按宿主精度舍入 */
  round: (value: number) => number;
  /** 当前宿主绘制外观 */
  appearance: CompiledPathAppearance;
  /** 绘制所选布局中的部件，不能混用其它布局的部件 */
  emitPart: (part: PathLayoutPart<'stroke' | 'labels'>) => ReadonlyArray<ScenePrimitive>;
}>;

/**
 * 路径布局答案，尚未应用宿主变换
 * @template TOutputInput 传给绘制阶段的只读私有数据类型
 */
export type PathDefinitionLayout<TOutputInput> = Readonly<{
  /** 局部坐标中的完整占位点集 */
  boundsPoints: ReadonlyArray<IRPosition>;
  /** 传给绘制阶段的只读私有数据 */
  outputInput: TOutputInput;
}>;

/**
 * 配对的路径布局与绘制定义
 * @template TPath 经 schema 解析的路径类型，默认为 `IRPathBase`
 * @template TOutputInput 所选布局传给绘制阶段的私有数据类型，默认为 `undefined`
 */
export type PathDefinition<TPath extends IRPathBase = IRPathBase, TOutputInput = undefined> = {
  /** 非空路径注册名称 */
  name: string;
  /** 该路径的完整输入 schema */
  schema: ZodType<TPath>;
  /** 计算局部边界，返回 null 时不调用绘制阶段 */
  layout: (context: PathDefinitionLayoutContext<TPath>) => PathDefinitionLayout<TOutputInput> | null;
  /** 按所选布局生成局部图元，宿主负责整体变换 */
  emit: (context: PathDefinitionEmitContext<TPath>, input: TOutputInput) => Iterable<ScenePrimitive>;
};

/** 注册表中擦除私有参数的路径定义 */
export type AnyPathDefinition = Readonly<{
  /** 非空路径注册名称 */
  name: string;
  /** 该路径的完整输入 schema */
  schema: ZodType;
  /** 计算局部边界，返回 null 时不调用绘制阶段 */
  layout: (context: never) => PathDefinitionLayout<unknown> | null;
  /** 按所选布局生成局部图元，宿主负责整体变换 */
  emit: (context: never, input: never) => Iterable<ScenePrimitive>;
}>;

/**
 * 定义一对类型关联的布局与绘制回调，原样保留定义身份
 * @template TPath 经 schema 解析的路径类型
 * @template TOutputInput 所选布局传给绘制阶段的私有数据类型
 * @param definition 路径名称、schema、布局与绘制回调
 * @returns 原样返回路径定义
 */
export const definePath = <TPath extends IRPathBase, TOutputInput = undefined>(
  definition: PathDefinition<TPath, TOutputInput>,
): PathDefinition<TPath, TOutputInput> => definition;
