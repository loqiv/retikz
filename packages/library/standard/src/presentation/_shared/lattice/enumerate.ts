import type { WithOptionalProperties } from '@retikz/foundation';

import { RetikzStandardError, RetikzStandardErrorCode } from '../../../_shared';
import type { LatticeOptions, LatticeValue } from './types';

/** 单轴允许枚举的最大规则格点数量上限 */
const MAX_LATTICE_VALUES_PER_AXIS = 10_000;

/** 修正浮点除法极小舍入偏差，将落在容差内的格点序号对齐到最近整数 */
const snapLatticeIndex = (index: number): number => {
  const nearest = Math.round(index);
  return Math.abs(nearest - index) <= Math.min(0.25, 2 * Number.EPSILON * Math.max(1, Math.abs(index)))
    ? nearest
    : index;
};

/** 检查区间与步长下的格点序号是否超出安全整数范围或超过单轴上限，合法时返回 `undefined` */
export const getLatticeRangeError = ({
  min,
  max,
  spacing,
  origin,
}: WithOptionalProperties<LatticeOptions, 'includeBoundary'>): string | undefined => {
  const firstIndex = Math.ceil(snapLatticeIndex((min - origin) / spacing));
  const lastIndex = Math.floor(snapLatticeIndex((max - origin) / spacing));

  if (firstIndex > lastIndex) return undefined;
  if (!Number.isSafeInteger(firstIndex) || !Number.isSafeInteger(lastIndex)) {
    return 'Grid lattice indices must be finite safe integers.';
  }

  const count = lastIndex - firstIndex + 1;
  if (!Number.isSafeInteger(count) || count > MAX_LATTICE_VALUES_PER_AXIS) {
    return `Grid lattice enumeration exceeds ${MAX_LATTICE_VALUES_PER_AXIS} values per axis.`;
  }

  return undefined;
};

/** 在格点列表尚未覆盖目标边界时补入无序号的边界条目 */
const addBoundaryIfMissing = (values: Array<LatticeValue>, boundary: number): void => {
  if (values.some(item => Math.abs(item.value - boundary) <= Number.EPSILON * 16)) return;
  values.push({ value: boundary });
};

/** 按 `origin` 的整数倍间距枚举闭区间内全部格点，启用 `includeBoundary` 时补齐未命中端点并按坐标升序排列；序号或数量越界时抛出 `SchemaInvariant` 错误 */
export const enumerateLattice = (options: LatticeOptions): Array<LatticeValue> => {
  const { min, max, spacing, origin, includeBoundary } = options;
  const rangeError = getLatticeRangeError(options);
  if (rangeError !== undefined) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.SchemaInvariant,
      message: rangeError,
      details: { max, min, origin, spacing },
    });
  }

  const firstIndex = Math.ceil(snapLatticeIndex((min - origin) / spacing));
  const lastIndex = Math.floor(snapLatticeIndex((max - origin) / spacing));
  const values: Array<LatticeValue> = [];

  for (let index = firstIndex; index <= lastIndex; index += 1) {
    values.push({ value: Math.max(min, Math.min(max, origin + index * spacing)), index });
  }

  if (!includeBoundary) return values;

  const withBoundary = [...values];
  addBoundaryIfMissing(withBoundary, min);
  addBoundaryIfMissing(withBoundary, max);

  return withBoundary.sort((left, right) => left.value - right.value);
};
