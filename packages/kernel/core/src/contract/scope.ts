import type {
  IRArrowDetail,
  IRNodeDefault,
  IRNodeLabelDefault,
  IRNodeLayout,
  IRNodeStyle,
  IRPathDefault,
  IRPathLabelDefault,
  IRPathStyle,
} from '../schemas';

/** 当前作用域合并后的默认配置，子元素与复合组件读取时不得修改这份共享数据 */
export type MergedScopeDefaults = {
  /** 节点默认配置，已合入各层共同样式，颜色将在元素解析时确定 */
  node?: {
    /** 形状、边界与变换等几何默认值 */
    geometry: Omit<IRNodeDefault, 'style' | 'layout' | 'label'>;
    /** 尚未应用元素主色的外观默认值 */
    style: IRNodeStyle;
    /** 节点布局默认值 */
    layout: IRNodeLayout;
    /** 已有节点标签的有效默认值 */
    label?: IRNodeLabelDefault;
  };
  /** 路径默认配置，已合入各层共同样式 */
  path?: {
    /** 路径整体几何默认值 */
    geometry: Omit<IRPathDefault, 'style' | 'label' | 'arrow'>;
    /** 路径外观默认值 */
    style: IRPathStyle;
    /** 已有路径与步骤标签的有效默认值 */
    label?: IRPathLabelDefault;
    /** 已声明箭头的有效默认值 */
    arrow?: IRArrowDetail;
  };
};
