import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { Position } from '@retikz/math';

import type { PathPrimitiveAppearance, ScenePrimitive } from '../../contract';
import {
  guardProviderOutput,
  createContractViolationError,
  isContractViolationError,
  isFatalProbeError,
} from '../../resolve';

const ARROW_FIELDS = ['arrowStart', 'arrowEnd'] as const;

const formatDiagnosticPath = (pathSegments: ReadonlyArray<string | number>, depth: number, tail?: string): string => {
  let result = 'Scene primitive';
  for (let index = 0; index < depth; index++) {
    const segment = pathSegments[index];
    result += typeof segment === 'number' ? `[${segment}]` : `.${segment}`;
  }
  return tail === undefined ? result : `${result}.${tail}`;
};

/** 校验参与视觉边界扩张的样式尺寸 */
const assertSceneBoundsStyle = (
  owner: string,
  value: PathPrimitiveAppearance,
  pathSegments: Array<string | number>,
  depth: number,
): void => {
  if (value.strokeWidth !== undefined && value.strokeWidth < 0) {
    throw createContractViolationError(
      `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'strokeWidth')}.`,
    );
  }
  if (value.shadow?.blur !== undefined && value.shadow.blur < 0) {
    throw createContractViolationError(
      `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'shadow.blur')}.`,
    );
  }
};

/** 递归校验 Scene 快照中无法由 TypeScript 表达的领域约束；仅在失败时拼接诊断路径 */
const assertScenePrimitive = (
  owner: string,
  value: ScenePrimitive,
  pathSegments: Array<string | number>,
  depth: number,
): void => {
  switch (value.type) {
    case 'rect':
      if (value.width < 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'width')}.`,
        );
      }
      if (value.height < 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'height')}.`,
        );
      }
      assertSceneBoundsStyle(owner, value, pathSegments, depth);
      return;
    case 'ellipse':
      if (value.rx < 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'rx')}.`,
        );
      }
      if (value.ry < 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'ry')}.`,
        );
      }
      assertSceneBoundsStyle(owner, value, pathSegments, depth);
      return;
    case 'path':
      for (const field of ARROW_FIELDS) {
        const arrow = value[field];
        if (arrow === undefined) continue;
        if (arrow.baseSize <= 0) {
          throw createContractViolationError(
            `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, `${field}.baseSize`)}.`,
          );
        }
        if (arrow.markerWidth < 0) {
          throw createContractViolationError(
            `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, `${field}.markerWidth`)}.`,
          );
        }
        if (arrow.markerHeight < 0) {
          throw createContractViolationError(
            `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, `${field}.markerHeight`)}.`,
          );
        }
        pathSegments[depth] = field;
        pathSegments[depth + 1] = 'marker';
        for (let index = 0; index < arrow.marker.length; index++) {
          pathSegments[depth + 2] = index;
          assertScenePrimitive(owner, arrow.marker[index], pathSegments, depth + 3);
        }
      }
      assertSceneBoundsStyle(owner, value, pathSegments, depth);
      return;
    case 'text':
      if (value.fontSize < 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'fontSize')}.`,
        );
      }
      if (value.lineHeight < 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'lineHeight')}.`,
        );
      }
      if (value.measuredWidth < 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'measuredWidth')}.`,
        );
      }
      if (value.measuredHeight < 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'measuredHeight')}.`,
        );
      }
      if (value.lines.length === 0) {
        throw createContractViolationError(
          `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth, 'lines')}.`,
        );
      }
      for (let index = 0; index < value.lines.length; index++) {
        const lineFontSize = value.lines[index].fontSize;
        if (lineFontSize !== undefined && lineFontSize < 0) {
          pathSegments[depth] = 'lines';
          pathSegments[depth + 1] = index;
          throw createContractViolationError(
            `${owner} emit produced an invalid ${formatDiagnosticPath(pathSegments, depth + 2, 'fontSize')}.`,
          );
        }
      }
      return;
    case 'group':
      pathSegments[depth] = 'children';
      for (let index = 0; index < value.children.length; index++) {
        pathSegments[depth + 1] = index;
        assertScenePrimitive(owner, value.children[index], pathSegments, depth + 2);
      }
      return;
  }
};

/** 校验并脱离 provider 返回的有限二维坐标 */
export const snapshotProviderPosition = (owner: string | (() => string), value: Position): Position => {
  // ⚡成功路径仅校验二元有限数，仅在抛错时才组装诊断 owner 字符串
  try {
    const [x, y] = value;
    if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
  } catch (cause) {
    if (isContractViolationError(cause) || isFatalProbeError(cause)) throw cause;
    const label = typeof owner === 'function' ? owner() : owner;
    throw createContractViolationError(`${label} output validation failed.`, { cause });
  }
  const label = typeof owner === 'function' ? owner() : owner;
  throw createContractViolationError(`${label} returned an invalid position; expected a finite [x, y] tuple.`);
};

/** 复制已类型化的 provider JSON 输出，校验有限数并省略对象的可选 undefined 字段 */
export const snapshotProviderOutputJson = <T>(
  owner: string,
  value: T,
  path: string,
  allowedResourceIds?: ReadonlySet<string>,
  hostClips?: WeakMap<object, ScenePrimitive>,
): T => {
  // ⚡复用递归路径槽位，仅失败时组装完整诊断字符串，减少路径字符串分配
  const pathSegments: Array<string | number> = [];
  // 将当前深度的路径槽位拼接为诊断路径
  const formatCurrentPath = (depth: number): string => {
    let currentPath = path;
    for (let index = 0; index < depth; index++) {
      const segment = pathSegments[index];
      currentPath += typeof segment === 'number' ? `[${segment}]` : `.${segment}`;
    }
    return currentPath;
  };

  // 递归复制 JSON 值并检查数值与资源引用，元数据不参与资源引用检查
  const snapshotValue = (
    input: unknown,
    depth: number,
    shouldCheckResources = allowedResourceIds !== undefined,
  ): unknown => {
    if (typeof input === 'number' && !Number.isFinite(input)) {
      throw createContractViolationError(
        `${owner} emit produced a ${formatCurrentPath(depth)} with a non-finite number.`,
      );
    }
    if (typeof input === 'function' || typeof input === 'symbol' || typeof input === 'bigint') {
      throw createContractViolationError(
        `${owner} emit produced a ${formatCurrentPath(depth)} with a non-JSON value of type '${typeof input}'.`,
      );
    }
    if (input === null || typeof input !== 'object') return input;
    if (Array.isArray(input)) {
      const length = input.length;
      const output: Array<unknown> = Array.from({ length });
      const fields = input as unknown as Record<string, unknown>;
      const keys = Object.keys(input);
      // ⚡按自有可枚举键单次读取，拒绝稀疏数组与非索引扩展属性后再递归复制子容器
      for (const key of keys) {
        const index = Number(key);
        if (!Number.isInteger(index) || index < 0 || index >= length || String(index) !== key) {
          pathSegments[depth] = key;
          throw createContractViolationError(
            `${owner} emit produced an array with non-index property ${formatCurrentPath(depth + 1)}.`,
          );
        }
        output[index] = fields[key];
      }
      if (keys.length !== length) {
        for (let index = 0; index < length; index++) {
          if (!Object.hasOwn(input, index)) {
            pathSegments[depth] = index;
            throw createContractViolationError(
              `${owner} emit produced a sparse array at ${formatCurrentPath(depth + 1)}.`,
            );
          }
        }
      }
      for (let index = 0; index < length; index++) {
        const entry = output[index];
        if (entry === undefined) {
          pathSegments[depth] = index;
          throw createContractViolationError(
            `${owner} emit produced an array with undefined element at ${formatCurrentPath(depth + 1)}.`,
          );
        }
        pathSegments[depth] = index;
        output[index] = snapshotValue(entry, depth + 1, shouldCheckResources);
      }
      return output;
    }
    const expectedClip = shouldCheckResources ? hostClips?.get(input) : undefined;
    const output = Object.create(null) as Record<string, unknown>;
    const fields = input as Record<string, unknown>;
    // ⚡直接在隔离的输出对象上暂存字段值，先完成所有 getter，再递归复制子容器
    const keys = Object.keys(fields);
    for (const key of keys) {
      const entry = fields[key];
      if (entry !== undefined) output[key] = entry;
    }
    if (shouldCheckResources) {
      if ('resources' in input || ('clipRef' in output && output.clipRef !== undefined && expectedClip === undefined)) {
        throw createContractViolationError(
          `${owner} output ${formatCurrentPath(depth)}: provider cannot declare resources or clipRef; use input properties instead.`,
        );
      }
      if (
        'kind' in output &&
        output.kind === 'resourceRef' &&
        (!('id' in output) || !allowedResourceIds?.has(output.id as string))
      ) {
        throw createContractViolationError(
          `${owner} output ${formatCurrentPath(depth)}: resource reference '${'id' in output ? String(output.id) : ''}' was not supplied to this provider; use input fill or stroke instead.`,
        );
      }
    }
    for (const key of keys) {
      const entry = output[key];
      if (
        (entry !== null && typeof entry === 'object') ||
        (typeof entry === 'number' && !Number.isFinite(entry)) ||
        typeof entry === 'function' ||
        typeof entry === 'symbol' ||
        typeof entry === 'bigint'
      ) {
        pathSegments[depth] = key;
        output[key] = snapshotValue(entry, depth + 1, shouldCheckResources && key !== 'meta');
      }
    }
    if (expectedClip !== undefined && !isJsonStructurallyEqual(expectedClip, output)) {
      throw createContractViolationError(`${owner} cannot modify a host text clip group.`);
    }
    return output;
  };
  return snapshotValue(value, 0) as T;
};

/** 校验已复制且有限的数值非负；省略的可选值无需校验 */
export const assertProviderOutputNonNegative = (owner: string, value: number | undefined, path: string): void => {
  if (value !== undefined && value < 0) {
    throw createContractViolationError(`${owner} emit produced an invalid ${path}.`);
  }
};

/** 在统一 fatal boundary 内物化并校验 provider 发出的 Scene primitive 列表 */
export const snapshotScenePrimitives = (
  owner: string,
  emitted: Iterable<ScenePrimitive>,
  allowedResourceIds: ReadonlySet<string> = new Set(),
  hostClips?: WeakMap<object, ScenePrimitive>,
): Array<ScenePrimitive> =>
  guardProviderOutput(owner, () => {
    if ('resources' in emitted)
      throw createContractViolationError(`${owner} output: provider cannot declare resources.`);
    const pathSegments: Array<string | number> = [];
    return Array.from(emitted, primitive => {
      const primitiveSnapshot = snapshotProviderOutputJson(
        owner,
        primitive,
        'Scene primitive',
        allowedResourceIds,
        hostClips,
      );
      assertScenePrimitive(owner, primitiveSnapshot, pathSegments, 0);
      return primitiveSnapshot;
    });
  });
