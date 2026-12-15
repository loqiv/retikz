import type {
  IRFlexLayoutItem,
  IRGridLayoutItem,
  IROverlayLayoutItem,
  IRTrackLayoutItem,
  InputFlexLayoutConfig,
  InputGridLayoutConfig,
  InputOverlayLayoutConfig,
  InputTrackLayoutConfig,
  LayoutAlignment,
  InputLayoutGuides,
} from '@retikz/layout';
import type { InputChild } from '@retikz/vanilla';

/** 将布局子项 IR 中的 `child` 字段替换为 Vanilla 输入节点的辅助类型 */
type InputLayoutItem<TItem> = TItem extends unknown
  ? Omit<TItem, 'child'> & {
      /** 放入当前布局槽位的单个子图形输入（如节点、路径、作用域或嵌套嵌入组件） */
      child: InputChild;
    }
  : never;

/** 传给 `flexLayout` 的弹性布局子项配置，保留 `IRFlexLayoutItem` 的伸缩与对齐字段，并将 `child` 放宽为任意 Vanilla 子图形输入 */
export type InputFlexLayoutItem = InputLayoutItem<IRFlexLayoutItem>;

/** 传给 `gridLayout` 的网格布局子项配置，保留 `IRGridLayoutItem` 的行列定位与对齐字段，并将 `child` 放宽为任意 Vanilla 子图形输入 */
export type InputGridLayoutItem = InputLayoutItem<IRGridLayoutItem>;

/** 传给 `overlayLayout` 的叠放布局子项配置，保留 `IROverlayLayoutItem` 的定位、偏移与层级字段，并将 `child` 放宽为任意 Vanilla 子图形输入 */
export type InputOverlayLayoutItem = InputLayoutItem<IROverlayLayoutItem>;

/** 传给 `trackLayout` 的单个槽位输入，支持直接 Vanilla 子图形、`null` 空槽或带水平对齐覆写的包装对象 */
export type InputTrackLayoutSlot =
  | InputChild
  | null
  | Readonly<{
      /** 放入当前槽位的单个 Vanilla 子图形输入；为 `null` 时表示显式空槽占位 */
      child: InputChild | null;
      /** 可选的单槽水平对齐覆写 */
      justify?: LayoutAlignment;
    }>;

/** 传给 `trackLayout` 的多槽轨道流条目配置，保留 `IRTrackLayoutItem` 的标识、外边距与对齐字段，并将槽位放宽为 Vanilla 子图形输入 */
export type InputTrackLayoutItem = Omit<IRTrackLayoutItem, 'slots'> & {
  /** 按从左到右排列的槽位输入列表 */
  slots: ReadonlyArray<InputTrackLayoutSlot>;
};

/** 传给 `flexLayout` 的弹性布局容器配置，继承 `@retikz/layout` 的容器箱体、主轴方向、换行、间距与对齐选项，并支持辅助参考线与 Vanilla 子项输入 */
export type FlexLayoutOptions = Omit<InputFlexLayoutConfig, 'children'> & {
  /** 布局辅助参考线绘制配置；可直接传入绘制函数，或指定作用范围（默认仅作用于当前容器，设为 `'subtree'` 时同时覆盖后代布局） */
  guides?: InputLayoutGuides;
  /**
   * 按声明顺序排列的弹性布局直属子项列表
   * @default []
   */
  children?: ReadonlyArray<InputFlexLayoutItem>;
};

/** 传给 `gridLayout` 的网格布局容器配置，继承 `@retikz/layout` 的轨道定义、自动放置、重叠策略、间距与对齐选项，并支持辅助参考线与 Vanilla 子项输入 */
export type GridLayoutOptions = Omit<InputGridLayoutConfig, 'children'> & {
  /** 布局辅助参考线绘制配置；可直接传入绘制函数，或指定作用范围（默认仅作用于当前容器，设为 `'subtree'` 时同时覆盖后代布局） */
  guides?: InputLayoutGuides;
  /**
   * 按声明顺序排列的网格布局直属子项列表
   * @default []
   */
  children?: ReadonlyArray<InputGridLayoutItem>;
};

/** 传给 `overlayLayout` 的叠放布局容器配置，继承 `@retikz/layout` 的容器箱体与默认对齐选项，并支持辅助参考线与 Vanilla 子项输入 */
export type OverlayLayoutOptions = Omit<InputOverlayLayoutConfig, 'children'> & {
  /** 布局辅助参考线绘制配置；可直接传入绘制函数，或指定作用范围（默认仅作用于当前容器，设为 `'subtree'` 时同时覆盖后代布局） */
  guides?: InputLayoutGuides;
  /**
   * 按声明顺序排列的叠放布局直属子项列表
   * @default []
   */
  children?: ReadonlyArray<InputOverlayLayoutItem>;
};

/** 传给 `trackLayout` 的多槽轨道流布局容器配置，继承 `@retikz/layout` 的方向、折列、轨道作用域、轨道定义与间距对齐选项，并支持辅助参考线与 Vanilla 条目输入 */
export type TrackLayoutOptions = Omit<InputTrackLayoutConfig, 'children'> & {
  /** 布局辅助参考线绘制配置；可直接传入绘制函数，或指定作用范围（默认仅作用于当前容器，设为 `'subtree'` 时同时覆盖后代布局） */
  guides?: InputLayoutGuides;
  /**
   * 按声明顺序排列的轨道流布局直属条目列表
   * @default []
   */
  children?: ReadonlyArray<InputTrackLayoutItem>;
};
