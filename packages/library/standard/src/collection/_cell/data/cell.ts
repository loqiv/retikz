import type { JsonValue } from '@retikz/foundation';
import type { output } from 'zod';

import { STANDARD_NAMESPACE } from '../../../_shared';
import { StandardCollectionType } from '../../constants';
import type { IRCell } from '../schema';
import { DataExpandComponent } from './schema';
import type { DataExpandSchema } from './schema';

/** 将单个 JSON 值转换为集合单元格；非空数组与对象按 `dataExpand` 递归展开为嵌套 `array`/`map`，其余序列化为 JSON 文本；`inheritContentWidth` 为 `true` 时向嵌套数组传递按内容定宽布局 */
export const createDataCell = (
  value: JsonValue,
  dataExpand: output<typeof DataExpandSchema>,
  inheritContentWidth = false,
): IRCell => {
  // 窄化 JSON 联合类型中的只读数组分支
  const isJsonArray = (jsonValue: JsonValue): jsonValue is ReadonlyArray<JsonValue> => Array.isArray(jsonValue);

  const expandArray = dataExpand === true || (dataExpand !== false && dataExpand.includes(DataExpandComponent.Array));
  const expandMap = dataExpand === true || (dataExpand !== false && dataExpand.includes(DataExpandComponent.Map));
  if (isJsonArray(value))
    return {
      content:
        value.length === 0 || !expandArray
          ? JSON.stringify(value)
          : {
              namespace: STANDARD_NAMESPACE,
              type: StandardCollectionType.Array,
              data: value,
              dataExpand,
              ...(inheritContentWidth ? { defaultCell: { layout: { width: 'content' as const } } } : {}),
            },
    };

  if (value !== null && typeof value === 'object')
    return {
      content:
        Object.keys(value).length === 0 || !expandMap
          ? JSON.stringify(value)
          : inheritContentWidth
            ? {
                namespace: STANDARD_NAMESPACE,
                type: StandardCollectionType.Map,
                entries: Object.entries(value).map(([key, childValue]) => ({
                  key,
                  value: createDataCell(childValue, dataExpand, true),
                })),
              }
            : { namespace: STANDARD_NAMESPACE, type: StandardCollectionType.Map, data: value, dataExpand },
    };

  return { content: JSON.stringify(value) };
};
