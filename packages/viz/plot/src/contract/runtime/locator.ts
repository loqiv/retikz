import type { JsonObject } from '@retikz/foundation';
import type { Position } from '@retikz/math';

import type { PlotPartitionScalar } from '../../schemas';

/**
 * 逻辑地址解析结果
 * @description 位置与绘制结果一致。命中具名数据项时返回实际节点的 `id`，包括锚点规则生成的标识
 */
export type PlotAnchorResolution = {
  /** 该 datum / series 的锚点屏幕位置（user units） */
  position: Position;
  /** 来源 meta */
  meta: JsonObject;
  /** 若给该元素绑定了具名 id，则回填；否则省略 */
  id?: string;
};

/** facet 定位过滤条件 */
export type PlotFacetLocatorOptions = {
  /** 分面的标识 */
  id: string;
  /** 分面行的标识键 */
  row?: PlotPartitionScalar | Array<PlotPartitionScalar>;
  /** 分面列的标识键 */
  column?: PlotPartitionScalar | Array<PlotPartitionScalar>;
};

/** datum / series 定位过滤条件 */
export type PlotLocatorOptions = {
  /** 从零开始的图元序号。省略时默认查首个图元，指定坐标视图、分面或轨道时跨图元匹配 */
  markIndex?: number;
  /** 坐标视图的标识 */
  coordinateView?: string;
  /** facet 过滤条件 */
  facet?: PlotFacetLocatorOptions;
  /** 轨道的标识 */
  track?: string;
};

/** Plot 定位器，将逻辑数据地址解析为场景锚点 */
export type PlotLocator = {
  /** 按变换后行索引定位。未命中或命中多个数据项时返回 `null` */
  datum: (transformedIndex: number, options?: PlotLocatorOptions) => PlotAnchorResolution | null;
  /** 按系列值定位，取同一布局上下文中匹配锚点的平均位置。未命中或跨视图、轨道或分面时返回 `null` */
  series: (value: string | number, options?: PlotLocatorOptions) => PlotAnchorResolution | null;
  /** 按点路径字符串解析锚点；一维分面键支持普通字符串及类型前缀编码（`~n:`、`~b:`、`~null`、`~s:`、`~t:`） */
  resolve: (address: string) => PlotAnchorResolution | null;
};
