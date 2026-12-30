import type { PropertyPath, JsonObject } from '@retikz/foundation';

import type {
  AnyPathDefinition,
  ArrowDefinition,
  CanonicalAnimationTrack,
  CanonicalDropShadow,
  CanonicalTheme,
  MarkDefinition,
  PathDefinitionConfig,
  PatternDefinition,
} from '../../contract';
import type { ProviderRegistry } from '../../providers';
import type {
  BendDirection,
  CirclePathCloseMode,
  IRMarkStyle,
  IRPaint,
  IRPathBase,
  IRPathLabel,
  IRPathLabelDefault,
  IRPathMark,
  IRPathStyle,
  IRPosition,
  IRStep,
  PathLineCap,
  PathLineJoin,
  PathPositionGeometry,
  PathPositionMode,
  StrokeDashPattern,
} from '../../schemas';
import type { PlainCssColorValue } from '../../shared';
import type { InputPaintResolution } from '../resource';
import type { GraphicOpacityResolution, MergedStyleDefaults } from '../style';
import type { LabelTextColorSource, CanonicalTextBlock } from '../text';

/** 已解析文字主色与行内片段颜色的路径标签 */
export type PathLabelColorSource = Omit<IRPathLabel, 'textColor' | 'text'> & {
  /** 已确定的标签文字主色 */
  textColor?: PlainCssColorValue;
  /** 已解析行级与片段颜色的标签正文 */
  text: LabelTextColorSource;
};

/** 标签的几何配置，不含文本和视觉外观 */
export type PathLabelGeometryOptions = Omit<IRPathLabel, 'text' | 'textColor' | 'font' | 'opacity'>;

/** 已补齐默认值的标签位置与断线配置 */
export type CanonicalPathLabelPlacement = Omit<
  PathLabelGeometryOptions,
  'position' | 'side' | 'distance' | 'keepUpright' | 'interrupt' | 'gap'
> & {
  /** 路径上的归一化位置 */
  position: number;
  /** 已确定的比例解释方式 */
  positionMode: PathPositionMode;
  /** 继承合并后确定的定位几何 */
  positionGeometry: PathPositionGeometry;
  /** 相对宿主的方向 */
  side: NonNullable<IRPathLabel['side']>;
  /** 相对宿主的距离 */
  distance: number;
  /** 是否自动翻正倒置的倾斜标签 */
  keepUpright: boolean;
  /** 是否中断宿主描边 */
  interrupt: boolean;
  /** 断口留白 */
  gap: number;
};

/** 展开位置、方向与距离默认值后的路径标签 */
export type CanonicalPathLabel = Omit<
  PathLabelColorSource,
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
  /** 已确定的共享文本块 */
  text: CanonicalTextBlock;
  /** 路径上的归一化位置 */
  position: number;
  /** 已确定的比例解释方式 */
  positionMode: PathPositionMode;
  /** 继承合并后确定的定位几何 */
  positionGeometry: PathPositionGeometry;
  /** 相对宿主线段的方向 */
  side: NonNullable<IRPathLabel['side']>;
  /** 相对宿主线的偏移距离 */
  distance: number;
  /** 是否自动翻正倒置的倾斜标签 */
  keepUpright: boolean;
  /** 是否在兼容的宿主描边上产生断口 */
  interrupt: boolean;
  /** 断口相对标签视觉边界每侧的额外留白 */
  gap: number;
};

type WithStepLabelColors<TStep extends IRStep> = TStep extends unknown
  ? 'label' extends keyof TStep
    ? Omit<TStep, 'label'> & { label?: PathLabelColorSource }
    : TStep
  : never;

/** 已解析标签数值颜色的路径步骤 */
export type StepColorSource = WithStepLabelColors<IRStep>;

/** 已解析上下文颜色的标记外观 */
export type MarkColorSource = Omit<IRMarkStyle, 'color' | 'fill' | 'stroke'> & {
  /** 已确定的标记主色 */
  color?: PlainCssColorValue;
  /** 已确定的标记填充 */
  fill?: PlainCssColorValue | IRPaint;
  /** 已解析的描边 */
  stroke?: PlainCssColorValue | IRPaint;
};

/** 已解析路径、标签、箭头和标记数值颜色的路径输入 */
export type PathColorSource = Omit<IRPathBase, 'style' | 'children' | 'label' | 'marks' | 'arrow'> & {
  /** 已确定上下文颜色的路径样式 */
  style?: Omit<IRPathStyle, 'fill' | 'stroke'> & {
    /** 已确定的路径填充 */
    fill?: PlainCssColorValue | IRPaint;
    /** 已确定的路径描边 */
    stroke?: PlainCssColorValue | IRPaint;
  };
  /** 已解析步骤标签颜色的路径步骤 */
  children?: Array<StepColorSource>;
  /** 已确定的宿主标签 */
  label?: PathLabelColorSource | Array<PathLabelColorSource>;
  /** 已解析的端点箭头 */
  arrow?: {
    /** 起点箭头的颜色与端点重叠配置 */
    start?: MarkColorSource & { endpointOverlap?: number };
    /** 终点箭头的颜色与端点重叠配置 */
    end?: MarkColorSource & { endpointOverlap?: number };
  };
  /** 已解析颜色并保留位置、旋转配置的沿线标记 */
  marks?: Array<MarkColorSource & Pick<IRPathMark, 'position' | 'rotate' | 'positionMode' | 'positionGeometry'>>;
};

type WithCanonicalStepLabel<TStep extends StepColorSource> = TStep extends unknown
  ? 'label' extends keyof TStep
    ? Omit<TStep, 'label'> & { label?: CanonicalPathLabel }
    : TStep
  : never;

type CompleteCanonicalStep<TStep extends StepColorSource> = TStep extends {
  kind: 'fold';
}
  ? TStep extends { via: '-|-' | '|-|' }
    ? Omit<WithCanonicalStepLabel<TStep>, 'fraction'> & { fraction: number }
    : WithCanonicalStepLabel<TStep>
  : TStep extends { kind: 'smooth' }
    ? Omit<WithCanonicalStepLabel<TStep>, 'tension'> & { tension: number }
    : TStep extends { kind: 'bend' }
      ? TStep extends { outAngle: number } | { inAngle: number }
        ? WithCanonicalStepLabel<TStep>
        : Omit<WithCanonicalStepLabel<TStep>, 'bendDirection' | 'bendAngle'> & {
            bendDirection: BendDirection;
            bendAngle: number;
          }
      : TStep extends { kind: 'circlePath' | 'ellipsePath' }
        ? TStep extends { startAngle: number }
          ? Omit<WithCanonicalStepLabel<TStep>, 'closed'> & { closed: Exclude<CirclePathCloseMode, 'closed'> }
          : Omit<WithCanonicalStepLabel<TStep>, 'closed'> & { closed: 'closed' }
        : TStep extends { kind: 'rectangle' }
          ? Omit<TStep, 'cornerRadius'> & { cornerRadius?: number }
          : WithCanonicalStepLabel<TStep>;

/** 已补齐路径步骤及其标签静态默认值的结果 */
export type CanonicalPathStep = CompleteCanonicalStep<StepColorSource>;

/** 已补齐静态默认值并解析绘制资源的待编译路径 */
export type CanonicalPath = Omit<
  Omit<PathColorSource, 'style' | 'class'> & NonNullable<PathColorSource['style']>,
  | 'animations'
  | 'children'
  | 'label'
  | 'marks'
  | 'shadow'
  | 'fill'
  | 'stroke'
  | 'strokeWidth'
  | 'opacity'
  | 'cornerRadius'
> &
  Required<GraphicOpacityResolution> &
  Required<
    Pick<
      NonNullable<PathColorSource['style']>,
      'fillRule' | 'dashPattern' | 'dashOffset' | 'lineCap' | 'lineJoin' | 'blendMode'
    >
  > & {
    /** 宿主路径自身的去重语义标签 */
    classes?: ReadonlyArray<string>;
    /** 已校验并物化 Token 的路径动画 */
    animations?: Array<CanonicalAnimationTrack>;
    /** 是否存在宿主描边意图，补默认线宽前确定 */
    isStrokeEnabled: boolean;
    /** 已确定的路径种类 */
    kind: string;
    /** 已物化的路径几何圆角半径 */
    cornerRadius?: number;
    /** 已补齐缺省值的描边宽度 */
    strokeWidth: number;
    /** 已解析的路径填充输入 */
    fill?: InputPaintResolution;
    /** 已解析的路径描边输入 */
    stroke?: InputPaintResolution;
    /** 完整路径步骤 */
    children?: Array<CanonicalPathStep>;
    /** 统一为数组的宿主标签 */
    label?: Array<CanonicalPathLabel>;
    /** 已确定定位模式和几何的沿线标记 */
    marks?: Array<
      NonNullable<PathColorSource['marks']>[number] & Required<Pick<IRPathMark, 'positionMode' | 'positionGeometry'>>
    >;
    /** 已展开预设并补齐颜色的阴影 */
    shadow?: CanonicalDropShadow;
  };

/** 路径定义及其 schema 解析后的完整路径输入 */
export type PathDefinitionResolution = {
  /** 当前路径种类，对应路径定义的注册名称 */
  kind: string;
  /** 与当前路径匹配的路径定义 */
  definition: AnyPathDefinition;
  /** 经过定义的完整 schema 解析、尚未展开为 CanonicalPath 的路径 */
  path: IRPathBase;
};

/** 已补齐默认值并解析绘制资源的标记属性 */
type CanonicalMark = GraphicOpacityResolution &
  Pick<IRMarkStyle, 'fillRule' | 'blendMode'> & {
    shadow?: CanonicalDropShadow;
    /** 标记定义消费的完整实例参数 */
    params: JsonObject;
    /** 箭头或标记定义的注册名称 */
    shape: string;
    /** 对有效长度与宽度共同应用的比例系数 */
    scale: number;
    /** 应用 scale 前的长度参数 */
    length: number;
    /** 应用 scale 前的宽度参数 */
    width: number;
    /** 标记的有效填充，空心定义缺省不填充 */
    fill?: InputPaintResolution;
    /** 已解析的描边 */
    stroke?: InputPaintResolution;
    /** 显式虚线序列 */
    dashPattern?: StrokeDashPattern;
    /** 虚线相位偏移 */
    dashOffset?: number;
    /** 描边端帽 */
    lineCap?: PathLineCap;
    /** 描边连接形状 */
    lineJoin?: PathLineJoin;
    /** 空心标记在定义基准坐标中的描边宽度 */
    strokeWidth: number;
  };

/** 箭头放置、边界补偿与路径收缩所需的几何参数 */
export type CanonicalPathArrowGeometry = {
  /** 箭头定义采用的几何基准尺寸 */
  baseSize: number;
  /** 箭头尖端在定义基准坐标中的 x */
  tipX: number;
  /** 计入外缘补偿后的视觉后缘 x，使用定义的基准坐标 */
  visualBackX: number;
  /** 计入空心描边补偿的路径接触点 x */
  contactX: number;
  /** 箭头长度参数乘 scale 后的有效长度 */
  resolvedLength: number;
  /** 箭头宽度参数乘 scale 后的有效宽度 */
  resolvedWidth: number;
  /** 为避开箭头外缘所需的边界内缩量，尚未乘宿主线宽 */
  boundaryOuterInset: number;
  /** 路径端点向内收缩的距离，已含接触重叠补偿且尚未乘宿主线宽 */
  shrink: number;
};

/** 已绑定定义并确定外观与几何参数的端点箭头 */
export type CanonicalPathArrow = {
  /** 当前箭头匹配的形状定义 */
  definition: ArrowDefinition;
  /** 完成默认值与颜色解析的视觉属性 */
  mark: CanonicalMark;
  /** 用于端点放置和路径收缩的几何参数 */
  geometry: CanonicalPathArrowGeometry;
};

/** 路径解析所需的作用域配置、目标查询与扩展定义 */
export type PathResolveContext = {
  /** 是否启用公式简写 */
  isInlineMathEnabled: boolean;
  /** 文本解析诊断出口 */
  warn?: (code: string, message: string) => void;
  /** 当前作用域的默认配置；省略时使用 `theme.defaults`，传 `EMPTY_STYLE_DEFAULTS` 可显式禁用继承 */
  scopeDefaults?: MergedStyleDefaults;
  /** 当前路径使用的全局规范化主题（省略时回退默认主题） */
  theme?: CanonicalTheme;
  /** 路径定义能力注册表 */
  pathRegistry: ProviderRegistry<AnyPathDefinition>;
  /** 箭头能力注册表 */
  arrowRegistry: ProviderRegistry<ArrowDefinition>;
  /** 普通标记注册表 */
  markRegistry?: ProviderRegistry<MarkDefinition>;
  /** 图案填充能力注册表 */
  patternRegistry: ProviderRegistry<PatternDefinition>;
  /** 填充资源尺寸的数值舍入函数 */
  round: (value: number) => number;
  /** 当前路径的 IR 路径，用于扩展参数校验错误定位，缺省为 path */
  irPath?: PropertyPath;
};

/** 标记的有效尺寸与定义坐标系中的定位锚点 */
type CanonicalPathMarkGeometry = {
  /** 定义采用的基准尺寸 */
  baseSize: number;
  /** 长度乘 scale 后的有效值 */
  resolvedLength: number;
  /** 宽度乘 scale 后的有效值 */
  resolvedWidth: number;
  /** 标记的定位锚点，使用定义的基准坐标 */
  anchor: IRPosition;
};

/** 标记的已解析定义、样式与放置几何 */
export type CanonicalPathMark = {
  /** 已绑定的形状定义 */
  definition: MarkDefinition;
  /** 有效绘制样式 */
  mark: CanonicalMark;
  /** 局部尺寸和锚点 */
  geometry: CanonicalPathMarkGeometry;
};

/** 标准描边使用的端点和沿线装饰定义 */
export type StrokeProviderBindings = {
  /** 以路径端点箭头声明对象为键的解析结果 */
  arrowMap: ReadonlyMap<NonNullable<NonNullable<PathColorSource['arrow']>['start']>, CanonicalPathArrow>;
  /** 以沿线标记声明对象为键的解析结果 */
  markMap: ReadonlyMap<NonNullable<PathColorSource['marks']>[number], CanonicalPathMark>;
};

/** 路径输入经样式解析、定义绑定与默认值补全后的结果 */
export type PathResolution = {
  /** 内置描边已选用的箭头与标记绑定；自定义定义仅在请求描边能力时解析 */
  stroke?: StrokeProviderBindings;
  /** 当前路径的 IR 路径，用于扩展定义与输出的错误定位 */
  irPath: PropertyPath;
  /** 供扩展回调在布局与发射阶段解析新增标签的有效默认值 */
  labelDefaults?: IRPathLabelDefault;
  /** 宿主 label 在规范化前是否以数组形式声明（区分 `label: [x]` 与 `label: x` 的诊断路径） */
  isHostLabelArray?: boolean;
  /** 已补齐默认值并解析绘制资源、供后续编译使用的路径 */
  canonicalPath: CanonicalPath;
  /** 仅含扩展配置与规范化步骤/标签、不含视觉外观投影的回调配置视图 */
  definitionPath?: PathDefinitionConfig;
  /** 与当前路径匹配的定义 */
  definition: AnyPathDefinition;
};

/** 补齐端点箭头与沿线标记定义后，供 Stroke 编译使用的路径结果 */
export type StrokePathResolution = PathResolution & { stroke: StrokeProviderBindings };
