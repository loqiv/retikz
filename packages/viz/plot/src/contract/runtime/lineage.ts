import type {
  DataLineageEvent,
  DataLineageOptions,
  DataLineageRun,
  DataRecord,
  DataSourceIdentity,
  DataValueSampleOptions,
} from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type { PlotAnchorResolution, PlotLocatorOptions } from './locator';

/** Plot 溯源采集的运行时开关配置 */
export type PlotLineageOptions = {
  /** 数据层溯源选项；默认仅记录数据来源身份与变换步骤 */
  data?: DataLineageOptions;
  /**
   * 是否补充图元 `id`；绘图标识、数据引用与图元索引和类型始终记录
   * @default true
   */
  markIdentity?: boolean;
  /**
   * 是否记录图元编码消费的字段与通道名（不包含具体行值）
   * @default true
   */
  markEncoding?: boolean;
  /**
   * 是否记录根变换与图元局部变换的分段关系
   * @default true
   */
  transformScopes?: boolean;
  /**
   * 是否记录比例尺名称、类型、定义域与值域摘要及通道绑定
   * @default false
   */
  scaleMappings?: boolean;
  /**
   * 是否记录单坐标系简写与多视图、分面和轨道摘要
   * @default false
   */
  viewContext?: boolean;
  /**
   * 是否记录数据项或系列定位地址与最终锚点
   * @default false
   */
  locatorAnchors?: boolean;
  /**
   * 是否记录最终行值样本；启用时必须指定允许的字段列表与最大行数
   * @default false
   */
  rowValues?: false | DataValueSampleOptions;
};

/** 图元编码的单个字段引用摘要 */
export type PlotLineageEncodingField = {
  /** 编码通道名称 */
  channel: string;
  /** 通道消费的数据字段路径 */
  field: string;
  /** 通道绑定的比例尺名称 */
  scale?: string;
};

/** 图元对应的数据变换作用域摘要 */
export type PlotLineageTransformScope = {
  /** 根级数据变换类型列表 */
  root: Array<string>;
  /** 图元局部数据变换类型列表 */
  mark: Array<string>;
};

/** 单个图元的溯源摘要 */
export type PlotMarkLineage = {
  /** 图元在 `spec.marks` 中的下标 */
  markIndex: number;
  /** 图元标识 */
  markId?: string;
  /** 图元类型 */
  markType: string;
  /** 图元编码引用的字段列表 */
  encoding?: Array<PlotLineageEncodingField>;
  /** 根级与图元局部数据变换作用域摘要 */
  transformScope?: PlotLineageTransformScope;
  /** 图元最终数据行值样本 */
  rowValues?: Array<DataRecord>;
};

/** 单个图元局部数据变换的溯源事件集合 */
export type PlotMarkDataLineage = {
  /** 图元在 `spec.marks` 中的下标 */
  markIndex: number;
  /** 图元局部数据变换产生的运行事件 */
  events: Array<DataLineageEvent>;
};

/** 绑定到某个比例尺的图元通道引用摘要 */
export type PlotScaleChannelLineage = {
  /** 图元在 `spec.marks` 中的下标 */
  markIndex: number;
  /** 绑定到该比例尺的通道名称 */
  channel: string;
  /** 通道消费的数据字段路径 */
  field?: string;
};

/** 单个比例尺的配置与使用方溯源摘要 */
export type PlotScaleLineage = {
  /** 比例尺名称 */
  name: string;
  /** 比例尺类型 */
  type: string;
  /** 声明的定义域摘要 */
  domain?: JsonValue;
  /** 声明的值域摘要 */
  range?: JsonValue;
  /** 使用该比例尺的图元通道列表 */
  channels?: Array<PlotScaleChannelLineage>;
};

/** 绘图坐标系与多视图组合的溯源摘要 */
export type PlotViewLineage =
  | {
      /** 视图结构种类：单坐标系简写 */
      kind: 'single';
      /** 坐标系类型 */
      coordinateType?: string;
    }
  | {
      /** 视图结构种类：显式多视图、分面或轨道组合 */
      kind: 'view';
      /** 组合结构中声明的坐标视图标识列表 */
      coordinateViews?: Array<string>;
      /** 组合结构中声明的分面排列摘要 */
      facets?: Array<{
        /** 分面排列标识 */
        id: string;
        /** 分面排列暴露的逻辑坐标视图标识 */
        view: string;
      }>;
      /** 组合结构中声明的共享轨道排列摘要 */
      tracks?: Array<{
        /** 共享轨道排列标识 */
        id: string;
        /** 该排列包含的轨道数量 */
        count: number;
      }>;
    };

/** Plot 一次下沉执行产出的完整溯源记录 */
export type PlotLineageRun = {
  /** 绘图标识 */
  plotId?: string;
  /** 数据集引用名 */
  dataReference: string;
  /** 数据层根变换与各图元局部变换的溯源记录 */
  data: {
    /** 根级数据变换的溯源记录 */
    root: DataLineageRun;
    /** 各图元局部数据变换的溯源记录 */
    marks: Array<PlotMarkDataLineage>;
  };
  /** 各图元的可视语义溯源摘要 */
  marks: Array<PlotMarkLineage>;
  /** 各比例尺的溯源摘要 */
  scales?: Array<PlotScaleLineage>;
  /** 坐标系与多视图组合的溯源摘要 */
  view?: PlotViewLineage;
};

/** 定位查询命中的地址与最终锚点摘要 */
export type PlotLocatorAnchorLineage = {
  /** 定位器查询地址 */
  address: string;
  /** 定位器解析出的最终锚点 */
  anchor: PlotAnchorResolution;
};

/** 按数据项查询得到的溯源信息 */
export type PlotDatumLineage = {
  /** 查询类型判别值，固定为 `'datum'` */
  queryKind: 'datum';
  /** 图元在 `spec.marks` 中的下标 */
  markIndex: number;
  /** 数据项在变换结果中的下标 */
  transformedIndex: number;
  /** 数据项在原始数据源中的来源身份 */
  sourceIdentity?: DataSourceIdentity;
  /** 所属图元的溯源摘要 */
  mark?: PlotMarkLineage;
  /** 定位地址与锚点摘要；仅在开启 `locatorAnchors` 时记录 */
  locatorAnchor?: PlotLocatorAnchorLineage;
};

/** 按系列值查询得到的溯源信息 */
export type PlotSeriesLineage = {
  /** 查询类型判别值，固定为 `'series'` */
  queryKind: 'series';
  /** 图元在 `spec.marks` 中的下标 */
  markIndex?: number;
  /** 查询的系列值 */
  seriesValue: string | number;
  /** 所属图元的溯源摘要 */
  mark?: PlotMarkLineage;
  /** 定位地址与锚点摘要；仅在开启 `locatorAnchors` 时记录 */
  locatorAnchor?: PlotLocatorAnchorLineage;
};

/** 定位查询返回的溯源信息联合，按 `queryKind` 区分数据项与系列 */
export type PlotLocatorQueryLineage = PlotDatumLineage | PlotSeriesLineage;

/** 锚点定位与对应溯源信息的组合解析结果 */
export type PlotLineageAnchorResolution = {
  /** 定位器解析出的场景锚点 */
  anchor: PlotAnchorResolution;
  /** 该锚点对应的溯源摘要 */
  lineage: PlotLocatorQueryLineage;
};

/** 同时返回场景锚点与数据溯源信息的定位器 */
export type PlotLineageLocator = {
  /** 按变换后行索引查询数据项锚点与溯源信息 */
  datum: (transformedIndex: number, options?: PlotLocatorOptions) => PlotLineageAnchorResolution | null;
  /** 按系列值查询系列锚点与溯源信息 */
  series: (value: string | number, options?: PlotLocatorOptions) => PlotLineageAnchorResolution | null;
  /** 按点路径地址解析锚点与溯源信息 */
  resolve: (address: string) => PlotLineageAnchorResolution | null;
};
