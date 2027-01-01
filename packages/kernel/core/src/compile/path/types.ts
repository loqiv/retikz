import type { PropertyPath, WithRequiredProperties } from '@retikz/foundation';

import type { CanonicalDropShadow, CanonicalTheme, ScenePrimitive, TextMeasurer, Transform } from '../../contract';
import type { MergedStyleDefaults } from '../../resolve';
import type { IRPath, IRPosition } from '../../schemas';
import type { ComposedScopeTransform, CompileWarning } from '../_shared';
import type { BoundaryStore } from '../boundary';
import type { ClipRegistry, RegisterPaint } from '../resource';
import type { TexLowerer } from '../text';
import type {
  LoweredPathBody,
  MeasuredPathMark,
  PathArrowSlots,
  PreparedPathArrowEmit,
  PreparedPathMarkEmit,
  PreparedPathMarkLayout,
} from './decoration';
import type { LoweredPathGeometry, PathMetrics, PathPositionModel } from './geometry';
import type { PathLabelSlots, PreparedPathLabelLayout, PreparedPathLabelEmit } from './label';
import type { PathTargetResolver, TargetResolution } from './target';

/** 引用就绪后的路径编译输入，不包含遍历队列或输出容器 */
export type InputPathCompilation = {
  /** 当前路径声明 */
  path: IRPath;
  /** 当前变换链 */
  scopeChain: ReadonlyArray<Transform>;
  /** 诊断位置 */
  irPath: PropertyPath;
  /** 有效样式默认值 */
  scopeDefaults: MergedStyleDefaults;
  /** 当前主题 */
  theme: CanonicalTheme;
};

/** 路径编译使用的当前环境、目标查询与宿主能力 */
export type PathCompileContext = Pick<InputPathCompilation, 'scopeChain'> & {
  /** 当前路径目标查询能力 */
  targetResolver: PathTargetResolver;
  /** 数值圆整 */
  round: (value: number) => number;
  /** 文字测量 */
  measureText: TextMeasurer;
  /** 公式降级服务 */
  lowerTex?: TexLowerer;
  /** 几何缓存 */
  boundaryStore: BoundaryStore;
  /** 资源登记 */
  registerPaint: RegisterPaint;
  /** 登记文本局部裁区；仅几何裁绘需要 */
  registerClipPath?: ClipRegistry['registerPath'];
  /** 收集诊断，不向用户发布 */
  onWarn: (warning: CompileWarning) => void;
  /** 按坐标链提供合成变换 */
  resolveTransform: (chain: ReadonlyArray<Transform>) => ComposedScopeTransform;
};

/** 可反复读取的 Path 图元与边界贡献 */
export type PathEmitOutput = {
  /** 路径及其装饰图元 */
  primitives: Array<ScenePrimitive>;
  /** 已应用宿主变换的布局边界点 */
  boundsPoints: Array<IRPosition>;
};

/** 路径布局上下文，不接收正式绘制与裁剪资源服务 */
export type PathLayoutContext = Omit<PathCompileContext, 'registerPaint' | 'registerClipPath'>;

/** 路径绘制只消费舍入和资源登记能力 */
export type PathEmitContext = Pick<PathCompileContext, 'round' | 'registerPaint' | 'registerClipPath'>;

/** 完整路径布局，保留绘制阶段消费的局部布局产物与宿主变换 */
export type CompiledPathLayout = Readonly<{
  /** 已应用宿主变换后的全部占位点 */
  boundsPoints: ReadonlyArray<IRPosition>;
  /** 步骤与宿主标签布局 */
  labels: Required<PathLabelSlots<PreparedPathLabelLayout>>;
  /** 已定位并测量的沿线标记 */
  marks: ReadonlyArray<MeasuredPathMark>;
  /** 断线与箭头截短后的可见主线 */
  body: LoweredPathBody;
  /** 宿主路径整体旋转与缩放变换 */
  transforms: ReadonlyArray<Readonly<Transform>>;
}>;

/** 调用方确认有效的路径布局原子产物 */
export type PreparedPathLayout = {
  /** 完整布局，null 表示已计算且路径不可绘制 */
  overall?: CompiledPathLayout | null;
  /** 基础几何，null 表示已确定不可绘制 */
  geometry?: LoweredPathGeometry | null;
  /** 按实际消费需求建立的逻辑长度模型 */
  metrics?: PathMetrics;
  /** 仅圆角变化时可独立保留的原始度量，消费后并入 positions */
  originalMetrics?: PathMetrics;
  /** 双模式定位索引 */
  positions?: PathPositionModel;
  /** 可独立复用的逐标签测量和放置 */
  labels?: PathLabelSlots<PreparedPathLabelLayout>;
  /** 可独立复用的逐标记放置与局部视觉 */
  marks?: Array<PreparedPathMarkLayout>;
  /** 断线与箭头截短后的可见主线 */
  body?: LoweredPathBody;
};

/** 调用方确认有效的路径绘制原子产物 */
export type PreparedPathEmit = {
  /** 已应用宿主身份与变换的完整输出，null 表示合法空结果 */
  overall?: PathEmitOutput | null;
  /** 尚未绑定宿主身份与整体变换的主线图元 */
  body?: ScenePrimitive;
  /** 标签局部内容及已放置图元 */
  labels?: PathLabelSlots<PreparedPathLabelEmit>;
  /** 端点箭头的局部内容 */
  arrows?: PathArrowSlots<PreparedPathArrowEmit>;
  /** 标记局部内容及已放置图元 */
  marks?: Array<PreparedPathMarkEmit>;
};

/** 调用方确认有效的 Path 原子阶段产物，Core 不判断跨次有效性 */
export type PreparedPathCompilation = {
  /** 与当前步骤及字段路径对应的目标绑定，空 Map 也是有效结果 */
  targetMap?: ReadonlyMap<string, TargetResolution>;
  /** 完整或局部路径布局产物 */
  layout?: PreparedPathLayout;
  /** 完整或局部路径绘制产物，调用方恢复其引用资源 */
  emit?: PreparedPathEmit;
};

/** 路径布局与绘制阶段产物 */
export type CompiledPath = {
  /** 本次使用的目标绑定 */
  targetMap: ReadonlyMap<string, TargetResolution>;
  /** 完整布局与本次已知的局部布局产物 */
  layout: WithRequiredProperties<PreparedPathLayout, 'overall'>;
  /** 完整绘制与本次已知的局部绘制产物 */
  emit: WithRequiredProperties<PreparedPathEmit, 'overall'>;
  /** 当前输入声明的阴影，供布局贡献消费 */
  style: { shadow?: CanonicalDropShadow };
};

/** 测量阶段可直接回传给 compilePath 的目标绑定与布局 */
export type PathLayoutResult = Pick<CompiledPath, 'targetMap' | 'layout'>;
