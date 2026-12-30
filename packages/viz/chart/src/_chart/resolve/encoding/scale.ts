import type { ScaleDefinition } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import { resolvePositionScaleDescriptor } from '@retikz/plot';
import type { IRPlotScaleOperation } from '@retikz/plot';

import type { ChartEncodingResolveContext, CanonicalChartFieldMapping } from '../../contract';
import type { IRChartSource } from '../../schemas';
import { invalidEncoding, mappingPathOf, mappingScaleOf, objectValueOf } from './shared';
import type { ChartEncodingSlotDescriptor } from './types';

const requireScaleOperation = (
  scales: ReadonlyMap<string, ScaleDefinition>,
  operation: IRPlotScaleOperation,
  path: ReadonlyArray<string | number>,
): IRPlotScaleOperation => {
  const definition = scales.get(operation.type);
  if (definition === undefined) {
    throw invalidEncoding(`Chart scale type "${operation.type}" is not registered`, path);
  }

  return operation;
};

/** exact encoding scale declaration、reference 与 recipe fallback 的连接结果 */
type ChartEncodingScaleResolution = Readonly<{
  /** 字段映射显式产生的尺度操作 */
  scales: ReadonlyArray<IRPlotScaleOperation>;
  /** 参与引用解析的 Plot 扩展尺度 */
  extensionScales: ReadonlyArray<IRPlotScaleOperation>;
  /** 位置角色到实际采用尺度名称的映射 */
  positionScales: Readonly<Record<string, string>>;
  /** 已被显式尺度替代、需移除的 recipe 缺省尺度名称 */
  removedRecipeScales: ReadonlySet<string>;
}>;

/** 解析精确字段映射中的比例尺声明与引用并与配方默认比例尺及 `plotExtension.scales` 对齐。会将非位置通道的比例尺名称写回 `directEncodings`；比例尺未注册、冲突、缺失或不兼容时抛错 */
export const resolveChartEncodingScales = <
  TSource extends IRChartSource,
  TEncodingSlot extends Extract<keyof TSource['recipe']['encodings'], string>,
>(
  context: ChartEncodingResolveContext<TSource>,
  descriptors: ReadonlyArray<ChartEncodingSlotDescriptor<TEncodingSlot>>,
  directEncodings: JsonObject,
): ChartEncodingScaleResolution => {
  const assertScaleCompatible = (
    descriptor: ChartEncodingSlotDescriptor,
    scaleType: string,
    path: ReadonlyArray<string | number>,
  ): void => {
    const expected = descriptor.scale;
    if (expected === undefined)
      throw invalidEncoding(`Chart encoding "${descriptor.slot}" does not support named scales`, path);
    if (expected.type !== undefined && scaleType !== expected.type)
      throw invalidEncoding(`Chart scale is incompatible with encoding "${descriptor.slot}"`, path);
    if (
      expected.family === 'position' &&
      resolvePositionScaleDescriptor(scaleType, {
        positionScaleDescriptors: context.registries.positionScaleDescriptors,
      }) === undefined
    ) {
      throw invalidEncoding(`Chart scale is incompatible with encoding "${descriptor.slot}"`, path);
    }
  };

  const extensionScales = context.source.plotExtension?.scales ?? [];
  const extensionScaleByName = new Map<string, IRPlotScaleOperation>();

  for (const [index, operation] of extensionScales.entries()) {
    if (extensionScaleByName.has(operation.name)) {
      throw invalidEncoding(`Plot scale "${operation.name}" is declared more than once`, [
        'plotExtension',
        'scales',
        index,
        'name',
      ]);
    }

    extensionScaleByName.set(operation.name, operation);
  }

  const fallbackByName = new Map<string, Readonly<{ slot: string; scaleType: string }>>();

  for (const descriptor of descriptors) {
    const scale = descriptor.scale;
    if (scale?.recipeFallback !== undefined) {
      const fallback = scale.recipeFallback;
      fallbackByName.set(fallback.name, {
        slot: descriptor.slot,
        scaleType: fallback.type,
      });
    }
  }

  const encodingScaleByName = new Map<string, Readonly<{ slot: string; scaleType: string }>>();
  const encodingScaleBySlot = new Map<string, IRPlotScaleOperation>();

  for (const descriptor of descriptors) {
    const value = context.encodings[descriptor.slot];
    const scale = mappingScaleOf(value);
    const operation = scale === undefined ? undefined : objectValueOf(scale.operation);
    if (operation === undefined) continue;

    const path = [...mappingPathOf(descriptor.slot), 'scale'];
    const scaleOperation = requireScaleOperation(context.registries.scales, operation as IRPlotScaleOperation, path);
    const existing = encodingScaleByName.get(scaleOperation.name);
    if (existing !== undefined) {
      throw invalidEncoding(
        `Chart scale "${scaleOperation.name}" is already declared by encoding "${existing.slot}"`,
        path,
      );
    }

    if (extensionScaleByName.has(scaleOperation.name)) {
      throw invalidEncoding(`Chart scale "${scaleOperation.name}" is also declared by plotExtension`, path);
    }

    const fallback = fallbackByName.get(scaleOperation.name);
    if (fallback !== undefined && fallback.slot !== descriptor.slot) {
      throw invalidEncoding(`Chart scale "${scaleOperation.name}" conflicts with another recipe fallback`, path);
    }

    assertScaleCompatible(descriptor, scaleOperation.type, path);
    encodingScaleByName.set(scaleOperation.name, { slot: descriptor.slot, scaleType: scaleOperation.type });
    encodingScaleBySlot.set(descriptor.slot, scaleOperation);
  }

  const positionScales: Record<string, string> = {};
  const removedRecipeScales = new Set<string>();
  const encodingScales: Array<IRPlotScaleOperation> = [];

  for (const descriptor of descriptors) {
    const mapping = directEncodings[descriptor.slot] as CanonicalChartFieldMapping | undefined;
    if (mapping === undefined) continue;

    const scale = mappingScaleOf(context.encodings[descriptor.slot]);
    if (scale === undefined) {
      const scaleDescriptor = descriptor.scale;
      if (scaleDescriptor?.positionRole === undefined && scaleDescriptor?.recipeFallback !== undefined) {
        directEncodings[descriptor.slot] = {
          ...mapping,
          scale: scaleDescriptor.recipeFallback.name,
        } satisfies CanonicalChartFieldMapping;
      }
      continue;
    }

    const path = [...mappingPathOf(descriptor.slot), 'scale'];
    let name: string;
    const declaredScale = encodingScaleBySlot.get(descriptor.slot);
    const declaresOperation = declaredScale !== undefined;
    if (declaredScale !== undefined) {
      name = declaredScale.name;
      encodingScales.push(declaredScale);
    } else {
      const reference = scale.reference;
      if (typeof reference !== 'string') throw invalidEncoding('Chart scale reference must be non-empty', path);

      name = reference;
      const encodingScaleType = encodingScaleByName.get(reference)?.scaleType;
      const extensionEntry = extensionScaleByName.get(reference);
      const fallback = fallbackByName.get(reference);
      if (fallback !== undefined && fallback.slot !== descriptor.slot) {
        throw invalidEncoding(
          `Chart recipe fallback scale "${reference}" belongs to encoding "${fallback.slot}"`,
          path,
        );
      }

      const extensionScaleType =
        extensionEntry === undefined
          ? undefined
          : requireScaleOperation(context.registries.scales, extensionEntry, path).type;
      const scaleType = encodingScaleType ?? extensionScaleType ?? fallback?.scaleType;
      if (scaleType === undefined) throw invalidEncoding(`Chart scale reference "${reference}" does not exist`, path);

      assertScaleCompatible(descriptor, scaleType, path);
    }

    const scaleDescriptor = descriptor.scale;
    if (scaleDescriptor?.positionRole !== undefined) {
      positionScales[scaleDescriptor.positionRole] = name;
    } else {
      directEncodings[descriptor.slot] = { ...mapping, scale: name } satisfies CanonicalChartFieldMapping;
    }

    const recipeFallback = scaleDescriptor?.recipeFallback;
    if (recipeFallback !== undefined && (declaresOperation || name !== recipeFallback.name)) {
      removedRecipeScales.add(recipeFallback.name);
    }
  }

  return { scales: encodingScales, extensionScales, positionScales, removedRecipeScales };
};
