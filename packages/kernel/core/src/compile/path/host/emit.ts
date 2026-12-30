import type {
  CompiledPathAppearance,
  PathDefinitionEmitContext,
  ScenePrimitive,
  PathLayoutPart,
} from '../../../contract';
import { visitSceneContent } from '../../../contract';
import { strokePath } from '../../../providers';
import { createContractViolationError, guardProviderOutput, resolveStrokePathProviders } from '../../../resolve';
import { snapshotProviderOutputJson, snapshotScenePrimitives } from '../../_shared';
import { emitPathHostLabels } from '../label';
import { emitStrokePath, wrapPathPrimitiveOutput } from '../stroke';
import type { PreparedStrokePathCompilation } from '../stroke';
import type { BoundPathResolution, PathCompileContext, PathEmitOutput } from '../types';
import type { PathSelection } from './layout';
import { resolveExposedPath } from './layout';

/** ⚡只复制宿主已生成的 JSON 描边数据，保留共享引用与 undefined，避免通用结构化克隆开销 */
const cloneStrokeOutput = (output: PathEmitOutput): PathEmitOutput => {
  const copies = new WeakMap<object, object>();
  // 递归脱离可变容器，同次输出内的别名仍指向同一副本
  const cloneValue = (value: unknown): unknown => {
    if (value === null || typeof value !== 'object') return value;
    const cached = copies.get(value);
    if (cached !== undefined) return cached;
    if (Array.isArray(value)) {
      const copy = new Array<unknown>(value.length);
      copies.set(value, copy);
      for (let index = 0; index < value.length; index++) copy[index] = cloneValue(value[index]);
      return copy;
    }
    const copy: Record<string, unknown> = {};
    copies.set(value, copy);
    for (const key of Object.keys(value)) {
      const entry = cloneValue((value as Record<string, unknown>)[key]);
      if (key === '__proto__')
        Object.defineProperty(copy, key, { value: entry, enumerable: true, configurable: true, writable: true });
      else copy[key] = entry;
    }
    return copy;
  };
  return cloneValue(output) as PathEmitOutput;
};

/** 从同一定义的已选布局生成输出，重复 emitPart 只复制隔离结果，不重做图元 */
export const emitDefinedPath = (
  resolution: BoundPathResolution,
  context: PathCompileContext,
  selection: PathSelection,
  prepared?: PreparedStrokePathCompilation,
) => {
  const { canonicalPath, definition } = resolution;
  const { round, resources } = context;
  const builtin = definition === strokePath;
  const { parts, outputInput, transforms } = selection;
  const allowedResourceIds = new Set<string>();
  const hostClips = new WeakMap<object, ScenePrimitive>();
  const strokeEmitContext = {
    round,
    options: {
      registerPaint: context.registerPaint,
      registerClipPath: context.registerClipPath,
    },
  };
  const resolveHostStroke = () =>
    resolution.stroke === undefined
      ? resolveStrokePathProviders(resolution, {
          isInlineMathEnabled: context.lowerTex !== undefined,
          warn: (code, message) => context.onWarn({ code, message, path: resolution.irPath }),
          theme: context.theme,
          ...context.registries,
          round,
          irPath: resolution.irPath,
        })
      : { ...resolution, stroke: resolution.stroke };
  const cache = new Map<object, Array<ScenePrimitive>>();
  let stroke = prepared;
  let active = true;
  const assertActive = () => {
    if (!active) throw createContractViolationError('Expired Path emit context.');
  };
  const registerPaint: PathCompileContext['registerPaint'] = paint => {
    const registered = context.registerPaint(paint);
    if (typeof registered === 'object' && registered.kind === 'resourceRef') allowedResourceIds.add(registered.id);
    return registered;
  };
  // 只认证本次返回给 Definition 的宿主裁绘组，校验时比对其隔离快照
  const recordHostClips = (primitives: ReadonlyArray<ScenePrimitive>) => {
    for (const primitive of primitives) {
      if (primitive.type !== 'group') continue;
      if (primitive.clipRef !== undefined)
        hostClips.set(primitive, snapshotProviderOutputJson('Path host', primitive, 'text clip'));
      recordHostClips(primitive.children);
    }
    return primitives;
  };

  let appearance: CompiledPathAppearance | undefined;
  // 只有 Definition 实际读取外观时才登记对应 paint，描边缓存命中不触发重复登记
  const getOrCreateAppearance = (): CompiledPathAppearance => {
    if (appearance !== undefined) return appearance;
    const resolvedFill = canonicalPath.fill === undefined ? undefined : registerPaint(canonicalPath.fill);
    const resolvedStroke = canonicalPath.stroke === undefined ? undefined : registerPaint(canonicalPath.stroke);
    appearance = Object.freeze({
      isStrokeEnabled: canonicalPath.isStrokeEnabled,
      ...(canonicalPath.color === undefined ? {} : { color: canonicalPath.color }),
      ...(resolvedFill === undefined ? {} : { fill: resolvedFill }),
      ...(resolvedStroke === undefined ? {} : { stroke: resolvedStroke }),
      fillRule: canonicalPath.fillRule,
      strokeWidth: canonicalPath.strokeWidth,
      ...(canonicalPath.dashPattern.length === 0 ? {} : { dashPattern: canonicalPath.dashPattern }),
      dashOffset: canonicalPath.dashOffset,
      lineCap: canonicalPath.lineCap,
      lineJoin: canonicalPath.lineJoin,
      opacity: canonicalPath.opacity,
      fillOpacity: canonicalPath.fillOpacity,
      strokeOpacity: canonicalPath.strokeOpacity,
      ...(canonicalPath.shadow === undefined ? {} : { shadow: canonicalPath.shadow }),
      blendMode: canonicalPath.blendMode,
    });
    return appearance;
  };

  const emitPart = (part: PathLayoutPart<'stroke' | 'labels'>) => {
    assertActive();
    const slot = parts.get(part);
    if (!slot) throw createContractViolationError('Path part must belong to the selected layout.');
    let primitives = cache.get(part);
    if (!primitives) {
      if (slot.kind === 'labels') primitives = emitPathHostLabels(resolution, slot.items, context);
      else {
        const source = slot.derived
          ? slot.source
          : resolution === slot.source || resolution.canonicalPath === slot.source.canonicalPath
            ? slot.source
            : resolveHostStroke();
        const emit = emitStrokePath(source, slot.layout, strokeEmitContext, slot.derived ? undefined : prepared?.emit);
        if (!slot.derived) stroke = { layout: prepared?.layout, emit };
        const raw = emit.overall?.primitives ?? [];
        primitives =
          slot.derived && raw.length
            ? wrapPathPrimitiveOutput({
                path: source.canonicalPath,
                primitive: raw[0],
                bodyPrimitives: raw,
                transforms: slot.transforms,
              })
            : raw;
      }
      cache.set(part, primitives);
    }
    if (builtin) return primitives;
    const result = cloneStrokeOutput({ primitives, boundsPoints: [] });
    const current = resources();
    visitSceneContent({ primitives: result.primitives, resources: current }, primitive => {
      if (primitive.type === 'group' || primitive.type === 'text') return;
      for (const value of [primitive.fill, primitive.stroke])
        if (typeof value === 'object' && value.kind === 'resourceRef') allowedResourceIds.add(value.id);
    });
    if (current.clips.length > 0) recordHostClips(result.primitives);
    return result.primitives;
  };
  const exposedPath = resolveExposedPath(resolution);
  const api: PathDefinitionEmitContext = {
    get path() {
      assertActive();
      return exposedPath;
    },
    round: value => {
      assertActive();
      return round(value);
    },
    get appearance() {
      assertActive();
      return getOrCreateAppearance();
    },
    emitPart,
  };
  const emit = definition.emit as (api: PathDefinitionEmitContext, input: unknown) => Iterable<ScenePrimitive>;
  try {
    const produced = Reflect.apply(emit, definition, [api, outputInput]);
    const bodyPrimitives = guardProviderOutput("Path '" + definition.name + "'", () => {
      if (typeof produced[Symbol.iterator] !== 'function')
        throw createContractViolationError('Path emit must return an iterable of primitives.');
      if ('resources' in produced) throw createContractViolationError('Path provider cannot declare resources.');
      return builtin
        ? Array.from(produced)
        : snapshotScenePrimitives("Path '" + definition.name + "'", produced, allowedResourceIds, hostClips);
    });
    const primitives = bodyPrimitives.length
      ? wrapPathPrimitiveOutput({ path: canonicalPath, primitive: bodyPrimitives[0], bodyPrimitives, transforms })
      : [];
    return { primitives, stroke };
  } finally {
    active = false;
  }
};
