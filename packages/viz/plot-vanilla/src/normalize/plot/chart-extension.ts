import type { PropertyPath } from '@retikz/foundation';
import type { IRPlotCoordinateOperation, IRPlotScaleOperation } from '@retikz/plot';
import { PlotGuide } from '@retikz/plot';

import { RetikzPlotVanillaError, RetikzPlotVanillaErrorCode } from '../../error';
import { normalizePlotBindings } from './bindings';
import type {
  InputPlotCoordinate,
  PlotDeclarationNormalizationState,
  PlotAuthoringContext,
  PlotAuthoringDeclaration,
  PlotDeclarationCollection,
  PlotDeclarationKind,
  PlotDeclarationSource,
  PlotMemberFragment,
} from './contracts';
import type { InputPlotGuide } from './input';
import type { InputPlotScale } from './input-scales';
import {
  AUTO_X,
  AUTO_Y,
  bindCustomCoordinateScales,
  buildPositionScale,
  collectExplicitScales,
  coordinateTypeOf,
} from './scale-coordinate';
import { assembledTransformsOf } from './topology';

const GUIDE_DECLARATION_KINDS: ReadonlySet<PlotDeclarationKind> = new Set(['axis', 'legend']);
const VIEW_DECLARATION_KINDS: ReadonlySet<PlotDeclarationKind> = new Set(['facet', 'scaffold']);
const MARK_DECLARATION_KINDS: ReadonlySet<PlotDeclarationKind> = new Set([
  'path-mark',
  'link-mark',
  'point-mark',
  'interval-mark',
]);

/** 创建携带稳定来源路径的 Plot declaration 错误 */
const plotDeclarationError = (
  code:
    | typeof RetikzPlotVanillaErrorCode.NormalizeExtensionNonSerializable
    | typeof RetikzPlotVanillaErrorCode.NormalizeChartChildUnsupported
    | typeof RetikzPlotVanillaErrorCode.NormalizeDeclarationSourceDuplicate,
  path: PropertyPath,
  conflictingPath?: PropertyPath,
): RetikzPlotVanillaError =>
  new RetikzPlotVanillaError({
    code,
    message: `Plot declaration ${code} at ${JSON.stringify(path)}`,
    details: {
      path,
      ...(conflictingPath === undefined ? {} : { conflictingPath }),
    },
  });

const firstDeclarationOf = (
  collection: PlotDeclarationCollection,
  kinds: ReadonlySet<PlotDeclarationKind>,
): PlotAuthoringDeclaration | undefined => collection.declarations.find(declaration => kinds.has(declaration.kind));

/** 查找第一个会提供显式位置比例尺的声明 */
const firstScaleDeclarationOf = (collection: PlotDeclarationCollection): PlotAuthoringDeclaration | undefined =>
  collection.declarations.find(
    declaration =>
      declaration.kind === 'scale' ||
      (declaration.kind === 'axis' && Object.prototype.hasOwnProperty.call(declaration.props, 'scale')),
  );

const throwDuplicateDeclarationSource = (
  declaration: PlotAuthoringDeclaration,
  conflictingPath: PropertyPath,
): never => {
  throw plotDeclarationError(
    RetikzPlotVanillaErrorCode.NormalizeDeclarationSourceDuplicate,
    declaration.path,
    conflictingPath,
  );
};

/** 校验 Chart extension 只能包含可序列化且来源唯一的显式声明 */
export const assertChartExtensionCollection = (
  collection: PlotDeclarationCollection,
  context: PlotAuthoringContext,
): void => {
  for (const declaration of collection.declarations) {
    if (declaration.kind === 'unsupported') {
      const code =
        declaration.props.valueKind === 'function'
          ? RetikzPlotVanillaErrorCode.NormalizeExtensionNonSerializable
          : RetikzPlotVanillaErrorCode.NormalizeChartChildUnsupported;
      throw plotDeclarationError(code, declaration.path);
    }
  }

  if (context.scales !== undefined) {
    const scaleDeclaration = firstScaleDeclarationOf(collection);
    if (scaleDeclaration !== undefined) throwDuplicateDeclarationSource(scaleDeclaration, context.scales.path);
  }

  if (context.guides !== undefined) {
    const guideDeclaration = firstDeclarationOf(collection, GUIDE_DECLARATION_KINDS);
    if (guideDeclaration !== undefined) throwDuplicateDeclarationSource(guideDeclaration, context.guides.path);
  }

  if (context.view !== undefined || context.coordinate !== undefined) {
    const viewDeclaration = firstDeclarationOf(collection, VIEW_DECLARATION_KINDS);
    if (context.view !== undefined && viewDeclaration !== undefined) {
      throwDuplicateDeclarationSource(viewDeclaration, context.view.path);
    }
    if (context.coordinate !== undefined && viewDeclaration !== undefined) {
      throwDuplicateDeclarationSource(viewDeclaration, context.coordinate.path);
    }
  }

  if (context.marks !== undefined) {
    const markDeclaration = firstDeclarationOf(collection, MARK_DECLARATION_KINDS);
    if (markDeclaration !== undefined) throwDuplicateDeclarationSource(markDeclaration, context.marks.path);
  }

  if (context.coordinate !== undefined && context.view !== undefined) {
    throw plotDeclarationError(
      RetikzPlotVanillaErrorCode.NormalizeDeclarationSourceDuplicate,
      context.view.path,
      context.coordinate.path,
    );
  }
};

const chartExtensionScalesAndCoordinateOf = (
  collected: PlotDeclarationNormalizationState,
  context: PlotAuthoringContext,
): { scales: Array<IRPlotScaleOperation>; coordinate: IRPlotCoordinateOperation | undefined } => {
  const coordinateKind = coordinateTypeOf(context.coordinate?.value);
  if (context.scales !== undefined) {
    return {
      scales: context.scales.value.map(scale => ({ ...scale })),
      coordinate: chartExtensionCoordinateOf(context.coordinate),
    };
  }

  const explicitScales = collectExplicitScales(collected.scales, coordinateKind);
  if (coordinateKind === 'custom' && context.coordinate !== undefined) {
    return bindCustomCoordinateScales(context.coordinate.value, explicitScales);
  }

  const scales: Array<IRPlotScaleOperation> = [];
  const append = (scale: InputPlotScale | undefined, name: string): void => {
    if (scale !== undefined) scales.push(buildPositionScale(name, scale.type, scale));
  };

  append(explicitScales.x, AUTO_X);
  append(explicitScales.y, AUTO_Y);

  return {
    scales,
    coordinate: chartExtensionCoordinateOf(context.coordinate),
  };
};

const chartExtensionCoordinateOf = (
  source: PlotDeclarationSource<InputPlotCoordinate> | undefined,
): IRPlotCoordinateOperation | undefined => {
  if (source === undefined) return undefined;
  const input = source.value;
  return typeof input === 'string' ? { type: input } : { ...input };
};

/** 只把显式 Chart children 归一化为 JSON-safe Plot member fragment */
export const normalizeChartExtension = (
  collection: PlotDeclarationCollection,
  context: PlotAuthoringContext,
  collected: PlotDeclarationNormalizationState,
): PlotMemberFragment => {
  const transforms = assembledTransformsOf(collected, context);
  const { scales, coordinate } = chartExtensionScalesAndCoordinateOf(collected, context);
  const declaredGuides: Array<InputPlotGuide> =
    context.guides === undefined
      ? [
          ...collected.guides.filter(guide => guide.type === PlotGuide.Axis),
          ...collected.guides.filter(guide => guide.type === PlotGuide.Legend),
        ]
      : context.guides.value.map(guide => ({ ...guide }));
  const marks = context.marks?.value ?? collected.marks;

  const normalized = normalizePlotBindings({
    marks,
    guides: declaredGuides,
    scales,
    coordinate,
    view: context.view?.value,
    facets: collected.facets,
    scaffolds: collected.scaffolds,
  });

  const ownsScales = context.scales !== undefined || collected.scales.length > 0 || normalized.scales.length > 0;
  const ownsGuides = context.guides !== undefined || collected.guides.length > 0 || normalized.guides.length > 0;
  return {
    ...(context.dataTransforms !== undefined || transforms.length > 0 ? { transform: transforms } : {}),
    ...(ownsScales ? { scales: normalized.scales } : {}),
    ...(normalized.view !== undefined
      ? { view: normalized.view }
      : normalized.coordinate !== undefined
        ? { coordinate: normalized.coordinate }
        : {}),
    ...(context.marks !== undefined || marks.length > 0 ? { marks: normalized.marks } : {}),
    ...(ownsGuides ? { guides: normalized.guides } : {}),
  };
};
