import { defineFieldOrder, resolveCategoryDomain, resolveFieldOrderRegistry } from '@retikz/data';
import type { DataRecord } from '@retikz/data';

/** 版本标签必须保留为字符串，输入故意打乱 */
export const versionRows: Array<DataRecord> = [
  { version: '10.18', value: 68 },
  { version: '2.0', value: 94 },
  { version: '10.2', value: 80 },
  { version: '10.2.0', value: 88 },
];

/** 以标签长度比较类别，等长标签保持出现序 */
export const labelLength = defineFieldOrder({
  name: 'labelLength',
  compare: (a, b) => String(a).length - String(b).length,
});

/** 合并内置排序与自定义标签长度排序 */
export const versionOrderRegistry = resolveFieldOrderRegistry([labelLength]);

/** 使用内置或自定义具名规则计算版本分类域 */
export const versionOrderDomainOf = (order: string): Array<string | number> =>
  resolveCategoryDomain(
    versionRows.map(row => row.version),
    order,
    versionOrderRegistry,
  );
