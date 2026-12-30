import type { ChartEncodingResolution, ChartEncodingResolveContext } from '../../contract';
import type { IRChartSource } from '../../schemas';
import { resolveChartEncodingScales } from './scale';
import { resolveChartEncodingTransforms } from './transform';
import type { ChartEncodingSlotDescriptor } from './types';

/** 将配方的精确字段映射解析为直接字段绑定、派生聚合变换与比例尺连接 */
export const resolveChartEncodingMappings = <
  TSource extends IRChartSource,
  TEncodingSlot extends Extract<keyof TSource['recipe']['encodings'], string>,
  TDescriptorSlot extends TEncodingSlot,
>(
  context: ChartEncodingResolveContext<TSource>,
  encodingSlots: ReadonlyArray<TEncodingSlot>,
  descriptors: ReadonlyArray<ChartEncodingSlotDescriptor<TDescriptorSlot>>,
): ChartEncodingResolution => {
  const transforms = resolveChartEncodingTransforms(context, encodingSlots, descriptors);
  const scales = resolveChartEncodingScales(context, descriptors, transforms.encodings);

  return {
    encodings: transforms.encodings,
    transform: transforms.records.map(record => ({
      operation: record.operation,
    })),
    scales: scales.scales,
    extensionScales: scales.extensionScales,
    positionScales: scales.positionScales,
    removedRecipeScales: scales.removedRecipeScales,
  };
};
