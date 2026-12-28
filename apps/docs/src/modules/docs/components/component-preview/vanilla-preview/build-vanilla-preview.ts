import type { IRChartSource } from '@retikz/chart';
import { renderChart } from '@retikz/chart-vanilla';
import { lineChart, slopeChart } from '@retikz/chart-vanilla/line';
import type { LineChartOptions, SlopeChartOptions } from '@retikz/chart-vanilla/line';
import type {
  BubbleChartOptions,
  ConnectedScatterChartOptions,
  RangedDotChartOptions,
  RegressionChartOptions,
  ScatterChartOptions,
  StripChartOptions,
} from '@retikz/chart-vanilla/point';
import {
  bubbleChart,
  connectedScatterChart,
  rangedDotChart,
  regressionChart,
  scatterChart,
  stripChart,
} from '@retikz/chart-vanilla/point';
import { LineChartSchema, SlopeChartSchema } from '@retikz/chart/line';
import type { IRLineChart, IRSlopeChart } from '@retikz/chart/line';
import type {
  IRBubbleChart,
  IRConnectedScatterChart,
  IRRangedDotChart,
  IRRegressionChart,
  IRScatterChart,
  IRStripChart,
} from '@retikz/chart/point';
import {
  BubbleChartSchema,
  ConnectedScatterChartSchema,
  RangedDotChartSchema,
  RegressionChartSchema,
  ScatterChartSchema,
  StripChartSchema,
} from '@retikz/chart/point';
import type { IRChild, TextFont, TextMeasurer, ThemeDefinition } from '@retikz/core';
import { fallbackMeasurer, mergeThemeTokens } from '@retikz/core';
import type { Datasets, DataRecord } from '@retikz/data';
import type { PropertyPath } from '@retikz/foundation';
import type { InputBranchDiagram } from '@retikz/lane-vanilla/branch';
import { branchDiagram } from '@retikz/lane-vanilla/branch';
import type { BranchDiagramDefinitionOptions, IRBranchDiagram } from '@retikz/lane/branch';
import { BranchDiagramSchema, lanesBranchLayoutDefinition } from '@retikz/lane/branch';
import type { InputLayoutGuides } from '@retikz/layout';
import {
  flexLayoutDefinition,
  FlexLayoutSchema,
  gridLayoutDefinition,
  GridLayoutSchema,
  LAYOUT_NAMESPACE,
  LayoutType,
  overlayLayoutDefinition,
  OverlayLayoutSchema,
  trackLayoutDefinition,
  TrackLayoutSchema,
} from '@retikz/layout';
import { flexLayout, gridLayout, overlayLayout, trackLayout } from '@retikz/layout-vanilla';
import type { InputFlowDiagram } from '@retikz/link-vanilla/flow';
import { flowDiagram } from '@retikz/link-vanilla/flow';
import type { FlowDiagramDefinitionOptions, IRFlowDiagram } from '@retikz/link/flow';
import { FlowDiagramSchema, layeredFlowLayoutDefinition } from '@retikz/link/flow';
import type { IRPlot, PlotProviderParams } from '@retikz/plot';
import { PlotSchema } from '@retikz/plot';
import { renderPlot } from '@retikz/plot-vanilla';
import * as blocks from '@retikz/standard-vanilla/block';
import { tree, queue, stack, chain, matrix, array, map } from '@retikz/standard-vanilla/collection';
import type { InputChainItem } from '@retikz/standard-vanilla/collection';
import { axes, grid, legend, surface } from '@retikz/standard-vanilla/presentation';
import { arc, circle, ellipse, polygon, rectangle, sector, star } from '@retikz/standard-vanilla/shape';
import { isBlockPart, mapBlockChildren, CodeEntitySchema } from '@retikz/standard/block';
import type { FunctionBodyItem } from '@retikz/standard/block';
import type {
  IRTree,
  IRQueue,
  IRStack,
  IRChain,
  IRChainItem,
  IRCell,
  IRMatrix,
  IRArray,
  IRMap,
} from '@retikz/standard/collection';
import {
  treeDefinition,
  queueDefinition,
  stackDefinition,
  chainDefinition,
  matrixDefinition,
  arrayDefinition,
  mapDefinition,
} from '@retikz/standard/collection';
import {
  axesDefinition,
  AxesSchema,
  gridDefinition,
  GridSchema,
  legendDefinition,
  LegendSchema,
  surfaceDefinition,
  SurfaceSchema,
} from '@retikz/standard/presentation';
import {
  CircleSchema,
  circleDefinition,
  EllipseSchema,
  ellipseDefinition,
  RectangleSchema,
  rectangleDefinition,
  PolygonSchema,
  polygonDefinition,
  StarSchema,
  starDefinition,
  ArcSchema,
  arcDefinition,
  SectorSchema,
  sectorDefinition,
} from '@retikz/standard/shape';
import type { IRTable, TableProviderParams } from '@retikz/table';
import { TableSchema, TableStructureKind } from '@retikz/table';
import { embedTable } from '@retikz/table-vanilla';
import { embed as embedCard } from '@retikz/vanilla';
import type { InputChild } from '@retikz/vanilla';
import { compileToScene, renderToSvg, scene, scope } from '@retikz/vanilla';

import { PreviewThemeDefinitionBundle } from '../theme/presets';
import { collectPreviewDefinitions, formatVanillaValue, irToVanillaCode } from '../utils';
import type { PreviewIR } from '../utils/build-preview-ir';
import type { BuildVanillaPreviewOptions, VanillaPreviewArtifact } from './types';

type CompositeChild = IRChild & { namespace: string; type: string };

let previewMeasureCanvas: HTMLCanvasElement | null = null;

let previewMeasureContext: CanvasRenderingContext2D | null = null;

/** 让自动 Vanilla SVG 使用与当前文档页面一致的浏览器字体指标 */
const browserPreviewMeasurer: TextMeasurer = (text: string, font: TextFont) => {
  if (typeof document === 'undefined') return fallbackMeasurer(text, font);
  if (previewMeasureCanvas === null) {
    previewMeasureCanvas = document.createElement('canvas');
    previewMeasureContext = previewMeasureCanvas.getContext('2d');
  }

  if (previewMeasureContext === null) return fallbackMeasurer(text, font);

  const inheritedFamily = getComputedStyle(document.body).fontFamily.trim();
  const family = font.family ?? (inheritedFamily.length > 0 ? inheritedFamily : 'sans-serif');
  previewMeasureContext.font = `${font.style ?? 'normal'} ${font.weight ?? 'normal'} ${font.size}px ${family}`;
  const metrics = previewMeasureContext.measureText(text);
  const ascent = Math.max(0, metrics.actualBoundingBoxAscent);
  const descent = Math.max(0, metrics.actualBoundingBoxDescent);

  return {
    width: metrics.width,
    height: ascent + descent || font.size * 1.2,
    ascent,
    descent,
  };
};

const isComposite = (child: IRChild): child is CompositeChild => 'namespace' in child;

const collectComposites = (children: ReadonlyArray<IRChild>): Array<CompositeChild> => {
  const composites: Array<CompositeChild> = [];

  const visit = (child: IRChild): void => {
    if (isComposite(child)) {
      composites.push(child);
      return;
    }

    if (child.type === 'scope') child.children.forEach(visit);
  };

  children.forEach(visit);

  return composites;
};

const outputSize = (preview: PreviewIR): { width?: number; height?: number } => ({
  ...(typeof preview.width === 'number' ? { width: preview.width } : {}),
  ...(typeof preview.height === 'number' ? { height: preview.height } : {}),
});

const diagnostic = (message: string): VanillaPreviewArtifact => ({ code: `// ${message}` });

/** 把纯 Core IR 子项转换为不含运行时编写信息的 Vanilla 配置 */
const convertCoreChild = (child: IRChild): InputChild => {
  if ('namespace' in child) throw new Error(`Unexpected Tier 2 composite "${child.namespace}.${child.type}".`);
  if (child.type !== 'scope') return child;

  return {
    ...child,
    children: child.children.map(convertCoreChild),
  };
};

const mergePreviewTheme = (
  base: PreviewIR['ir']['theme'],
  override: BuildVanillaPreviewOptions['theme'],
): BuildVanillaPreviewOptions['theme'] => {
  if (base === undefined) return override;
  if (override === undefined) return base;
  const name = override.name ?? base.name;
  const mode = override.mode ?? base.mode;
  const tokens =
    base.tokens === undefined
      ? override.tokens
      : override.tokens === undefined
        ? base.tokens
        : mergeThemeTokens(base.tokens, override.tokens);
  const dark =
    base.dark === undefined
      ? override.dark
      : override.dark === undefined
        ? base.dark
        : mergeThemeTokens(base.dark, override.dark);
  return {
    ...(name === undefined ? {} : { name }),
    ...(mode === undefined ? {} : { mode }),
    ...(tokens === undefined ? {} : { tokens }),
    ...(dark === undefined ? {} : { dark }),
  };
};

const buildCorePreview = (preview: PreviewIR, options: BuildVanillaPreviewOptions): VanillaPreviewArtifact => {
  const sceneTheme = mergePreviewTheme(preview.ir.theme, options.theme);
  const input = scene({
    ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    ...(preview.ir.viewBox !== undefined ? { viewBox: preview.ir.viewBox } : {}),
    ...(preview.ir.animations !== undefined ? { animations: preview.ir.animations } : {}),
    children: preview.ir.children.map(convertCoreChild),
  });
  const compileResult = compileToScene(input, {
    compile: {
      ...preview.compile,
      themeDefinitions: mergeCoreThemeDefinitions(preview.compile?.themeDefinitions),
      measureText: preview.compile?.measureText ?? options.measureText,
    },
  });
  const svg = renderToSvg(compileResult.scene, { output: outputSize(preview) });

  try {
    return { code: irToVanillaCode(preview.sourceIr, preview.compile), svg };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...diagnostic(message), svg };
  }
};

type StandardKind =
  | 'circle'
  | 'ellipse'
  | 'rectangle'
  | 'polygon'
  | 'star'
  | 'arc'
  | 'sector'
  | 'grid'
  | 'axes'
  | 'surface'
  | 'legend'
  | 'queue'
  | 'tree'
  | 'stack'
  | 'chain'
  | 'matrix'
  | 'array'
  | 'map';

type LayoutKind = LayoutType;

type LibraryConversionState = {
  standardKinds: Set<StandardKind>;
  layoutKinds: Set<LayoutKind>;
  runtimeInputsByPath: ReadonlyMap<string, unknown>;
  flowOptions: FlowDiagramDefinitionOptions;
  branchOptions: BranchDiagramDefinitionOptions;
};

const layoutGuidesAt = (state: LibraryConversionState, path: PropertyPath): InputLayoutGuides | undefined => {
  const input = state.runtimeInputsByPath.get(path.join('.'));
  if (typeof input === 'object' && input !== null && 'guides' in input) {
    return (input as { guides?: InputLayoutGuides }).guides;
  }
  return undefined;
};

const convertStandardChild = (child: CompositeChild, state: LibraryConversionState): InputChild => {
  if (isBlockPart(child)) {
    return embedCard({
      adapter: blocks.blockInputEmbedAdapter,
      id: child.id,
      props: mapBlockChildren(child, nested => convertPreviewChild(nested, state)),
    });
  }
  if (child.type.endsWith('Block')) {
    const source = CodeEntitySchema.parse(child);
    switch (source.type) {
      case 'classBlock':
        return blocks.classBlock(source);
      case 'objectBlock':
        return blocks.objectBlock(source);
      case 'typeBlock':
        return blocks.typeBlock(source);
      case 'instanceBlock':
        return blocks.instanceBlock(source);
      case 'packageBlock':
        return blocks.packageBlock(source);
      case 'moduleBlock':
        return blocks.moduleBlock(source);
      case 'functionBlock': {
        const { body: rawBody, ...rest } = source;
        if (rawBody === undefined || typeof rawBody === 'string') return blocks.functionBlock(source);
        const convertBodyItem = (item: FunctionBodyItem): FunctionBodyItem<InputChild> =>
          typeof item === 'string' || !('type' in item) ? item : convertPreviewChild(item, state);
        const body = Array.isArray(rawBody)
          ? rawBody.map(convertBodyItem)
          : {
              sections: rawBody.sections.map(section => ({
                ...section,
                items: section.items.map(convertBodyItem),
              })),
            };
        return blocks.functionBlock({ ...rest, body });
      }
    }
  }
  state.standardKinds.add(child.type as StandardKind);

  switch (child.type) {
    case 'circle': {
      const { namespace: _namespace, type: _type, ...input } = CircleSchema.parse(child);
      void _namespace;
      void _type;

      return circle(input);
    }
    case 'ellipse': {
      const { namespace: _namespace, type: _type, ...input } = EllipseSchema.parse(child);
      void _namespace;
      void _type;

      return ellipse(input);
    }
    case 'rectangle': {
      const { namespace: _namespace, type: _type, ...input } = RectangleSchema.parse(child);
      void _namespace;
      void _type;

      return rectangle(input);
    }
    case 'polygon': {
      const { namespace: _namespace, type: _type, ...input } = PolygonSchema.parse(child);
      void _namespace;
      void _type;

      return polygon(input);
    }
    case 'star': {
      const { namespace: _namespace, type: _type, ...input } = StarSchema.parse(child);
      void _namespace;
      void _type;

      return star(input);
    }
    case 'arc': {
      const { namespace: _namespace, type: _type, ...input } = ArcSchema.parse(child);
      void _namespace;
      void _type;

      return arc(input);
    }
    case 'sector': {
      const { namespace: _namespace, type: _type, ...input } = SectorSchema.parse(child);
      void _namespace;
      void _type;

      return sector(input);
    }
    case 'grid': {
      const { namespace: _namespace, type: _type, ...input } = GridSchema.parse(child);
      void _namespace;
      void _type;

      return grid(input);
    }
    case 'axes': {
      const { namespace: _namespace, type: _type, ...input } = AxesSchema.parse(child);
      void _namespace;
      void _type;

      return axes(input);
    }
    case 'legend': {
      const { namespace: _namespace, type: _type, title, content, ...input } = LegendSchema.parse(child);
      void _namespace;
      void _type;
      const convertTextOrChild = (value: string | IRChild) =>
        typeof value === 'string' ? value : convertPreviewChild(value, state);
      const normalizedContent =
        content.kind === 'items'
          ? {
              ...content,
              items: content.items.map(item => ({
                ...item,
                sample: convertPreviewChild(item.sample, state),
                ...(item.label === undefined ? {} : { label: convertTextOrChild(item.label) }),
              })),
            }
          : {
              ...content,
              sample: convertPreviewChild(content.sample, state),
              ticks: content.ticks.map(tick => ({
                ...tick,
                ...(tick.label === undefined ? {} : { label: convertTextOrChild(tick.label) }),
              })),
            };

      return legend({
        ...input,
        ...(title === undefined ? {} : { title: convertTextOrChild(title) }),
        content: normalizedContent,
      });
    }
    case 'chain': {
      const { namespace, type, items, data, skeleton, dataExpand, ...input } = child as IRChain;
      void namespace;
      void type;
      if (skeleton !== undefined) return chain({ ...input, skeleton });
      if (data !== undefined) return chain({ ...input, data, ...(dataExpand === undefined ? {} : { dataExpand }) });

      const convert = (sequence: Array<IRChainItem>): Array<InputChainItem> =>
        sequence.map(item =>
          typeof item === 'string'
            ? item
            : item.kind === 'parallel'
              ? { ...item, branches: item.branches.map(branch => ({ items: convert(branch.items) })) }
              : item.content === undefined || typeof item.content === 'string'
                ? item
                : { ...item, content: convertPreviewChild(item.content, state) },
        );

      return chain({ ...input, items: convert(items) });
    }
    case 'matrix': {
      const { namespace: _namespace, type: _type, data, items, skeleton, dataExpand, ...input } = child as IRMatrix;
      void _namespace;
      void _type;
      if (skeleton !== undefined) return matrix({ ...input, skeleton });
      if (data !== undefined) return matrix({ ...input, data, ...(dataExpand === undefined ? {} : { dataExpand }) });

      return matrix({
        ...input,
        items: items.map(row =>
          row.map(cell =>
            typeof cell === 'string'
              ? cell
              : {
                  ...cell,
                  content:
                    cell.content === undefined || typeof cell.content === 'string'
                      ? cell.content
                      : convertPreviewChild(cell.content, state),
                },
          ),
        ),
      });
    }
    case 'tree': {
      const { namespace: _namespace, type: _type, ...input } = child as IRTree;
      void _namespace;
      void _type;
      return tree(input);
    }
    case 'queue': {
      const { namespace: _namespace, type: _type, data, items, skeleton, dataExpand, ...input } = child as IRQueue;
      void _namespace;
      void _type;
      if (skeleton !== undefined) return queue({ ...input, skeleton });
      if (data !== undefined) return queue({ ...input, data, ...(dataExpand === undefined ? {} : { dataExpand }) });

      return queue({
        ...input,
        items: items.map(cell =>
          typeof cell === 'string'
            ? cell
            : {
                ...cell,
                content:
                  cell.content === undefined || typeof cell.content === 'string'
                    ? cell.content
                    : convertPreviewChild(cell.content, state),
              },
        ),
      });
    }
    case 'stack': {
      const { namespace: _namespace, type: _type, data, items, skeleton, dataExpand, ...input } = child as IRStack;
      void _namespace;
      void _type;
      if (skeleton !== undefined) return stack({ ...input, skeleton });
      if (data !== undefined) return stack({ ...input, data, ...(dataExpand === undefined ? {} : { dataExpand }) });

      return stack({
        ...input,
        items: items.map(cell =>
          typeof cell === 'string'
            ? cell
            : {
                ...cell,
                content:
                  cell.content === undefined || typeof cell.content === 'string'
                    ? cell.content
                    : convertPreviewChild(cell.content, state),
              },
        ),
      });
    }
    case 'array': {
      const source = child as IRArray;
      if (source.skeleton !== undefined || source.data !== undefined) {
        const { namespace: _namespace, type: _type, ...input } = source;
        return array(input);
      }
      const { namespace: _namespace, type: _type, items, ...input } = source;
      return array({
        ...input,
        items: items.map(cell =>
          typeof cell === 'string'
            ? cell
            : {
                ...cell,
                content:
                  cell.content === undefined || typeof cell.content === 'string'
                    ? cell.content
                    : convertPreviewChild(cell.content, state),
              },
        ),
      });
    }
    case 'map': {
      const { namespace: _namespace, type: _type, data, entries, skeleton, dataExpand, ...input } = child as IRMap;
      void _namespace;
      void _type;
      const convertCell = (cell: string | IRCell) =>
        typeof cell === 'string'
          ? cell
          : {
              ...cell,
              content:
                cell.content === undefined || typeof cell.content === 'string'
                  ? cell.content
                  : convertPreviewChild(cell.content, state),
            };
      if (skeleton !== undefined) return map({ ...input, skeleton });
      if (data !== undefined) return map({ ...input, data, ...(dataExpand === undefined ? {} : { dataExpand }) });

      return map({
        ...input,
        entries: entries.map(entry => ({ key: convertCell(entry.key), value: convertCell(entry.value) })),
      });
    }
    case 'surface': {
      const { namespace: _namespace, type: _type, child: nested, ...input } = SurfaceSchema.parse(child);
      void _namespace;
      void _type;

      return surface({
        ...input,
        child: convertPreviewChild(nested, state),
      });
    }
    default:
      throw new Error(`Unsupported Standard composite "${child.namespace}.${child.type}".`);
  }
};

const convertLayoutChild = (child: CompositeChild, state: LibraryConversionState, path: PropertyPath): InputChild => {
  state.layoutKinds.add(child.type as LayoutKind);
  const guides = layoutGuidesAt(state, path);
  const guidesProps = guides === undefined ? {} : { guides };

  switch (child.type) {
    case LayoutType.Flex: {
      const { namespace: _namespace, type: _type, children, ...input } = FlexLayoutSchema.parse(child);
      void _namespace;
      void _type;

      return flexLayout({
        ...input,
        ...guidesProps,
        children: children.map((item, index) => ({
          ...item,
          child: convertPreviewChild(item.child, state, [...path, 'children', index, 'child']),
        })),
      });
    }
    case LayoutType.Grid: {
      const { namespace: _namespace, type: _type, children, ...input } = GridLayoutSchema.parse(child);
      void _namespace;
      void _type;

      return gridLayout({
        ...input,
        ...guidesProps,
        children: children.map((item, index) => ({
          ...item,
          child: convertPreviewChild(item.child, state, [...path, 'children', index, 'child']),
        })),
      });
    }
    case LayoutType.Overlay: {
      const { namespace: _namespace, type: _type, children, ...input } = OverlayLayoutSchema.parse(child);
      void _namespace;
      void _type;

      return overlayLayout({
        ...input,
        ...guidesProps,
        children: children.map((item, index) => ({
          ...item,
          child: convertPreviewChild(item.child, state, [...path, 'children', index, 'child']),
        })),
      });
    }
    case LayoutType.Track: {
      const { namespace: _namespace, type: _type, children, ...input } = TrackLayoutSchema.parse(child);
      void _namespace;
      void _type;

      return trackLayout({
        ...input,
        ...guidesProps,
        children: children.map((item, itemIndex) => ({
          ...item,
          slots: item.slots.map((slot, slotIndex) => {
            if (slot === null) return null;
            if ('type' in slot) {
              return convertPreviewChild(slot, state, [...path, 'children', itemIndex, 'slots', slotIndex]);
            }

            return {
              ...slot,
              child:
                slot.child === null
                  ? null
                  : convertPreviewChild(slot.child, state, [
                      ...path,
                      'children',
                      itemIndex,
                      'slots',
                      slotIndex,
                      'child',
                    ]),
            };
          }),
        })),
      });
    }
    default:
      throw new Error(`Unsupported Layout composite "${child.namespace}.${child.type}".`);
  }
};

const convertPreviewChild = (
  child: IRChild,
  libraryState: LibraryConversionState,
  path: PropertyPath = [],
): InputChild => {
  if (isComposite(child)) {
    if (child.namespace === 'standard') return convertStandardChild(child, libraryState);
    if (child.namespace === LAYOUT_NAMESPACE) return convertLayoutChild(child, libraryState, path);
    if (child.namespace === 'link' && child.type === 'flow') {
      const source = FlowDiagramSchema.parse(child);
      return flowDiagram({
        ...flowAuthoringInput(source),
        ...libraryState.flowOptions,
      });
    }
    if (child.namespace === 'lane' && child.type === 'branch') {
      const source = BranchDiagramSchema.parse(child);
      return branchDiagram({
        ...branchAuthoringInput(source),
        ...libraryState.branchOptions,
      });
    }

    throw new Error(`Unsupported composite "${child.namespace}.${child.type}".`);
  }

  if (child.type !== 'scope') return child;

  const { children, type: _type, ...config } = child;
  void _type;

  return scope(
    config,
    children.map((nested, index) => convertPreviewChild(nested, libraryState, [...path, 'children', index])),
  );
};

const standardDefinitionByName = {
  circleDefinition,
  ellipseDefinition,
  rectangleDefinition,
  polygonDefinition,
  starDefinition,
  arcDefinition,
  sectorDefinition,

  gridDefinition,
  axesDefinition,
  treeDefinition,
  queueDefinition,
  stackDefinition,
  chainDefinition,
  matrixDefinition,
  arrayDefinition,
  mapDefinition,
  surfaceDefinition,
  legendDefinition,
} as const;

const layoutDefinitionByName = {
  flexLayoutDefinition,
  gridLayoutDefinition,
  overlayLayoutDefinition,
  trackLayoutDefinition,
} as const;

const buildLibraryPreview = (preview: PreviewIR, options: BuildVanillaPreviewOptions): VanillaPreviewArtifact => {
  const flowOptions = extractFlowProviderOptions(preview);
  const branchOptions = extractBranchProviderOptions(preview);
  const libraryState: LibraryConversionState = {
    standardKinds: new Set(),
    layoutKinds: new Set(),
    runtimeInputsByPath: new Map((preview.runtimeInputs ?? []).map(binding => [binding.path.join('.'), binding.input])),
    flowOptions: flowOptions.runtime,
    branchOptions: branchOptions.runtime,
  };
  const sceneTheme = mergePreviewTheme(preview.ir.theme, options.theme);
  const input = scene({
    ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    ...(preview.ir.viewBox !== undefined ? { viewBox: preview.ir.viewBox } : {}),
    ...(preview.ir.animations !== undefined ? { animations: preview.ir.animations } : {}),
    children: preview.ir.children.map((child, index) => convertPreviewChild(child, libraryState, ['children', index])),
  });

  const definitionNames = collectPreviewDefinitions(
    preview.ir.children,
    libraryState.standardKinds,
    libraryState.layoutKinds,
  );

  const definitions = [
    ...(preview.compile?.composites ?? []),
    ...definitionNames.standard.map(name => standardDefinitionByName[name]),
    ...definitionNames.layout.map(name => layoutDefinitionByName[name]),
  ];

  const compile = {
    ...preview.compile,
    composites: definitions,
    themeDefinitions: mergeCoreThemeDefinitions(preview.compile?.themeDefinitions),
    measureText: options.measureText ?? preview.compile?.measureText ?? browserPreviewMeasurer,
  };

  const compileResult = compileToScene(input, { compile });
  const svg = renderToSvg(compileResult.scene, { output: outputSize(preview) });

  try {
    const representableFlow = assertRepresentableFlowOptions(flowOptions.contributed);
    const representableBranch = assertRepresentableBranchOptions(branchOptions.contributed);
    return {
      code: irToVanillaCode(preview.sourceIr, {
        ...preview.compile,
        theme: sceneTheme,
        ...(preview.runtimeInputs === undefined ? {} : { runtimeInputs: preview.runtimeInputs }),
        ...(representableFlow.defaultFlowLayout === undefined
          ? {}
          : { flowDefaultLayout: representableFlow.defaultFlowLayout }),
        ...(representableBranch.defaultBranchLayout === undefined
          ? {}
          : { branchDefaultLayout: representableBranch.defaultBranchLayout }),
      }),
      svg,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...diagnostic(message), svg };
  }
};

/** 从 Plot 或 Table 提供者的具名参数中读取预览数据集 */
const findProviderDataset = (
  preview: PreviewIR,
  namespace: 'plot' | 'table',
  reference: string,
  label: string,
): Datasets | null => {
  let dataset: Array<DataRecord> | undefined;

  for (const contribution of preview.contributions) {
    for (const provider of contribution.providers) {
      if (
        provider.key.capability !== 'composite' ||
        provider.key.namespace !== namespace ||
        provider.key.type !== namespace ||
        provider.params === undefined
      )
        continue;

      // 官方完整 key 对应各自公开的参数契约；通用 Core 目录仅保存擦除视图
      const { datasets } = provider.params as PlotProviderParams | TableProviderParams;
      if (!Object.hasOwn(datasets, reference)) continue;
      const candidate = datasets[reference];
      if (dataset !== undefined && dataset !== candidate) {
        throw new Error(`${label} dataset reference "${reference}" resolves to different values.`);
      }

      dataset = candidate;
    }
  }

  return dataset === undefined ? null : { [reference]: dataset };
};

/** 读取 Plot 提供器的本地数据集 */
const findPlotDataset = (preview: PreviewIR, spec: IRPlot): Datasets | null =>
  findProviderDataset(preview, 'plot', spec.data.reference, 'Plot');

const buildPlotCode = (spec: IRPlot, datasets: Datasets, layout: ReturnType<typeof outputSize>): string => {
  const options = Object.keys(layout).length > 0 ? `, ${formatVanillaValue({ layout })}` : '';
  return `import { renderPlot } from '@retikz/plot-vanilla';\n\nconst spec = ${formatVanillaValue(spec)};\nconst datasets = ${formatVanillaValue(datasets)};\n\nexport const svg = renderPlot(spec, datasets${options});\n`;
};

const buildPlotPreview = (
  preview: PreviewIR,
  composite: CompositeChild,
  options: BuildVanillaPreviewOptions,
): VanillaPreviewArtifact => {
  const spec = PlotSchema.parse(composite);
  const datasets = findPlotDataset(preview, spec);
  if (datasets === null) {
    return diagnostic(`Cannot generate Vanilla preview: Plot dataset "${spec.data.reference}" was not captured.`);
  }

  const layout = outputSize(preview);
  const sceneTheme = mergePreviewTheme(preview.ir.theme, options.theme);

  return {
    code: buildPlotCode(spec, datasets, layout),
    svg: renderPlot(spec, datasets, {
      layout,
      themeDefinitions: mergeCoreThemeDefinitions(preview.compile?.themeDefinitions),
      definitions: { plotThemeDefinitions: PreviewThemeDefinitionBundle.plot },
      ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    }),
  };
};

const findTableDatasets = (preview: PreviewIR, spec: IRTable): Datasets | null => {
  if (spec.data === undefined) return {};
  return findProviderDataset(preview, 'table', spec.data.reference, 'Table');
};

type DatasetImportCode = {
  imports: string;
  expression: string;
};

const identifierPattern = /^[A-Za-z_$][\w$]*$/;

const buildDatasetImportCode = (datasets: Datasets, options: BuildVanillaPreviewOptions): DatasetImportCode | null => {
  const references = Object.keys(datasets);
  if (references.length === 0) return { imports: '', expression: '{}' };

  const bindings = references.map(reference => options.datasetImports?.[reference]);
  if (bindings.some(binding => binding === undefined)) return null;

  const importsBySource = new Map<string, Array<string>>();
  bindings.forEach(binding => {
    if (binding === undefined) return;
    if (!identifierPattern.test(binding.name)) {
      throw new Error(`Dataset import name "${binding.name}" is not a supported identifier.`);
    }

    const names = importsBySource.get(binding.from) ?? [];
    if (!names.includes(binding.name)) names.push(binding.name);
    importsBySource.set(binding.from, names);
  });
  const imports = Array.from(
    importsBySource,
    ([from, names]) => `import { ${names.join(', ')} } from ${formatVanillaValue(from)};`,
  ).join('\n');
  const expression = `{ ${references
    .map((reference, index) => {
      const key = identifierPattern.test(reference) ? reference : formatVanillaValue(reference);
      return `${key}: ${bindings[index]?.name ?? 'undefined'}`;
    })
    .join(', ')} }`;

  return { imports, expression };
};

type TypedChartSource =
  | IRSlopeChart
  | IRLineChart
  | IRScatterChart
  | IRBubbleChart
  | IRConnectedScatterChart
  | IRRangedDotChart
  | IRRegressionChart
  | IRStripChart;

/** 从 Source IR 识别确定形态的 Chart */
const typedChartSourceOf = (source: CompositeChild): TypedChartSource | undefined => {
  if (source.namespace !== 'chart' || (source.type !== 'point' && source.type !== 'line') || !('recipe' in source))
    return undefined;

  const chartType = (source as IRChartSource).recipe.chartType;

  switch (chartType) {
    case 'slope':
      return SlopeChartSchema.parse(source);
    case 'line':
      return LineChartSchema.parse(source);
    case 'scatter':
      return ScatterChartSchema.parse(source);
    case 'bubble':
      return BubbleChartSchema.parse(source);
    case 'connected-scatter':
      return ConnectedScatterChartSchema.parse(source);
    case 'ranged-dot':
      return RangedDotChartSchema.parse(source);
    case 'regression':
      return RegressionChartSchema.parse(source);
    case 'strip':
      return StripChartSchema.parse(source);
    default:
      return undefined;
  }
};

/** 将 typed Chart Source IR 还原为公开的精确 Vanilla 输入 */
const typedChartAuthoringInput = (chart: TypedChartSource, datasets: Datasets): Record<string, unknown> => {
  const { data, recipe, presentation, ...root } = chart;
  const rows = datasets[data.reference];
  const shared = {
    ...root,
    rows,
    dataReference: data.reference,
    ...(data.model === undefined ? {} : { dataModel: data.model }),
    ...(presentation?.title === undefined ? {} : { title: presentation.title }),
    ...(presentation?.subtitle === undefined ? {} : { subtitle: presentation.subtitle }),
    ...(presentation?.note === undefined ? {} : { note: presentation.note }),
    ...(presentation?.source === undefined ? {} : { source: presentation.source }),
    encodings: recipe.encodings,
    ...(recipe.properties === undefined ? {} : { properties: recipe.properties }),
    ...(recipe.marks === undefined ? {} : { marks: recipe.marks }),
  };

  return shared;
};

const buildChartCode = (
  chart: IRChartSource,
  datasets: Datasets,
  preview: PreviewIR,
  options: BuildVanillaPreviewOptions,
): string => {
  const typedSource = typedChartSourceOf(chart);
  if (typedSource !== undefined) {
    const factoryByChartType = {
      slope: 'slopeChart',
      line: 'lineChart',
      bubble: 'bubbleChart',
      'connected-scatter': 'connectedScatterChart',
      'ranged-dot': 'rangedDotChart',
      regression: 'regressionChart',
      scatter: 'scatterChart',
      strip: 'stripChart',
    } as const;
    const factory = factoryByChartType[typedSource.recipe.chartType];

    const datasetImport = buildDatasetImportCode(datasets, options);
    const importCode = datasetImport === null || datasetImport.imports.length === 0 ? '' : `${datasetImport.imports}\n`;
    const dataCode = datasetImport === null ? `const datasets = ${formatVanillaValue(datasets)};\n\n` : '';
    const dataReference = typedSource.data.reference;
    const datasetImportBinding = options.datasetImports?.[dataReference];
    const importedDataset = datasetImportBinding === undefined ? undefined : datasetImportBinding.name;
    const dataExpression =
      importedDataset ?? `${datasetImport?.expression ?? 'datasets'}[${formatVanillaValue(dataReference)}]`;

    const sceneTheme = mergePreviewTheme(preview.ir.theme, options.theme);
    const inputCode = formatVanillaValue({
      ...typedChartAuthoringInput(typedSource, datasets),
      rows: '__DATASET__',
      ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
      themeDefinitions: '__CORE_THEME_STYLES__',
      chartThemeDefinitions: '__CHART_THEME_STYLES__',
      lowerOptions: { definitions: { plotThemeDefinitions: '__PLOT_THEME_STYLES__' } },
    })
      .replace("'__DATASET__'", dataExpression)
      .replace("'__CORE_THEME_STYLES__'", 'PreviewThemeDefinitionBundle.core')
      .replace("'__CHART_THEME_STYLES__'", 'PreviewThemeDefinitionBundle.chart')
      .replace("'__PLOT_THEME_STYLES__'", 'PreviewThemeDefinitionBundle.plot');

    const size = outputSize(preview);
    const renderOptionsCode = Object.keys(size).length === 0 ? '' : `, { output: ${formatVanillaValue(size)} }`;

    return `import { renderChart } from '@retikz/chart-vanilla';\nimport { ${factory} } from '@retikz/chart-vanilla/${typedSource.type}';\nimport { PreviewThemeDefinitionBundle } from '@/modules/docs/components/component-preview/theme';\n${importCode}\n${dataCode}const chart = ${factory}(${inputCode});\n\nexport const svg = renderChart(chart${renderOptionsCode}).svg;\n`;
  }

  return diagnostic(`Cannot generate Vanilla preview for unknown Chart Source type "${chart.type}".`).code;
};

const buildChartPreview = (
  preview: PreviewIR,
  source: CompositeChild,
  options: BuildVanillaPreviewOptions,
): VanillaPreviewArtifact => {
  const chart = typedChartSourceOf(source);
  if (chart === undefined) return diagnostic(`Cannot generate Vanilla preview for Chart Source "${source.type}".`);

  const datasets = findProviderDataset(preview, 'plot', chart.data.reference, 'Chart');
  if (datasets === null) {
    return diagnostic(`Cannot generate Vanilla preview: Chart dataset "${chart.data.reference}" was not captured.`);
  }

  const size = outputSize(preview);
  const sceneTheme = mergePreviewTheme(preview.ir.theme, options.theme);
  const input = {
    ...typedChartAuthoringInput(chart, datasets),
    ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    themeDefinitions: mergeCoreThemeDefinitions(preview.compile?.themeDefinitions),
    chartThemeDefinitions: PreviewThemeDefinitionBundle.chart,
    lowerOptions: { definitions: { plotThemeDefinitions: PreviewThemeDefinitionBundle.plot } },
  };

  const runtime = (() => {
    switch (chart.recipe.chartType) {
      case 'slope':
        return slopeChart(input as SlopeChartOptions);
      case 'line':
        return lineChart(input as LineChartOptions);
      case 'bubble':
        return bubbleChart(input as BubbleChartOptions);
      case 'connected-scatter':
        return connectedScatterChart(input as ConnectedScatterChartOptions);
      case 'ranged-dot':
        return rangedDotChart(input as RangedDotChartOptions);
      case 'regression':
        return regressionChart(input as RegressionChartOptions);
      case 'scatter':
        return scatterChart(input as ScatterChartOptions);
      case 'strip':
        return stripChart(input as StripChartOptions);
    }
  })();

  const rendered = renderChart(runtime, {
    ...(options.measureText === undefined ? {} : { compile: { measureText: options.measureText } }),
    ...(Object.keys(size).length === 0 ? {} : { output: size }),
  });

  return {
    code: buildChartCode(chart, datasets, preview, options),
    svg: rendered.svg,
  };
};

const buildTableCode = (
  spec: IRTable,
  datasets: Datasets,
  preview: PreviewIR,
  options: BuildVanillaPreviewOptions,
): string => {
  const hasDatasets = Object.keys(datasets).length > 0;
  const datasetImport = hasDatasets ? buildDatasetImportCode(datasets, options) : null;
  const importCode = datasetImport === null || datasetImport.imports.length === 0 ? '' : `${datasetImport.imports}\n`;
  const dataCode = hasDatasets && datasetImport === null ? `const datasets = ${formatVanillaValue(datasets)};\n\n` : '';
  const dataExpression = datasetImport?.expression ?? 'datasets';
  const embedOptions = hasDatasets ? `, { data: ${dataExpression} }` : '';
  const childrenCode = `[embedTable(spec${embedOptions})]`;
  const figureCode = formatVanillaValue({
    ...(preview.ir.viewBox !== undefined ? { viewBox: preview.ir.viewBox } : {}),
    ...(preview.ir.animations !== undefined ? { animations: preview.ir.animations } : {}),
    children: '__CHILDREN__',
  }).replace("'__CHILDREN__'", childrenCode);
  const size = outputSize(preview);
  const renderOptions = {
    ...(Object.keys(size).length > 0 ? { output: size } : {}),
  };
  const optionsCode = formatVanillaValue(renderOptions);

  return `import { embedTable } from '@retikz/table-vanilla';\nimport { compileToScene, renderToSvg, scene } from '@retikz/vanilla';\n${importCode}\nconst spec = ${formatVanillaValue(spec)};\n${dataCode}const input = scene(${figureCode});\n\nconst compileResult = compileToScene(input);\nexport const svg = renderToSvg(compileResult.scene, ${optionsCode});\n`;
};

const buildTablePreview = (
  preview: PreviewIR,
  composite: CompositeChild,
  options: BuildVanillaPreviewOptions,
): VanillaPreviewArtifact => {
  const spec = TableSchema.parse(composite);
  if (spec.structure.kind !== TableStructureKind.Detail && spec.structure.kind !== TableStructureKind.Manual) {
    return diagnostic(
      `Cannot generate Vanilla preview: Table structure "${spec.structure.kind}" requires runtime definitions that cannot be serialized.`,
    );
  }

  const datasets = findTableDatasets(preview, spec);
  if (datasets === null && spec.data !== undefined) {
    return diagnostic(`Cannot generate Vanilla preview: Table dataset "${spec.data.reference}" was not captured.`);
  }

  const resolvedDatasets = datasets ?? {};
  const sceneTheme = mergePreviewTheme(preview.ir.theme, options.theme);
  const input = scene({
    ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    ...(preview.ir.viewBox !== undefined ? { viewBox: preview.ir.viewBox } : {}),
    ...(preview.ir.animations !== undefined ? { animations: preview.ir.animations } : {}),
    children: [
      embedTable(spec, {
        ...(Object.keys(resolvedDatasets).length > 0 ? { datasets: resolvedDatasets } : {}),
        lowerOptions: { tableThemeDefinitions: PreviewThemeDefinitionBundle.table },
      }),
    ],
  });

  const compileResult = compileToScene(input, {
    compile: {
      measureText: options.measureText,
      themeDefinitions: mergeCoreThemeDefinitions(preview.compile?.themeDefinitions),
    },
  });
  return {
    code: buildTableCode(spec, resolvedDatasets, preview, options),
    svg: renderToSvg(compileResult.scene, { output: outputSize(preview) }),
    replacePreviewRender: false,
  };
};

const dedupeByReference = <T>(items: ReadonlyArray<T>): Array<T> => {
  const seen = new Set<T>();
  const result: Array<T> = [];
  for (const item of items) {
    if (seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
};

const mergeDefinitionsByName = <T extends Readonly<{ name: string }>>(
  preferred: ReadonlyArray<T>,
  fallback: ReadonlyArray<T>,
): Array<T> => {
  const uniquePreferred = dedupeByReference(preferred);
  const existingNames = new Set(uniquePreferred.map(item => item.name));
  return [...uniquePreferred, ...fallback.filter(item => !existingNames.has(item.name))];
};

const mergeCoreThemeDefinitions = (extra: ReadonlyArray<ThemeDefinition> | undefined): ReadonlyArray<ThemeDefinition> =>
  extra === undefined || extra.length === 0
    ? PreviewThemeDefinitionBundle.core
    : mergeDefinitionsByName(extra, PreviewThemeDefinitionBundle.core);

const extractFlowProviderOptions = (
  preview: PreviewIR,
): Readonly<{ runtime: FlowDiagramDefinitionOptions; contributed: FlowDiagramDefinitionOptions }> => {
  const flowLayouts: Array<NonNullable<FlowDiagramDefinitionOptions['flowLayouts']>[number]> = [];
  const linkThemeDefinitions: Array<NonNullable<FlowDiagramDefinitionOptions['linkThemeDefinitions']>[number]> = [];
  const flowThemeDefinitions: Array<NonNullable<FlowDiagramDefinitionOptions['flowThemeDefinitions']>[number]> = [];
  let defaultFlowLayout: string | undefined;

  for (const contribution of preview.contributions) {
    for (const provider of contribution.providers) {
      if (
        provider.key.capability !== 'composite' ||
        provider.key.namespace !== 'link' ||
        provider.key.type !== 'flow' ||
        provider.params === undefined
      )
        continue;

      const params = provider.params as FlowDiagramDefinitionOptions;
      if (params.flowLayouts !== undefined) flowLayouts.push(...params.flowLayouts);
      if (params.defaultFlowLayout !== undefined) defaultFlowLayout = params.defaultFlowLayout;
      if (params.linkThemeDefinitions !== undefined) linkThemeDefinitions.push(...params.linkThemeDefinitions);
      if (params.flowThemeDefinitions !== undefined) flowThemeDefinitions.push(...params.flowThemeDefinitions);
    }
  }

  const dedupedLayouts = dedupeByReference(flowLayouts);
  const dedupedLinkThemes = dedupeByReference(linkThemeDefinitions);
  const dedupedFlowThemes = dedupeByReference(flowThemeDefinitions);

  const contributed: FlowDiagramDefinitionOptions = {
    ...(dedupedLayouts.length === 0 ? {} : { flowLayouts: dedupedLayouts }),
    ...(defaultFlowLayout === undefined ? {} : { defaultFlowLayout }),
    ...(dedupedLinkThemes.length === 0 ? {} : { linkThemeDefinitions: dedupedLinkThemes }),
    ...(dedupedFlowThemes.length === 0 ? {} : { flowThemeDefinitions: dedupedFlowThemes }),
  };

  const runtime: FlowDiagramDefinitionOptions = {
    ...(dedupedLayouts.length === 0 ? {} : { flowLayouts: dedupedLayouts }),
    ...(defaultFlowLayout === undefined ? {} : { defaultFlowLayout }),
    linkThemeDefinitions: mergeDefinitionsByName(dedupedLinkThemes, PreviewThemeDefinitionBundle.link),
    flowThemeDefinitions: mergeDefinitionsByName(dedupedFlowThemes, PreviewThemeDefinitionBundle.flow),
  };

  return { runtime, contributed };
};

const extractBranchProviderOptions = (
  preview: PreviewIR,
): Readonly<{ runtime: BranchDiagramDefinitionOptions; contributed: BranchDiagramDefinitionOptions }> => {
  const branchLayouts: Array<NonNullable<BranchDiagramDefinitionOptions['branchLayouts']>[number]> = [];
  const laneThemeDefinitions: Array<NonNullable<BranchDiagramDefinitionOptions['laneThemeDefinitions']>[number]> = [];
  let defaultBranchLayout: string | undefined;

  for (const contribution of preview.contributions) {
    for (const provider of contribution.providers) {
      if (
        provider.key.capability !== 'composite' ||
        provider.key.namespace !== 'lane' ||
        provider.key.type !== 'branch' ||
        provider.params === undefined
      )
        continue;

      const params = provider.params as BranchDiagramDefinitionOptions;
      if (params.branchLayouts !== undefined) branchLayouts.push(...params.branchLayouts);
      if (params.defaultBranchLayout !== undefined) defaultBranchLayout = params.defaultBranchLayout;
      if (params.laneThemeDefinitions !== undefined) laneThemeDefinitions.push(...params.laneThemeDefinitions);
    }
  }

  const dedupedLayouts = dedupeByReference(branchLayouts);
  const dedupedLaneThemes = dedupeByReference(laneThemeDefinitions);

  const contributed: BranchDiagramDefinitionOptions = {
    ...(dedupedLayouts.length === 0 ? {} : { branchLayouts: dedupedLayouts }),
    ...(defaultBranchLayout === undefined ? {} : { defaultBranchLayout }),
    ...(dedupedLaneThemes.length === 0 ? {} : { laneThemeDefinitions: dedupedLaneThemes }),
  };

  const runtime: BranchDiagramDefinitionOptions = {
    ...(dedupedLayouts.length === 0 ? {} : { branchLayouts: dedupedLayouts }),
    ...(defaultBranchLayout === undefined ? {} : { defaultBranchLayout }),
    laneThemeDefinitions: mergeDefinitionsByName(dedupedLaneThemes, PreviewThemeDefinitionBundle.lane),
  };

  return { runtime, contributed };
};

const assertRepresentableFlowOptions = (
  contributed: FlowDiagramDefinitionOptions,
): Readonly<{ defaultFlowLayout?: string }> => {
  const customLayout = contributed.flowLayouts?.find(definition => definition !== layeredFlowLayoutDefinition);
  if (customLayout !== undefined) {
    throw new Error(
      `Cannot generate standalone Vanilla source for custom Flow layout "${customLayout.name}" without its Definition source.`,
    );
  }
  if (
    contributed.defaultFlowLayout !== undefined &&
    contributed.defaultFlowLayout !== layeredFlowLayoutDefinition.name
  ) {
    throw new Error(
      `Cannot generate standalone Vanilla source for custom Flow layout "${contributed.defaultFlowLayout}" without its Definition source.`,
    );
  }
  const customLinkTheme = contributed.linkThemeDefinitions?.find(
    definition => !PreviewThemeDefinitionBundle.link.includes(definition),
  );
  if (customLinkTheme !== undefined) {
    throw new Error(
      `Cannot generate standalone Vanilla source for custom Link theme "${customLinkTheme.name}" without its Definition source.`,
    );
  }
  const customFlowTheme = contributed.flowThemeDefinitions?.find(
    definition => !PreviewThemeDefinitionBundle.flow.includes(definition),
  );
  if (customFlowTheme !== undefined) {
    throw new Error(
      `Cannot generate standalone Vanilla source for custom Flow theme "${customFlowTheme.name}" without its Definition source.`,
    );
  }
  return contributed.defaultFlowLayout === undefined ? {} : { defaultFlowLayout: contributed.defaultFlowLayout };
};

const assertRepresentableBranchOptions = (
  contributed: BranchDiagramDefinitionOptions,
): Readonly<{ defaultBranchLayout?: string }> => {
  const customLayout = contributed.branchLayouts?.find(definition => definition !== lanesBranchLayoutDefinition);
  if (customLayout !== undefined) {
    throw new Error(
      `Cannot generate standalone Vanilla source for custom Branch layout "${customLayout.name}" without its Definition source.`,
    );
  }
  if (
    contributed.defaultBranchLayout !== undefined &&
    contributed.defaultBranchLayout !== lanesBranchLayoutDefinition.name
  ) {
    throw new Error(
      `Cannot generate standalone Vanilla source for custom Branch layout "${contributed.defaultBranchLayout}" without its Definition source.`,
    );
  }
  const customLaneTheme = contributed.laneThemeDefinitions?.find(
    definition => !PreviewThemeDefinitionBundle.lane.includes(definition),
  );
  if (customLaneTheme !== undefined) {
    throw new Error(
      `Cannot generate standalone Vanilla source for custom Lane theme "${customLaneTheme.name}" without its Definition source.`,
    );
  }
  return contributed.defaultBranchLayout === undefined ? {} : { defaultBranchLayout: contributed.defaultBranchLayout };
};

const flowAuthoringInput = (source: IRFlowDiagram): InputFlowDiagram => {
  const { namespace: _namespace, type: _type, ...input } = source;
  void _namespace;
  void _type;

  return input;
};

const buildFlowCode = (
  source: IRFlowDiagram,
  preview: PreviewIR,
  sceneTheme: BuildVanillaPreviewOptions['theme'],
  representable: Readonly<{ defaultFlowLayout?: string }>,
): string => {
  const authoring = {
    ...flowAuthoringInput(source),
    ...(representable.defaultFlowLayout === undefined ? {} : { defaultFlowLayout: representable.defaultFlowLayout }),
    linkThemeDefinitions: '__LINK_THEME_STYLES__',
    flowThemeDefinitions: '__FLOW_THEME_STYLES__',
  };
  const authoringCode = formatVanillaValue(authoring)
    .replace("'__LINK_THEME_STYLES__'", 'PreviewThemeDefinitionBundle.link')
    .replace("'__FLOW_THEME_STYLES__'", 'PreviewThemeDefinitionBundle.flow');
  const figureCode = formatVanillaValue({
    ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    ...(preview.ir.viewBox === undefined ? {} : { viewBox: preview.ir.viewBox }),
    children: '__FLOW_CHILDREN__',
  }).replace("'__FLOW_CHILDREN__'", `[flowDiagram(${authoringCode})]`);

  return `import { flowDiagram } from '@retikz/link-vanilla/flow';\nimport { compileToScene, renderToSvg, scene } from '@retikz/vanilla';\nimport { PreviewThemeDefinitionBundle } from '@/modules/docs/components/component-preview/theme';\n\nconst input = scene(${figureCode});\n\nconst compileResult = compileToScene(input, { compile: { themeDefinitions: PreviewThemeDefinitionBundle.core } });\nexport const svg = renderToSvg(compileResult.scene, { output: ${formatVanillaValue(outputSize(preview))} });\n`;
};

const buildFlowPreview = (
  preview: PreviewIR,
  composite: CompositeChild,
  options: BuildVanillaPreviewOptions,
): VanillaPreviewArtifact => {
  const source = FlowDiagramSchema.parse(composite);
  const flowOptions = extractFlowProviderOptions(preview);
  const sceneTheme = mergePreviewTheme(preview.ir.theme, options.theme);
  const input = scene({
    ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    ...(preview.ir.viewBox === undefined ? {} : { viewBox: preview.ir.viewBox }),
    children: [
      flowDiagram({
        ...flowAuthoringInput(source),
        ...flowOptions.runtime,
      }),
    ],
  });

  const compileResult = compileToScene(input, {
    compile: {
      ...preview.compile,
      themeDefinitions: mergeCoreThemeDefinitions(preview.compile?.themeDefinitions),
      measureText: options.measureText ?? preview.compile?.measureText ?? browserPreviewMeasurer,
    },
  });
  const svg = renderToSvg(compileResult.scene, { output: outputSize(preview) });

  try {
    const representable = assertRepresentableFlowOptions(flowOptions.contributed);
    return {
      code: buildFlowCode(source, preview, sceneTheme, representable),
      svg,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...diagnostic(message), svg };
  }
};

const branchAuthoringInput = (source: IRBranchDiagram): InputBranchDiagram => {
  const { namespace: _namespace, type: _type, ...input } = source;
  void _namespace;
  void _type;

  return input;
};

const buildBranchCode = (
  source: IRBranchDiagram,
  preview: PreviewIR,
  sceneTheme: BuildVanillaPreviewOptions['theme'],
  representable: Readonly<{ defaultBranchLayout?: string }>,
): string => {
  const authoring = {
    ...branchAuthoringInput(source),
    ...(representable.defaultBranchLayout === undefined
      ? {}
      : { defaultBranchLayout: representable.defaultBranchLayout }),
    laneThemeDefinitions: '__LANE_THEME_STYLES__',
  };
  const authoringCode = formatVanillaValue(authoring).replace(
    "'__LANE_THEME_STYLES__'",
    'PreviewThemeDefinitionBundle.lane',
  );
  const figureCode = formatVanillaValue({
    ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    ...(preview.ir.viewBox === undefined ? {} : { viewBox: preview.ir.viewBox }),
    children: '__BRANCH_CHILDREN__',
  }).replace("'__BRANCH_CHILDREN__'", `[branchDiagram(${authoringCode})]`);

  return `import { branchDiagram } from '@retikz/lane-vanilla/branch';\nimport { compileToScene, renderToSvg, scene } from '@retikz/vanilla';\nimport { PreviewThemeDefinitionBundle } from '@/modules/docs/components/component-preview/theme';\n\nconst input = scene(${figureCode});\n\nconst compileResult = compileToScene(input, { compile: { themeDefinitions: PreviewThemeDefinitionBundle.core } });\nexport const svg = renderToSvg(compileResult.scene, { output: ${formatVanillaValue(outputSize(preview))} });\n`;
};

const buildBranchPreview = (
  preview: PreviewIR,
  composite: CompositeChild,
  options: BuildVanillaPreviewOptions,
): VanillaPreviewArtifact => {
  const source = BranchDiagramSchema.parse(composite);
  const branchOptions = extractBranchProviderOptions(preview);
  const sceneTheme = mergePreviewTheme(preview.ir.theme, options.theme);
  const input = scene({
    ...(sceneTheme === undefined ? {} : { theme: sceneTheme }),
    ...(preview.ir.viewBox === undefined ? {} : { viewBox: preview.ir.viewBox }),
    children: [
      branchDiagram({
        ...branchAuthoringInput(source),
        ...branchOptions.runtime,
      }),
    ],
  });

  const compileResult = compileToScene(input, {
    compile: {
      ...preview.compile,
      themeDefinitions: mergeCoreThemeDefinitions(preview.compile?.themeDefinitions),
      measureText: options.measureText ?? preview.compile?.measureText ?? browserPreviewMeasurer,
    },
  });
  const svg = renderToSvg(compileResult.scene, { output: outputSize(preview) });

  try {
    const representable = assertRepresentableBranchOptions(branchOptions.contributed);
    return {
      code: buildBranchCode(source, preview, sceneTheme, representable),
      svg,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...diagnostic(message), svg };
  }
};

const isSingleTopLevelComposite = (children: ReadonlyArray<IRChild>, namespace: string, type: string): boolean => {
  if (children.length !== 1) return false;
  const only = children[0];
  return isComposite(only) && only.namespace === namespace && only.type === type;
};

/** 从统一的预览 IR 上下文生成 Core、Library、Link、Lane、Plot、Chart 或 Table 的 Vanilla 源码与真实 SVG */
export const buildVanillaPreview = (
  preview: PreviewIR,
  options: BuildVanillaPreviewOptions = {},
): VanillaPreviewArtifact => {
  const runtimeComposites = collectComposites(preview.ir.children);
  const composites = collectComposites(preview.sourceIr.children);
  const effectiveComposites = composites.length === 0 ? runtimeComposites : composites;

  try {
    if (effectiveComposites.length === 0) return buildCorePreview(preview, options);

    const firstComposite = effectiveComposites[0];
    if (
      effectiveComposites.length === 1 &&
      preview.ir.animations === undefined &&
      isSingleTopLevelComposite(preview.ir.children, 'lane', 'branch') &&
      isSingleTopLevelComposite(preview.sourceIr.children, 'lane', 'branch')
    ) {
      return buildBranchPreview(preview, firstComposite, options);
    }

    if (
      effectiveComposites.length === 1 &&
      preview.ir.animations === undefined &&
      isSingleTopLevelComposite(preview.ir.children, 'link', 'flow') &&
      isSingleTopLevelComposite(preview.sourceIr.children, 'link', 'flow')
    ) {
      return buildFlowPreview(preview, firstComposite, options);
    }

    if (
      effectiveComposites.every(
        child =>
          child.namespace === 'standard' ||
          child.namespace === 'layout' ||
          (child.namespace === 'link' && child.type === 'flow') ||
          (child.namespace === 'lane' && child.type === 'branch'),
      )
    ) {
      return buildLibraryPreview(preview, options);
    }

    if (effectiveComposites.length === 1 && firstComposite.namespace === 'plot' && firstComposite.type === 'plot') {
      return buildPlotPreview(preview, firstComposite, options);
    }

    if (
      effectiveComposites.length === 1 &&
      firstComposite.namespace === 'chart' &&
      typedChartSourceOf(firstComposite) !== undefined
    ) {
      return buildChartPreview(preview, firstComposite, options);
    }

    if (effectiveComposites.length === 1 && firstComposite.namespace === 'table' && firstComposite.type === 'table') {
      return buildTablePreview(preview, firstComposite, options);
    }

    const unsupported = effectiveComposites.find(
      child =>
        child.namespace !== 'standard' &&
        child.namespace !== 'layout' &&
        !(child.namespace === 'plot' && child.type === 'plot') &&
        !(child.namespace === 'chart' && typedChartSourceOf(child) !== undefined) &&
        !(child.namespace === 'table' && child.type === 'table') &&
        !(child.namespace === 'lane' && child.type === 'branch') &&
        !(child.namespace === 'link' && child.type === 'flow'),
    );
    const child = unsupported ?? firstComposite;

    return diagnostic(`Cannot generate Vanilla preview for Tier 2 composite "${child.namespace}.${child.type}".`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return diagnostic(`Failed to generate Vanilla preview: ${message}`);
  }
};
