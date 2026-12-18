import { resolveCategoryDomain } from '@retikz/data';
import type { DataRecord, IRDataFieldDefinition } from '@retikz/data';

/** 分类顺序示例的可写控件状态 */
export type DataModelOrderValues = { orderMode: string };

/** 尺码类别故意不按业务顺序到达 */
export const sizeSales: Array<DataRecord> = [
  { size: 'XL', value: 68 },
  { size: 'S', value: 94 },
  { size: 'L', value: 80 },
  { size: 'M', value: 88 },
];

/** 按控件状态解析分类域排序规则 */
export const categoryOrderOf = (mode: string): IRDataFieldDefinition['order'] =>
  mode === 'business' ? ['S', 'M', 'L', 'XL'] : mode;

/** 计算排序后的分类域，不重排原始数据行 */
export const dataModelOrderDomainOf = (values: DataModelOrderValues): Array<string | number> =>
  resolveCategoryDomain(
    sizeSales.map(row => row.size),
    categoryOrderOf(values.orderMode),
  );
