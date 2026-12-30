import type { JsonObject } from '@retikz/foundation';

import type {
  CompositeDefaultKey,
  IRArrowDetail,
  IRNodeDefault,
  IRNodeLabelDefault,
  IRNodeLayout,
  IRNodeStyle,
  IRPathDefault,
  IRPathLabelDefault,
  IRPathMarkDefault,
  IRPathStyle,
  IRPositionDefault,
} from '../schemas';

/** 已合并内置、主题与作用域覆写的规范化默认样式通道，子元素与复合组件读取时不得修改这份共享数据 */
export type MergedStyleDefaults = {
  /** 由组件自行合并的覆写层，按优先级从低到高排列 */
  composites?: Readonly<Record<CompositeDefaultKey, ReadonlyArray<Readonly<JsonObject>>>>;
  /** 定位默认配置（如方向定位缺省距离，未解析 `$spacing.*` 前保留原始值，在元素解析期按当前主题展开） */
  position?: IRPositionDefault;
  /** 节点默认配置，已合入各层共同样式，Token 与上下文色在元素解析时确定 */
  node?: {
    /** 形状、边界与变换等几何默认值 */
    geometry: Omit<IRNodeDefault, 'style' | 'layout' | 'label'>;
    /** 节点外观默认值 */
    style: IRNodeStyle;
    /** 节点布局默认值 */
    layout: IRNodeLayout;
    /** 已有节点标签的有效默认值 */
    label?: IRNodeLabelDefault;
  };
  /** 路径默认配置，已合入各层共同样式 */
  path?: {
    /** 路径整体几何默认值 */
    geometry: Omit<IRPathDefault, 'style' | 'label' | 'arrow' | 'mark'>;
    /** 路径外观默认值 */
    style: IRPathStyle;
    /** 已有路径与步骤标签的有效默认值 */
    label?: IRPathLabelDefault;
    /** 已声明端点箭头的有效默认值 */
    arrow?: IRArrowDetail;
    /** 已声明沿线标记的有效默认值 */
    mark?: IRPathMarkDefault;
  };
};
