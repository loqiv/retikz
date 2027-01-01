import type { WithRequiredProperties } from '@retikz/foundation';

import type {
  GroupPrimitive,
  PathCommand,
  PathPrimitiveAppearance,
  ScenePrimitive,
  ScenePrimitiveBase,
  Transform,
} from '../../../contract';
import type { IRPosition } from '../../../schemas';
import type { PathEndpointPlacements } from './endpoint-contact';
import type { PathCommandFragment } from './interruption';
import type { MarkVisual } from './marks';

/** 多个描边子路径共享的 Scene 基础属性与绘制外观 */
export type PathDrawingAppearance = ScenePrimitiveBase & PathPrimitiveAppearance;

/** 已确定描边宽度的路径外观 */
export type CompiledPathAppearance = WithRequiredProperties<PathDrawingAppearance, 'strokeWidth'>;

/** 沿截断前路径计算的标记位置与放置变换 */
export type PathMarkPlacement = {
  /** 原始路径采样位置，参与宿主范围计算 */
  point: IRPosition;
  /** 标记基准坐标到宿主局部坐标的变换 */
  transforms: Array<Transform>;
};

/** 调用方确认有效的单标记放置 */
export type PreparedPathMarkLayout = {
  /** 标记的局部视觉，不持有宿主注册能力 */
  visual?: MarkVisual;
  /** 标记的路径定位及变换 */
  placement?: PathMarkPlacement;
};

/** 完成定位与局部视觉测量的不可变单标记布局 */
export type MeasuredPathMark = Readonly<{
  /** 标记的路径定位及变换 */
  placement: PathMarkPlacement;
  /** 标记的局部视觉，不持有宿主注册能力 */
  visual: MarkVisual;
}>;

/** 单标记的局部 provider 图元和已放置结果 */
export type PreparedPathMarkEmit = {
  /** 尚未应用宿主颜色、透明度与放置的局部图元 */
  content?: Array<ScenePrimitive>;
  /** 已放置并应用宿主外观的标记 */
  overall?: GroupPrimitive;
};

/** 首末端箭头的局部 provider 图元 */
export type PreparedPathArrowEmit = {
  /** 不包含沿路径接触修正的局部内容 */
  content?: Array<ScenePrimitive>;
};

/** 已截取的可见主线和与外观无关的端点接触修正 */
export type LoweredPathBody = {
  /** 首末端箭头的旋转与等比缩放补偿 */
  contacts: PathEndpointPlacements;
} & (
  | { kind: 'continuous'; commands: Array<PathCommand> }
  | { kind: 'interrupted'; fragments: Array<PathCommandFragment> }
);

/** 首末端箭头分别保留局部绘制内容 */
export type PathArrowSlots<TArrow> = { start?: TArrow; end?: TArrow };
