import type { CurveSegmentSample } from '@retikz/math';
import { RAD_TO_DEG } from '@retikz/math';

import type { GroupPrimitive, PaintResource, PaintValue, ScenePrimitive, Transform } from '../../../contract';
import type { CanonicalPathMark } from '../../../resolve';
import {
  combineOpacity,
  createContractViolationError,
  createLayoutProbeRecoverableError,
  isFatalProbeError,
  isLayoutProbeRecoverableError,
  safeThrownDetail,
} from '../../../resolve';
import { snapshotScenePrimitives } from '../../_shared';
import type { PaintRegistry, RegisterPaint } from '../../resource';
import { findCanonicalImporter } from '../../resource';
import { materializeMarkerPrimitive } from '../../scene';
import type { MarkerPlacementContext } from '../../scene';

/** 由共同定义生成箭头或沿线标记的局部图元 */
export const emitMarkPrimitives = (
  resolution: Pick<CanonicalPathMark, 'mark' | 'definition'>,
  round: (value: number) => number,
  registerPaint: RegisterPaint,
  owner: { label: string; providerKey: string },
): Array<ScenePrimitive> => {
  const { mark, definition } = resolution;
  const contextStroke: PaintValue = { kind: 'contextStroke' };
  const stroke = registerPaint(mark.stroke) ?? contextStroke;
  const fill = registerPaint(mark.fill) ?? contextStroke;
  const allowedResourceIds = new Set<string>();
  for (const paint of [stroke, fill]) {
    if (typeof paint === 'object' && paint.kind === 'resourceRef') allowedResourceIds.add(paint.id);
  }
  let emitted: Array<ScenePrimitive>;
  try {
    const output = definition.emit({
      params: mark.params,
      stroke,
      fill,
      strokeWidth: mark.strokeWidth,
      fillRule: mark.fillRule,
      fillOpacity: mark.fillOpacity,
      strokeOpacity: mark.strokeOpacity,
      shadow: mark.shadow,
      blendMode: mark.blendMode,
      dashPattern: mark.dashPattern,
      dashOffset: mark.dashOffset,
      lineCap: mark.lineCap,
      lineJoin: mark.lineJoin,
      round,
    });
    if ('resources' in output)
      throw createContractViolationError(`${owner.label} output: provider cannot declare resources.`);
    emitted = Array.from(output);
  } catch (cause) {
    if (isFatalProbeError(cause) || isLayoutProbeRecoverableError(cause)) throw cause;
    throw createLayoutProbeRecoverableError(`${owner.label} emit failed: ${safeThrownDetail(cause)}`, {
      cause,
      providerKey: owner.providerKey,
    });
  }
  return snapshotScenePrimitives(owner.label, emitted, allowedResourceIds);
};

/** 比较正式绘制值，不依赖宿主返回对象的身份 */
const isPaintValueEqual = (left: PaintValue, right: PaintValue): boolean => {
  if (typeof left === 'string' || typeof right === 'string') return left === right;
  return left.kind === 'resourceRef'
    ? right.kind === 'resourceRef' && left.id === right.id
    : right.kind === 'contextStroke';
};

/** 隔离求得的内容及沿用的局部资源身份，不包含注册器 */
export type MarkVisual = {
  content: Array<ScenePrimitive>;
  references: Array<string>;
  resources: ReadonlyArray<PaintResource>;
};

/** 在隔离局部注册表中预发射沿线标记图元并收集其传递绘制资源闭包 */
export const emitLocalMarkVisual = (
  resolution: CanonicalPathMark,
  round: (value: number) => number,
  local: PaintRegistry | undefined,
  owner: { label: string; providerKey: string },
): MarkVisual => {
  const references: Array<string> = [];
  const content = emitMarkPrimitives(
    resolution,
    round,
    paint => {
      if (typeof paint !== 'object') return paint;
      const reference = local?.register(paint);
      if (typeof reference !== 'object' || reference.kind !== 'resourceRef')
        throw createContractViolationError(owner.label + ' has no local paint reference');
      references.push(reference.id);
      return reference;
    },
    owner,
  );
  if (!local || !references.length) return { content, references, resources: [] };
  // 共用注册器以去重相同 Pattern，但不能把此前其他标记的资源前缀写入当前项
  const ids = new Set(references);
  const collect = (primitive: ScenePrimitive) => {
    if (primitive.type === 'group') primitive.children.forEach(collect);
    else if (primitive.type !== 'text')
      for (const value of [primitive.fill, primitive.stroke])
        if (typeof value === 'object' && value.kind === 'resourceRef') ids.add(value.id);
  };
  // 一次性索引当前局部注册表，避免闭包遍历时按单个 ID 反复全量扫描
  const resourceById = new Map(local.getResources().map(resource => [resource.id, resource]));
  // Set 迭代会继续访问本轮追加的依赖，最终按原登记顺序提取闭包
  for (const id of ids) {
    const resource = resourceById.get(id);
    if (resource !== undefined && 'tile' in resource) resource.tile.motif.forEach(collect);
  }
  return { content, references, resources: local.getResources(ids) };
};

/** 按宿主重绑表替换局部图元中的绘制资源引用，不改动元数据 */
const remapPaintReference = (
  paint: PaintValue | undefined,
  bindings: ReadonlyMap<string, PaintValue>,
  owner: { label: string },
): PaintValue | undefined => {
  if (typeof paint !== 'object' || paint.kind !== 'resourceRef') return paint;
  const bound = bindings.get(paint.id);
  if (bound === undefined) {
    throw createContractViolationError(`${owner.label} references unbound local paint resource '${paint.id}'.`);
  }
  return bound;
};

/** 递归重绑隔离图元的绘制引用，保持缓存内容不可变 */
const remapMarkPrimitive = (
  primitive: ScenePrimitive,
  bindings: ReadonlyMap<string, PaintValue>,
  owner: { label: string },
): ScenePrimitive => {
  if (primitive.type === 'group') {
    return {
      ...primitive,
      children: primitive.children.map(child => remapMarkPrimitive(child, bindings, owner)),
    };
  }
  if (primitive.type === 'text') return primitive;
  const fill = remapPaintReference(primitive.fill, bindings, owner);
  const stroke = remapPaintReference(primitive.stroke, bindings, owner);
  if (primitive.type === 'path') {
    const arrowStart =
      primitive.arrowStart === undefined
        ? undefined
        : {
            ...primitive.arrowStart,
            marker: primitive.arrowStart.marker.map(child => remapMarkPrimitive(child, bindings, owner)),
          };
    const arrowEnd =
      primitive.arrowEnd === undefined
        ? undefined
        : {
            ...primitive.arrowEnd,
            marker: primitive.arrowEnd.marker.map(child => remapMarkPrimitive(child, bindings, owner)),
          };
    if (fill === primitive.fill && stroke === primitive.stroke && arrowStart === undefined && arrowEnd === undefined) {
      return primitive;
    }
    return {
      ...primitive,
      ...(fill === undefined ? {} : { fill }),
      ...(stroke === undefined ? {} : { stroke }),
      ...(arrowStart === undefined ? {} : { arrowStart }),
      ...(arrowEnd === undefined ? {} : { arrowEnd }),
    };
  }
  if (fill === primitive.fill && stroke === primitive.stroke) return primitive;
  return {
    ...primitive,
    ...(fill === undefined ? {} : { fill }),
    ...(stroke === undefined ? {} : { stroke }),
  };
};

/** 正式选择后重绑，保留资源别名的一致性检查 */
export const bindMarkVisual = (
  visual: MarkVisual,
  resolution: CanonicalPathMark,
  context: Readonly<{
    round: (value: number) => number;
    registerPaint: RegisterPaint;
    label: string;
  }>,
): Array<ScenePrimitive> => {
  const { mark } = resolution;
  const { content, references, resources } = visual;
  if (!references.length) return content;
  const { round, registerPaint, label } = context;
  const owner = { label };
  const adopt = findCanonicalImporter(registerPaint, round);
  if (adopt) {
    for (const resource of resources) adopt(resource);
    return content;
  }
  const bindings = new Map<string, PaintValue>();
  let changed = false;
  let index = 0;
  for (const paint of [mark.stroke, mark.fill]) {
    if (typeof paint !== 'object') continue;
    const reference = { kind: 'resourceRef' as const, id: references[index++] };
    const registered = registerPaint(paint);
    const value: PaintValue =
      typeof registered === 'string'
        ? registered
        : registered?.kind === 'resourceRef'
          ? { kind: 'resourceRef', id: registered.id }
          : { kind: 'contextStroke' };
    const prior = bindings.get(reference.id);
    if (prior !== undefined && !isPaintValueEqual(prior, value)) {
      throw createContractViolationError(owner.label + ' has conflicting host paint bindings for ' + reference.id);
    }
    bindings.set(reference.id, value);
    if (!isPaintValueEqual(reference, value)) changed = true;
  }
  return changed ? content.map(primitive => remapMarkPrimitive(primitive, bindings, owner)) : content;
};

/** 依据路径切线、尺寸与局部锚点计算标记变换 */
export const placePathMark = (
  canon: CanonicalPathMark,
  sample: CurveSegmentSample,
  context: Pick<MarkerPlacementContext, 'round' | 'rotate' | 'strokeWidth'>,
): Array<Transform> => [
  { kind: 'translate', x: context.round(sample.point[0]), y: context.round(sample.point[1]) },
  {
    kind: 'rotate',
    degrees: context.round(
      typeof context.rotate === 'number'
        ? context.rotate
        : Math.atan2(sample.tangent[1], sample.tangent[0]) * RAD_TO_DEG,
    ),
  },
  {
    kind: 'scale',
    x: context.round((canon.geometry.resolvedLength * context.strokeWidth) / canon.geometry.baseSize),
    y: context.round((canon.geometry.resolvedWidth * context.strokeWidth) / canon.geometry.baseSize),
  },
  { kind: 'translate', x: context.round(-canon.geometry.anchor[0]), y: context.round(-canon.geometry.anchor[1]) },
];

/** 放置局部内容并应用当前宿主外观，保持缓存内容不变 */
export const placeMarkPrimitives = (
  primitives: Array<ScenePrimitive>,
  canon: CanonicalPathMark,
  transforms: Array<Transform>,
  context: Pick<MarkerPlacementContext, 'contextStroke' | 'hostOpacity'>,
): GroupPrimitive => ({
  type: 'group',
  transforms: transforms.map(transform => ({ ...transform })),
  children: primitives.map(primitive =>
    materializeMarkerPrimitive(
      primitive,
      context.contextStroke,
      combineOpacity(canon.mark.opacity, context.hostOpacity),
    ),
  ),
});
