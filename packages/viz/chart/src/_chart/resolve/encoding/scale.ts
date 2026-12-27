import type { ScaleDefinition } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import { resolvePositionScalePolicy } from '@retikz/plot';
import type { IRPlotScaleOperation } from '@retikz/plot';

import type { ChartEncodingResolveContext, CanonicalChartFieldMapping } from '../../contract';
import type { IRChartSource } from '../../schemas';
import { invalidEncoding, mappingPathOf, mappingScaleOf, objectValueOf } from './shared';
import type { ChartEncodingFieldConsumer, CanonicalScaleSource } from './types';

type ScaleOperationResolution = Readonly<{
  operation: IRPlotScaleOperation;
  source: CanonicalScaleSource;
}>;

const resolveScaleSource = (
  scales: ReadonlyMap<string, ScaleDefinition>,
  operation: IRPlotScaleOperation,
  path: ReadonlyArray<string | number>,
): ScaleOperationResolution => {
  const definition = scales.get(operation.type);
  if (definition === undefined) {
    throw invalidEncoding(`Chart scale type "${operation.type}" is not registered`, path);
  }

  return {
    operation,
    source: {
      type: operation.type,
    },
  };
};

/** exact encoding scale declaration、reference 与 recipe fallback 的连接结果 */
type ChartEncodingScaleResolution = Readonly<{
  /** 字段映射显式产生的尺度操作 */
  scales: ReadonlyArray<IRPlotScaleOperation>;
  /** 解析并补齐后的 Plot 扩展尺度 */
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
  consumers: ReadonlyArray<ChartEncodingFieldConsumer<TEncodingSlot>>,
  directEncodings: JsonObject,
): ChartEncodingScaleResolution => {
  const assertScaleCompatible = (
    consumer: ChartEncodingFieldConsumer,
    source: CanonicalScaleSource,
    path: ReadonlyArray<string | number>,
  ): void => {
    const expected = consumer.scale;
    if (expected === undefined)
      throw invalidEncoding(`Chart encoding "${consumer.slot}" does not support named scales`, path);
    if (expected.type !== undefined && source.type !== expected.type)
      throw invalidEncoding(`Chart scale is incompatible with encoding "${consumer.slot}"`, path);
    if (
      expected.family === 'position' &&
      resolvePositionScalePolicy(source.type, {
        positionScalePolicies: context.runtime.positionScalePolicies,
      }) === undefined
    ) {
      throw invalidEncoding(`Chart scale is incompatible with encoding "${consumer.slot}"`, path);
    }
  };

  const extensionScales = [...(context.source.plotExtension?.scales ?? [])];
  const extensionScaleByName = new Map<string, Readonly<{ index: number; operation: IRPlotScaleOperation }>>();

  for (const [index, operation] of extensionScales.entries()) {
    if (extensionScaleByName.has(operation.name)) {
      throw invalidEncoding(`Plot scale "${operation.name}" is declared more than once`, [
        'plotExtension',
        'scales',
        index,
        'name',
      ]);
    }

    extensionScaleByName.set(operation.name, { index, operation });
  }

  const fallbackByName = new Map<string, Readonly<{ slot: string; source: CanonicalScaleSource }>>();

  for (const consumer of consumers) {
    const scale = consumer.scale;
    if (scale?.recipeFallback !== undefined) {
      const fallback = scale.recipeFallback;
      fallbackByName.set(fallback.name, {
        slot: consumer.slot,
        source: { type: fallback.type },
      });
    }
  }

  const encodingScaleByName = new Map<string, Readonly<{ slot: string } & ScaleOperationResolution>>();
  const encodingScaleBySlot = new Map<string, ScaleOperationResolution>();

  for (const consumer of consumers) {
    const value = context.encodings[consumer.slot];
    const scale = mappingScaleOf(value);
    const operation = scale === undefined ? undefined : objectValueOf(scale.operation);
    if (operation === undefined) continue;

    const resolved = resolveScaleSource(context.runtime.scales, operation as IRPlotScaleOperation, [
      ...mappingPathOf(consumer.slot),
      'scale',
    ]);
    const scaleOperation = resolved.operation;
    const path = [...mappingPathOf(consumer.slot), 'scale'];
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
    if (fallback !== undefined && fallback.slot !== consumer.slot) {
      throw invalidEncoding(`Chart scale "${scaleOperation.name}" conflicts with another recipe fallback`, path);
    }

    assertScaleCompatible(consumer, resolved.source, path);
    encodingScaleByName.set(scaleOperation.name, { slot: consumer.slot, ...resolved });
    encodingScaleBySlot.set(consumer.slot, resolved);
  }

  const positionScales: Record<string, string> = {};
  const removedRecipeScales = new Set<string>();
  const encodingScales: Array<IRPlotScaleOperation> = [];

  for (const consumer of consumers) {
    const mapping = directEncodings[consumer.slot] as CanonicalChartFieldMapping | undefined;
    if (mapping === undefined) continue;

    const scale = mappingScaleOf(context.encodings[consumer.slot]);
    if (scale === undefined) {
      const scaleConsumer = consumer.scale;
      if (scaleConsumer?.positionRole === undefined && scaleConsumer?.recipeFallback !== undefined) {
        directEncodings[consumer.slot] = {
          ...mapping,
          scale: scaleConsumer.recipeFallback.name,
        } satisfies CanonicalChartFieldMapping;
      }
      continue;
    }

    const path = [...mappingPathOf(consumer.slot), 'scale'];
    let name: string;
    const declaredScale = encodingScaleBySlot.get(consumer.slot);
    const declaresOperation = declaredScale !== undefined;
    if (declaredScale !== undefined) {
      name = declaredScale.operation.name;
      encodingScales.push(declaredScale.operation);
    } else {
      const reference = scale.reference;
      if (typeof reference !== 'string') throw invalidEncoding('Chart scale reference must be non-empty', path);

      name = reference;
      const encodingSource = encodingScaleByName.get(reference)?.source;
      const extensionEntry = extensionScaleByName.get(reference);
      const fallback = fallbackByName.get(reference);
      if (fallback !== undefined && fallback.slot !== consumer.slot) {
        throw invalidEncoding(
          `Chart recipe fallback scale "${reference}" belongs to encoding "${fallback.slot}"`,
          path,
        );
      }

      let resolvedExtension: ScaleOperationResolution | undefined;
      if (extensionEntry !== undefined) {
        resolvedExtension = resolveScaleSource(context.runtime.scales, extensionEntry.operation, path);
        extensionScales[extensionEntry.index] = resolvedExtension.operation;
        name = resolvedExtension.operation.name;
      }

      const source = encodingSource ?? resolvedExtension?.source ?? fallback?.source;
      if (source === undefined) throw invalidEncoding(`Chart scale reference "${reference}" does not exist`, path);

      assertScaleCompatible(consumer, source, path);
    }

    const scaleConsumer = consumer.scale;
    if (scaleConsumer?.positionRole !== undefined) {
      positionScales[scaleConsumer.positionRole] = name;
    } else {
      directEncodings[consumer.slot] = { ...mapping, scale: name } satisfies CanonicalChartFieldMapping;
    }

    const recipeFallback = scaleConsumer?.recipeFallback;
    if (recipeFallback !== undefined && (declaresOperation || name !== recipeFallback.name)) {
      removedRecipeScales.add(recipeFallback.name);
    }
  }

  return { scales: encodingScales, extensionScales, positionScales, removedRecipeScales };
};
