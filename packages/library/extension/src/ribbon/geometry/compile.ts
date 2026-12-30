import type {
  PathCommand,
  PathDefinitionLayout,
  PathLayoutPart,
  PathDefinitionConfig,
  HostPathLabel,
} from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';

import type { RibbonCapDefinition } from '../cap-contract';
import type { RibbonWidthProfileDefinition } from '../profile-contract';
import { resolveRibbonOptions, resolveRibbonWidth } from '../resolve';
import type { CanonicalRibbonPath } from '../resolve';
import type { IRRibbonLabel } from '../schema';
import { segmentsFromCommands, directionToSectionAxis, sampleAtDistance } from './centerline';
import { endpointLabelInput } from './endpoint-label';
import { boundaryOutlineCommands, outlineCommands, ribbonCrossSection } from './outline';
import type { RibbonLayoutContext, CanonicalRibbonSource, RibbonSegment } from './types';
import { widthFunction, calculateSampleCount } from './width';

/** 已合并宿主默认配置并保留带状路径内外放置方式的标签配置 */
type CompiledRibbonLabel = { label: HostPathLabel } & Pick<IRRibbonLabel, 'placement'>;

/** 归一化带状路径标签列表并补全宿主默认值。未指定 `side` 时斜向或内置标签默认 `'center'`，其余默认 `'top'` */
const resolveRibbonLabels = (
  label: IRRibbonLabel | Array<IRRibbonLabel> | undefined,
  resolveHostLabel: RibbonLayoutContext['resolveHostLabel'],
): Array<CompiledRibbonLabel> => {
  if (label === undefined) return [];
  const labels = Array.isArray(label) ? label : [label];
  return labels.map(({ placement, ...source }) => ({
    label: resolveHostLabel({
      ...source,
      side: source.side ?? (source.sloped === true || placement === 'inside' ? 'center' : 'top'),
    }),
    placement,
  }));
};

/** 为沿路径标签采样中心线附着点、切向及相对带状边缘的法向偏移量，按 `align` 与 `placement` 决定内外偏移 */
const materializedSamples = (
  segments: ReadonlyArray<RibbonSegment>,
  totalLength: number,
  labels: ReadonlyArray<CompiledRibbonLabel>,
  widthAt: (offset: number) => number,
  endpointAxes: { start?: Vector2; end?: Vector2 },
  align: 'center' | 'left' | 'right',
  round: (value: number) => number,
): Array<Readonly<{ point: Position; tangent: Vector2; sideOffset?: number }>> =>
  labels.map(({ label, placement }) => {
    const offset = Math.max(0, Math.min(1, label.position));
    const sample = sampleAtDistance(segments, totalLength, offset * totalLength);
    const section = ribbonCrossSection({
      sample,
      offset,
      widthAt,
      endpointAxes,
      align,
      round,
    });

    const boundaryOffset =
      label.side === 'bottom'
        ? align === 'left'
          ? 0
          : align === 'right'
            ? section.width
            : section.width / 2
        : align === 'right'
          ? 0
          : align === 'left'
            ? section.width
            : section.width / 2;
    return {
      point: section.center,
      tangent: sample.tangent,
      sideOffset:
        placement === 'inside' ? Math.max(0, boundaryOffset - label.distance) : boundaryOffset + label.distance,
    };
  });

/** 带状路径布局阶段传给发射阶段的闭合轮廓与标签部件句柄 */
export type RibbonLayoutOutput = {
  outline: { commands: Array<PathCommand>; points: Array<Position> };
  labels: Array<PathLayoutPart<'labels'>>;
};

/** 计算带状路径的局部轮廓、标签位置与占位点集（支持 `boundary` 与 `centerline` 模式）。宽度轮廓或端帽未注册或几何非法时抛出 `RetikzExtensionError` */
export const layoutRibbonPath = (
  path: PathDefinitionConfig<CanonicalRibbonPath>,
  context: RibbonLayoutContext,
  profileRegistry: ReadonlyMap<string, RibbonWidthProfileDefinition>,
  capRegistry: ReadonlyMap<string, RibbonCapDefinition>,
): PathDefinitionLayout<RibbonLayoutOutput> => {
  const options = resolveRibbonOptions(path.kindOptions);
  const ribbon: CanonicalRibbonSource = { ...path, ...options };

  if (ribbon.mode === 'boundary') {
    const outline = boundaryOutlineCommands({
      upper: context.materializePath({ children: ribbon.upper }),
      lower: context.materializePath({ children: ribbon.lower }),
    });

    return { boundsPoints: outline.points, outputInput: { outline, labels: [] } };
  }

  const { segments, totalLength } = segmentsFromCommands({ commands: context.materializePath(), source: 'centerline' });
  const endpointAxes = {
    start: ribbon.start.direction === 'auto' ? undefined : directionToSectionAxis(ribbon.start.direction, 'start'),
    end: ribbon.end.direction === 'auto' ? undefined : directionToSectionAxis(ribbon.end.direction, 'end'),
  };
  const widthResolution = resolveRibbonWidth(ribbon.width, profileRegistry, 'path.kindOptions.width');
  const widthAt = widthFunction(widthResolution, totalLength);
  const sampleCount = calculateSampleCount(ribbon.sampling, totalLength);
  const stops = ribbon.width.kind === 'stops' ? ribbon.width.stops : [];
  const outline = outlineCommands({
    segments,
    totalLength,
    sampleCount,
    widthAt,
    endpointAxes,
    align: ribbon.align,
    startEndpointCap: ribbon.start.cap,
    endEndpointCap: ribbon.end.cap,
    capRegistry,
    widthBeforeEnd:
      ribbon.width.kind === 'stops' && ribbon.width.interpolation === 'step' && stops.at(-1)?.offset === 1
        ? stops.at(-2)?.value
        : undefined,
    featureOffsets: stops.map(stop => stop.offset),
    jumpOffsets:
      ribbon.width.kind === 'stops' && ribbon.width.interpolation === 'step' ? stops.map(stop => stop.offset) : [],
    round: context.round,
  });

  const labels = ribbon.label === undefined ? [] : resolveRibbonLabels(ribbon.label, context.resolveHostLabel);
  const samples =
    labels.length === 0
      ? []
      : materializedSamples(segments, totalLength, labels, widthAt, endpointAxes, ribbon.align, context.round);
  const parts: Array<PathLayoutPart<'labels'>> = [];
  if (labels.length)
    parts.push(
      context.layoutHostLabels({
        labels: labels.map(item => item.label),
        samples,
        sourcePath: ['kindOptions', 'label'],
      }),
    );
  if (ribbon.start.label !== undefined || ribbon.end.label !== undefined)
    parts.push(
      context.layoutBoundaryLabels([
        ...(ribbon.start.label === undefined ? [] : endpointLabelInput('start', ribbon.start.label, outline.start)),
        ...(ribbon.end.label === undefined ? [] : endpointLabelInput('end', ribbon.end.label, outline.end)),
      ]),
    );
  return {
    boundsPoints: [...outline.points, ...samples.map(s => s.point), ...parts.flatMap(part => part.boundsPoints)],
    outputInput: { outline, labels: parts },
  };
};
