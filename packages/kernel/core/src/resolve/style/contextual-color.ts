import { formatPropertyPath, compositeOpaqueColor } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';

import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRContextualColor } from '../../schemas';
import { ThemeMode } from '../../shared';

/** 解析数值颜色所需的主色、主题明暗模式和错误定位信息 */
type ContextualColorResolveContext = {
  /** 完成样式继承与覆盖后的主色 */
  masterColor?: string;
  /** 用于选择混色背景的主题明暗模式 */
  mode: ThemeMode;
  /** 当前颜色字段的 IR 路径，用于错误定位 */
  fieldPath: PropertyPath;
};

/** 浅色模式使用白色背景，深色模式使用黑色背景 */
const backdropOf = (mode: ThemeMode): string => (mode === ThemeMode.Dark ? '#000000' : '#ffffff');

/** 将颜色字符串原样返回，或将主色混合比例与主题背景混合为不透明颜色；比例越界、缺主色或主色不可混色时抛出 `RetikzCoreError` */
export const resolveContextualColor = (value: IRContextualColor, context: ContextualColorResolveContext): string => {
  if (typeof value === 'string') return value;

  const { fieldPath, masterColor, mode } = context;
  if (masterColor === undefined) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Color,
      `Cannot resolve contextual color at '${formatPropertyPath(fieldPath)}': master color is missing.`,
      {
        details: { fieldPath, value, mode },
      },
    );
  }

  try {
    return compositeOpaqueColor(masterColor, backdropOf(mode), value);
  } catch (cause) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Color,
      `Cannot resolve contextual color at '${formatPropertyPath(fieldPath)}' from master '${masterColor}'.`,
      {
        details: { fieldPath, value, masterColor, mode },
        cause,
      },
    );
  }
};
