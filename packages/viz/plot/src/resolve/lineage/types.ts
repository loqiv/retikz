import type { DataLineageOptions, DataValueSampleOptions } from '@retikz/data';

/** 单次运行调用中已解析默认值的绘图溯源选项 */
export type CanonicalPlotLineageOptions = {
  /** 已补齐的数据层来源追踪开关 */
  data: DataLineageOptions;
  /** 是否记录作者指定的 mark id */
  markIdentity: boolean;
  /** 是否记录 mark 编码消费的字段与通道 */
  markEncoding: boolean;
  /** 是否记录根与 mark 局部变换的分段关系 */
  transformScopes: boolean;
  /** 是否记录尺度配置及通道绑定摘要 */
  scaleMappings: boolean;
  /** 是否记录坐标系与多视图、分面和轨道摘要 */
  viewContext: boolean;
  /** 是否记录数据目标的地址与最终锚点 */
  locatorAnchors: boolean;
  /** 禁用行值记录，或按字段白名单与行数限制采样 */
  rowValues: false | DataValueSampleOptions;
};
