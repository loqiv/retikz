import type { ChartThemeDefinition } from '@retikz/chart';
import type { DataRecord } from '@retikz/data';
import type { PreparedPlotData, PlotsLoweringOptions } from '@retikz/plot';
import type { InputPlotPanel } from '@retikz/plot-vanilla';

/**
 * Chart React 组件的外层宿主 Scope 面板属性
 * @description `panel` 配置图表在父 Scope 中的定位、变换、层级、裁剪与主题，与图表自身的 `id`、`layout` 及主题相互独立
 */
export type ChartPanelProps = Readonly<{
  /** 包裹在图表外层的可选宿主面板配置 */
  panel?: InputPlotPanel;
}>;

/** Chart React 组件的命名主题与 Plot lowering 运行时选项 */
export type ChartThemeDefinitionsProps = Readonly<{
  /** 当前图表可见的命名 Chart 主题定义列表 */
  chartThemeDefinitions?: ReadonlyArray<ChartThemeDefinition>;
  /** 透传给 Plot lowering 的运行时选项 */
  lowerOptions?: PlotsLoweringOptions;
}>;

/** Chart React 组件的运行时数据属性（`rows` 与 `preparedData` 二选一，也可通过 `<ChartData>` 提供） */
export type ChartDataRuntimeProps =
  | {
      /** 直接传入的数据行数组，与 `preparedData` 互斥 */
      rows?: Array<DataRecord>;
      preparedData?: never;
    }
  | {
      /** 已预先准备好的 Plot 数据集，与 `rows` 互斥 */
      preparedData: PreparedPlotData;
      rows?: never;
    };

/**
 * 从精确 Chart Source 提取可声明的单个 Chart mark payload
 * @template TSource 当前 chartType 的精确 Chart 输入声明类型，关联 recipe 与运行时组装
 */
export type ChartMarkOf<TSource extends { recipe: { marks?: ReadonlyArray<unknown> } }> = NonNullable<
  TSource['recipe']['marks']
>[number];
