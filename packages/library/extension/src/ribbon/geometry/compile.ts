import type { PathCommand, PathDefinitionLayout, PathLayoutPart, PathDefinitionConfig, PathLabel } from '@retikz/core';

import type { RibbonCapDefinition } from '../cap-contract';
import type { RibbonWidthProfileDefinition } from '../profile-contract';
import { resolveRibbonOptions, resolveRibbonWidth } from '../resolve';
import type { CanonicalRibbonPath } from '../resolve';
import type { IRRibbonLabel } from '../schema';
import { segmentsFromCommands, directionToSectionAxis, sampleAtDistance } from './centerline';
import { endpointLabelInput } from './endpoint-label';
import { boundaryOutlineCommands, outlineCommands, ribbonCrossSection } from './outline';
import type { RibbonLayoutOptions, RibbonLike, RibbonSegment } from './types';
import { widthFunction, calculateSampleCount } from './width';

/** 已合并宿主默认配置并保留带状路径内外放置方式的标签配置 */
type CompiledRibbonLabel = { label: PathLabel } & Pick<IRRibbonLabel, 'placement'>;

/**
 * 归一化带状路径标签列表并补全宿主标签默认属性
 * @description 未显式指定 `side` 时，斜向标签或内置于带状区域内部的标签默认居中对齐（`'center'`），其余标签默认置于上方（`'top'`）
 * @param label 单个标签、标签数组或未配置
 * @param context 提供宿主标签解析服务的编译上下文
 * @returns 解析完成后的标签配置数组
 */
const resolveRibbonLabels = (
  label: IRRibbonLabel | Array<IRRibbonLabel> | undefined,
  context: RibbonLayoutOptions,
): Array<CompiledRibbonLabel> => {
  if (label === undefined) return [];
  const labels = Array.isArray(label) ? label : [label];
  return labels.map(({ placement, ...source }) => ({
    label: context.resolveHostLabel({
      ...source,
      side: source.side ?? (source.sloped === true || placement === 'inside' ? 'center' : 'top'),
    }),
    placement,
  }));
};

/**
 * 为每条沿路径标签采样中心线附着点、切向及相对带状边缘的法向偏移量
 * @description 根据对齐方式与标签所在侧计算中心线到对应边界的距离，再按 `placement` 决定向带状内部缩进或向外侧偏移
 * @param segments 按路径顺序排列的中心线段列表
 * @param totalLength 中心线总弧长
 * @param labels 已补全默认值的标签配置列表
 * @param widthAt 按归一化位置返回带宽的求值函数
 * @param endpointAxes 起终点显式端面轴向覆盖
 * @param align 带状区域相对中心线的对齐方式
 * @param round 输出坐标取整函数
 * @returns 与 `labels` 一一对应的采样位置、切向与侧向偏移结果数组
 */
const materializedSamples = (
  segments: ReadonlyArray<RibbonSegment>,
  totalLength: number,
  labels: ReadonlyArray<CompiledRibbonLabel>,
  widthAt: (offset: number) => number,
  endpointAxes: { start?: [number, number]; end?: [number, number] },
  align: 'center' | 'left' | 'right',
  round: (value: number) => number,
): Array<Readonly<{ point: [number, number]; tangent: [number, number]; sideOffset?: number }>> =>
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
  outline: { commands: Array<PathCommand>; points: Array<[number, number]> };
  labels: Array<PathLayoutPart<'labels'>>;
};

/**
 * 计算带状路径的局部轮廓、标签位置和占位
 * @description `boundary` 模式直接物化上下两条边界曲线并首尾封口；`centerline` 模式先物化中心线并解析宽度、
 * 采样密度与起终点端帽，生成带状闭合轮廓后再依次布局沿路径标签与端点边界标签
 * @param path 已通过 schema 解析的带状路径定义配置
 * @param context 宿主编译器提供的路径物化、坐标取整、标签布局服务
 * @param profileRegistry 可用的宽度轮廓定义注册表
 * @param capRegistry 可用的端帽定义注册表
 * @returns 用于发射的轮廓、标签引用与完整占位点集
 * @throws 当宽度轮廓或端帽未注册、或几何计算非法时抛出 `RetikzExtensionError`
 */
export const layoutRibbonPath = (
  path: PathDefinitionConfig<CanonicalRibbonPath>,
  context: RibbonLayoutOptions,
  profileRegistry: ReadonlyMap<string, RibbonWidthProfileDefinition>,
  capRegistry: ReadonlyMap<string, RibbonCapDefinition>,
): PathDefinitionLayout<RibbonLayoutOutput> => {
  const options = resolveRibbonOptions(path.kindOptions);
  const ribbon: RibbonLike = { ...path, ...options };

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

  const labels = ribbon.label === undefined ? [] : resolveRibbonLabels(ribbon.label, context);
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
        ...(ribbon.start.label === undefined ? [] : endpointLabelInput('start', ribbon.start, outline.start)),
        ...(ribbon.end.label === undefined ? [] : endpointLabelInput('end', ribbon.end, outline.end)),
      ]),
    );
  return {
    boundsPoints: [...outline.points, ...samples.map(s => s.point), ...parts.flatMap(part => part.boundsPoints)],
    outputInput: { outline, labels: parts },
  };
};
