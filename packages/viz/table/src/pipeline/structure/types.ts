import type { ExternalDatasets, IRDataReference } from '@retikz/data';

import type { AnyTableStructureDefinition, PreparedTableData } from '../../contract';
import type { IRTableCellLayoutDefaults } from '../../schemas';

/** 表格结构解析选项 */
export type TableStructureResolveOptions = Readonly<{
  /** 表格根绑定的外部数据引用 */
  data?: IRDataReference;
  /** 在单元格内边距补全前生效的按区域默认内边距 */
  defaultCellLayout?: IRTableCellLayoutDefaults | null;
  /** 宿主注入的外部行数据集 */
  datasets?: ExternalDatasets;
  /** 已完成预处理的数据结果 */
  preparedData?: PreparedTableData;
  /** 自定义表格结构定义列表 */
  structureDefinitions?: ReadonlyArray<AnyTableStructureDefinition>;
  /** 内部快速路径：调用方已通过 `TableSchema` 校验过内置结构操作，跳过重复解析 */
  skipBuiltinSchemaValidation?: boolean;
}>;
