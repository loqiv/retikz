import type { GroupPrimitive, ScenePrimitive, TextPrimitive, Transform } from '../../../contract';
import type { IRPosition } from '../../../schemas';
import type { CompiledTextBlockLayout } from '../../text';
import type { PathLabelSample } from '../geometry';

/** 路径标签相对采样点的定位结果，不含文本测量明细与绘制图元 */
export type PlacedPathLabel = {
  /** 旋转前的文本块左上角 */
  left: number;
  /** 旋转前的文本块顶边 */
  top: number;
  /** 图元需要应用的旋转 */
  transforms?: Array<Transform>;
  /** 旋转后的文本块边界，用于断线与输出范围计算 */
  boundsPoints: Array<IRPosition>;
};

/** 尚未放置与舍入的标签局部内容 */
export type PathLabelContent = Array<TextPrimitive | GroupPrimitive>;

/** 标签的路径放置与断口定位，不包含文本测量 */
export type PathLabelPlacement = PlacedPathLabel & {
  /** 需要断线或宿主定位时的逻辑路径采样 */
  logicalSample?: PathLabelSample;
};

/** 调用方确认有效的单标签布局；null 放置表示已确定无法定位 */
export type PreparedPathLabelLayout = {
  /** 独立于路径位置的文本排版 */
  measurement?: CompiledTextBlockLayout;
  /** 当前路径上的放置 */
  placement?: PathLabelPlacement | null;
};

/** 单标签的局部绘制与已放置图元 */
export type PreparedPathLabelEmit = {
  /** 原点处尚未舍入的文本/公式图元 */
  content?: PathLabelContent;
  /** 当前位置上的完整标签，null 表示无输出 */
  overall?: ScenePrimitive | null;
};

/** 按源步骤与宿主声明分别排列，不按最终绘制顺序编号 */
export type PathLabelSlots<TLabel> = {
  /** 与 children 的步骤下标对应，非标签步骤共享空槽位；无步骤标签时为空数组 */
  steps?: Array<TLabel>;
  /** 与宿主 label 顺序对应 */
  host?: Array<TLabel>;
};
