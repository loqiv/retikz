import type { DataRecord } from '@retikz/data';

import type {
  CoordinateArrangementKind,
  CoordinateViewPlacementKind,
  IRPlot,
  IRPlotCoordinateOperation,
  PlotPartitionScalar,
} from '../../schemas';
import type { AxisGridConfig } from '../guide';

/** Plot view schema 的消费态 */
export type PlotView = NonNullable<IRPlot['view']>;

/** 将分面配置解析为完整 Plot `view` 所需的上下文 */
export type PlotFacetViewResolveContext = {
  /** 模板视图使用的主坐标系配置 */
  coordinate: IRPlotCoordinateOperation;
  /** 显式模板视图标识；省略时按 `${facetId}Panel` 派生 */
  templateViewId?: string;
  /** 为生成的分面面板覆盖使用的坐标系配置 */
  facetCoordinate?: IRPlotCoordinateOperation;
  /** 生成分面面板视图标识的模板字符串 */
  panelViewIdTemplate?: string;
};

/** 视图 arrangement 联合 */
export type CoordinateArrangement = NonNullable<PlotView['arrangements']>[number];

/** facet arrangement 消费态 */
export type FacetGrid = Extract<CoordinateArrangement, { kind: typeof CoordinateArrangementKind.Facet }>;

/** shared track arrangement 消费态 */
export type SharedScaffold = Extract<CoordinateArrangement, { kind: typeof CoordinateArrangementKind.Tracks }>;

/** shared track arrangement 中的单个 track */
export type ScaffoldTrack = SharedScaffold['tracks'][number];

/** view spacing 消费态 */
export type ViewLayout = NonNullable<PlotView['spacing']>;

/** view resolve 消费态 */
export type ViewResolve = NonNullable<PlotView['resolve']>;

/** 多视图中 facet / track arrangement 的存在性上下文 */
export type ViewPolicyContext = {
  /** 视图结构中是否存在分面排列 */
  hasFacets: boolean;
  /** 视图结构中是否存在共享轨道排列 */
  hasScaffolds: boolean;
};

/** 多视图 axis 输出策略消费值 */
export type ViewAxisPolicy = 'perScope' | 'outerShared' | 'none';

/** axis grid 显式目标选择器 */
export type GridTargetSelector = NonNullable<AxisGridConfig['select']>;

/** facet header label 样式消费态 */
export type FacetHeaderLabelStyle = Exclude<NonNullable<NonNullable<FacetGrid['header']>['row']>, boolean>;

/** facet 维度声明 */
export type FacetDimension = NonNullable<FacetGrid['row']>;

/** facet 层级中的单个维度声明 */
export type FacetDimensionItem =
  | Extract<FacetDimension, Array<unknown>>[number]
  | Exclude<FacetDimension, Array<unknown>>;

/** facet 支持的 JSON scalar */
export type FacetScalar = PlotPartitionScalar;

/** 多层 facet 维度值 */
export type FacetTuple = Array<FacetScalar>;

/** 写入 panel context 的 facet 值 */
export type FacetPanelValue = FacetScalar | FacetTuple | undefined;

/** facet header 所属维度 */
export type FacetLabelDimension = 'row' | 'column';

/** lowering 中解析完成的单个 facet panel */
export type FacetPanel = {
  /** 当前分面面板的稳定标识 */
  id: string;
  /** 产生该面板的分面排列声明 */
  facet: FacetGrid;
  /** 面板所属行的单值或多层分面值 */
  row: FacetPanelValue;
  /** 面板所属列的单值或多层分面值 */
  column: FacetPanelValue;
  /** 面板在分面网格中的行索引 */
  rowIndex: number;
  /** 面板在分面网格中的列索引 */
  columnIndex: number;
  /** 筛选到当前面板的有效数据行 */
  rows: Array<DataRecord>;
};

/** 坐标视图在多视图布局中的确定放置方式 */
type CoordinateScopePlacement =
  | Exclude<
      NonNullable<NonNullable<NonNullable<IRPlot['view']>['views']>[number]['placement']>,
      {
        kind: typeof CoordinateViewPlacementKind.Slot;
      }
    >
  | {
      /** 标识放置于共享骨架的轨道内 */
      kind: 'track';
      /** 目标共享坐标骨架的身份 */
      scaffold: string;
      /** 目标骨架内的轨道身份 */
      track: string;
    };

/** 坐标视图 registry 中确定后的单个视图条目 */
export type CoordinateScopeRegistryEntry = {
  /** 当前坐标视图的唯一身份 */
  id: string;
  /** 该视图采用的坐标操作 */
  coordinate: IRPlotCoordinateOperation;
  /** 视图在多视图空间中的确定放置方式 */
  placement?: CoordinateScopePlacement;
  /** 视图所属的共享坐标骨架身份 */
  scaffold?: string;
  /** 视图所属的共享轨道身份 */
  track?: string;
};

/** plot 内坐标视图及默认视图的解析结果 */
export type CoordinateScopeRegistry = {
  /** 没有显式视图引用时使用的坐标视图身份 */
  defaultScope: string;
  /** 已经确定身份和放置关系的坐标视图列表 */
  scopes: Array<CoordinateScopeRegistryEntry>;
};

/** plot view 的 Source IR 确定结果，供 pipeline 编排阶段消费 */
export type ViewResolution = {
  /** 已确定的坐标视图及默认选择 */
  coordinateScopes: CoordinateScopeRegistry;
  /** 视图区域间距与外边距配置 */
  layout?: ViewLayout;
  /** 各维度的共享尺度与坐标轴策略 */
  resolve?: ViewResolve;
  /** 已收集的分面与轨道排列声明 */
  arrangements: Array<CoordinateArrangement>;
  /** 供分面展开使用的排列声明 */
  facets: Array<FacetGrid>;
  /** 供共享坐标轨道装配使用的排列声明 */
  scaffolds: Array<SharedScaffold>;
  /** 决定多视图缺省策略的分面与轨道存在性 */
  policyContext: ViewPolicyContext;
};
