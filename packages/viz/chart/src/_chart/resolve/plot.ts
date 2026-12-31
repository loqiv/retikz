import { resolveUniqueId } from '@retikz/foundation';
import type {
  AnyCoordinateDefinition,
  IRPlot,
  IRPlotCoordinateOperation,
  IRPlotDefaults,
  IRPlotGuide,
  IRPlotMark,
  IRPlotScaleOperation,
} from '@retikz/plot';
import {
  PlotSchema,
  bindCoordinateScaleNames,
  mergePlotDefaults,
  readCoordinateScaleNames,
  resolvePlotFacetView,
} from '@retikz/plot';
import { ZodError } from 'zod';

import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import type {
  ChartEncodingResolution,
  ChartEncodingRegistries,
  ChartRecipeDefinition,
  ChartRecipeScaffold,
} from '../contract';
import type { IRChartPlotExtension, IRChartSource } from '../schemas';

const invalidPlot = (message: string, path: ReadonlyArray<string | number>, cause?: unknown): RetikzChartError =>
  new RetikzChartError({
    code: RetikzChartErrorCode.ResolvePlotInvalid,
    message,
    details: { path },
    ...(cause === undefined ? {} : { cause }),
  });

const collectUniqueScaleNames = (
  scales: ReadonlyArray<IRPlotScaleOperation>,
  path: ReadonlyArray<string | number>,
): Set<string> => {
  const names = new Set<string>();

  for (const [index, scale] of scales.entries()) {
    if (names.has(scale.name)) throw invalidPlot(`Duplicate Plot scale "${scale.name}"`, [...path, index, 'name']);
    names.add(scale.name);
  }

  return names;
};

/** 按 recipe 的 replaceable 标记组合 Plot scale scaffold 与显式 scales */
const resolveChartPlotScales = (
  scaffoldScales: ChartRecipeScaffold['scales'],
  encodings: ChartEncodingResolution,
  extensionScales: IRChartPlotExtension['scales'],
): ReadonlyArray<IRPlotScaleOperation> => {
  const authored = encodings.extensionScales ?? extensionScales ?? [];
  collectUniqueScaleNames(authored, ['plotExtension', 'scales']);
  const recipeEntries = scaffoldScales.filter(entry => !encodings.removedRecipeScales.has(entry.value.name));
  const recipeScales = recipeEntries.map(({ value }) => value);
  const recipeNames = collectUniqueScaleNames(recipeScales, ['recipe', 'scales']);
  const authoredByName = new Map(authored.map(scale => [scale.name, scale]));

  const scales = recipeEntries.map(entry => {
    const authoredScale = authoredByName.get(entry.value.name);
    if (authoredScale === undefined) return entry.value;
    if (!entry.replaceable) {
      throw invalidPlot(`Plot scale "${entry.value.name}" is not replaceable by Chart Source`, [
        'plotExtension',
        'scales',
        authored.findIndex(scale => scale.name === entry.value.name),
      ]);
    }

    return authoredScale;
  });
  const encodingNames = collectUniqueScaleNames(encodings.scales, ['recipe', 'encodings']);
  const additions = authored.filter(scale => !recipeNames.has(scale.name) && !encodingNames.has(scale.name));

  return [...scales, ...encodings.scales, ...additions];
};

const requireCoordinateDefinition = (
  coordinate: IRPlotCoordinateOperation,
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition>,
  path: ReadonlyArray<string | number>,
): AnyCoordinateDefinition => {
  const definition = coordinates.get(coordinate.type);
  if (definition === undefined) {
    throw invalidPlot(`Plot coordinate type "${coordinate.type}" is not registered`, path);
  }

  return definition;
};

const assertCompatibleCoordinateRoles = (
  recipeRoles: AnyCoordinateDefinition['roles'],
  authoredRoles: AnyCoordinateDefinition['roles'],
): void => {
  if (
    recipeRoles.length !== authoredRoles.length ||
    recipeRoles.some((role, roleIndex) => role !== authoredRoles[roleIndex])
  ) {
    throw invalidPlot(
      `Plot coordinate replacement roles [${authoredRoles.join(', ')}] must match recipe roles [${recipeRoles.join(', ')}]`,
      ['coordinate'],
    );
  }
};

const resolveChartCoordinate = (
  recipeCoordinate: IRPlotCoordinateOperation | undefined,
  authoredCoordinate: IRPlotCoordinateOperation | undefined,
  positionScales: ChartEncodingResolution['positionScales'],
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition>,
): IRPlotCoordinateOperation => {
  const recipeDefinition =
    recipeCoordinate === undefined
      ? undefined
      : requireCoordinateDefinition(recipeCoordinate, coordinates, ['recipe', 'spatial', 'coordinate']);
  const authoredDefinition =
    authoredCoordinate === undefined
      ? undefined
      : requireCoordinateDefinition(authoredCoordinate, coordinates, ['coordinate']);
  if (recipeDefinition !== undefined && authoredDefinition !== undefined) {
    assertCompatibleCoordinateRoles(recipeDefinition.roles, authoredDefinition.roles);
  }

  const selectedCoordinate = authoredCoordinate ?? recipeCoordinate;
  const selectedDefinition = authoredDefinition ?? recipeDefinition;
  if (selectedCoordinate === undefined || selectedDefinition === undefined) {
    throw invalidPlot('Chart coordinate scale binding requires a coordinate spatial source', ['recipe', 'spatial']);
  }

  try {
    const parsedRecipe =
      recipeCoordinate === undefined || recipeDefinition === undefined
        ? undefined
        : (recipeDefinition.schema.parse(recipeCoordinate) as IRPlotCoordinateOperation);
    const parsedAuthored =
      authoredCoordinate === undefined || authoredDefinition === undefined
        ? undefined
        : (authoredDefinition.schema.parse(authoredCoordinate) as IRPlotCoordinateOperation);
    const scaleNames = {
      ...(parsedRecipe === undefined || recipeDefinition === undefined
        ? {}
        : readCoordinateScaleNames(recipeDefinition, parsedRecipe)),
      ...(parsedAuthored === undefined || authoredDefinition === undefined
        ? {}
        : readCoordinateScaleNames(authoredDefinition, parsedAuthored)),
      ...positionScales,
    };
    return bindCoordinateScaleNames(selectedDefinition, selectedCoordinate, scaleNames);
  } catch (error) {
    if (error instanceof ZodError) {
      const coordinatePath = authoredCoordinate === undefined ? ['recipe', 'spatial', 'coordinate'] : ['coordinate'];
      throw invalidPlot(
        'Resolved Chart coordinate does not match its Plot CoordinateDefinition schema',
        coordinatePath,
        error,
      );
    }

    throw error;
  }
};

/** 按 recipe 的 spatial replaceable 标记组合 coordinate / view */
const resolveChartPlotSpatial = (
  spatial: ChartRecipeScaffold['spatial'],
  encodings: ChartEncodingResolution,
  authoredCoordinate: IRPlotCoordinateOperation | undefined,
  authoredView: IRChartPlotExtension['view'],
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition>,
): Pick<IRPlot, 'coordinate' | 'view'> => {
  if (encodings.spatial !== undefined) {
    if (authoredView !== undefined) {
      throw invalidPlot('Chart view encoding cannot be combined with a Plot view extension', ['plotExtension', 'view']);
    }

    if ('view' in spatial) {
      throw invalidPlot('Chart view encoding requires a single recipe coordinate scaffold', [
        'recipe',
        'encodings',
        encodings.spatial.kind,
      ]);
    }

    if (authoredCoordinate !== undefined && !spatial.replaceable) {
      throw invalidPlot('Recipe spatial scaffold is not replaceable by Chart Source', ['coordinate']);
    }

    const coordinate = resolveChartCoordinate(
      spatial.coordinate,
      authoredCoordinate,
      encodings.positionScales,
      coordinates,
    );

    return {
      view: resolvePlotFacetView(
        {
          id: encodings.spatial.id,
          ...(encodings.spatial.row === undefined ? {} : { row: encodings.spatial.row }),
          ...(encodings.spatial.column === undefined ? {} : { column: encodings.spatial.column }),
          ...encodings.spatial.options,
        },
        { coordinate, view: encodings.spatial.view },
      ),
    };
  }

  if (authoredCoordinate !== undefined || authoredView !== undefined) {
    if (!spatial.replaceable) {
      throw invalidPlot(
        'Recipe spatial scaffold is not replaceable by Chart Source',
        authoredCoordinate === undefined ? ['plotExtension', 'view'] : ['coordinate'],
      );
    }

    if (authoredCoordinate === undefined) {
      if (Object.keys(encodings.positionScales).length > 0) {
        throw invalidPlot('Chart position scale encoding requires a coordinate spatial source', [
          'plotExtension',
          'view',
        ]);
      }

      return { view: authoredView };
    }

    return {
      coordinate: resolveChartCoordinate(
        'coordinate' in spatial ? spatial.coordinate : undefined,
        authoredCoordinate,
        encodings.positionScales,
        coordinates,
      ),
    };
  }

  if ('coordinate' in spatial) {
    return {
      coordinate: resolveChartCoordinate(spatial.coordinate, undefined, encodings.positionScales, coordinates),
    };
  }

  if (Object.keys(encodings.positionScales).length > 0) {
    throw invalidPlot('Chart position scale encoding cannot target a recipe view scaffold', ['recipe', 'encodings']);
  }

  return { view: spatial.view };
};

/** 按 recipe 的 guides replaceable 标记组合 guides */
const resolveChartPlotGuides = (
  scaffold: ChartRecipeScaffold['guides'],
  authored: IRChartPlotExtension['guides'],
): ReadonlyArray<IRPlotGuide> | undefined => {
  if (authored === undefined) return scaffold?.value;
  if (scaffold === undefined) return authored;
  if (!scaffold.replaceable) {
    throw invalidPlot('Recipe guides are not replaceable by Chart Source', ['plotExtension', 'guides']);
  }

  return authored;
};

/** 组合配方公共结构、字段编码结果、语义图元、主题默认与 `plotExtension` 并经 `PlotSchema` 校验生成完整 Plot IR；不可替换项被覆盖、坐标系不兼容或校验失败时抛错 */
export const resolveChartPlot = (
  source: IRChartSource,
  definition: Pick<ChartRecipeDefinition, 'resolveGuideDefaults' | 'resolveScaleDefaults'>,
  scaffold: ChartRecipeScaffold,
  encodings: ChartEncodingResolution,
  chartMarks: ReadonlyArray<IRPlotMark>,
  registries: ChartEncodingRegistries,
  themePlotDefaults: IRPlotDefaults | undefined,
): IRPlot => {
  const extension = source.plotExtension;
  const spatial = resolveChartPlotSpatial(
    scaffold.spatial,
    encodings,
    source.coordinate,
    extension?.view,
    registries.coordinates,
  );
  const mergedGuides = resolveChartPlotGuides(scaffold.guides, extension?.guides);
  const mergedScales = resolveChartPlotScales(scaffold.scales, encodings, extension?.scales);
  const identifiedMarks = new Map<number, IRPlotMark>();
  let occupiedIds: Set<string> | undefined;

  const identifyMark = (index: number): string => {
    const previous = identifiedMarks.get(index);
    if (typeof previous?.id === 'string') return previous.id;

    const mark = chartMarks[index];
    let id = mark.id;
    if (id === undefined) {
      if (occupiedIds === undefined) {
        occupiedIds = new Set<string>();
        for (const item of chartMarks) if (item.id !== undefined) occupiedIds.add(item.id);
        for (const item of extension?.marks ?? []) if (item.id !== undefined) occupiedIds.add(item.id);
      }
      id = resolveUniqueId(`__chart.mark.${index}`, occupiedIds);
      occupiedIds.add(id);
    }

    identifiedMarks.set(index, { ...mark, id });

    return id;
  };

  const scales =
    definition.resolveScaleDefaults?.({
      registries,
      identifyMark,
      source,
      encodings,
      chartMarks,
      scales: mergedScales,
      spatial,
    }) ?? mergedScales;
  const guides =
    definition.resolveGuideDefaults?.({
      source,
      encodings,
      chartMarks,
      scales,
      spatial,
      guides: mergedGuides ?? [],
      registries,
    }) ?? mergedGuides;
  const marks = [...chartMarks.map((mark, index) => identifiedMarks.get(index) ?? mark), ...(extension?.marks ?? [])];
  const transforms = [
    ...(extension?.transform ?? []),
    ...encodings.transform,
    ...(scaffold.transform ?? []).map(operation => ({ operation })),
  ];

  const candidate = {
    namespace: 'plot' as const,
    type: 'plot' as const,
    ...(source.id === undefined ? {} : { id: `${source.id}/plot` }),
    data: source.data,
    ...(source.dataExecution === undefined ? {} : { dataExecution: source.dataExecution }),
    ...(transforms.length === 0 ? {} : { transform: transforms }),
    scales,
    ...(themePlotDefaults === undefined && extension?.defaultPlot === undefined
      ? {}
      : { defaultPlot: mergePlotDefaults(themePlotDefaults, extension?.defaultPlot) }),
    ...(extension?.plotRules === undefined ? {} : { plotRules: extension.plotRules }),
    ...(extension?.padding === undefined ? {} : { padding: extension.padding }),
    ...(extension?.axisGap === undefined ? {} : { axisGap: extension.axisGap }),
    ...spatial,
    marks,
    ...(guides === undefined ? {} : { guides }),
  };

  try {
    return PlotSchema.parse(candidate);
  } catch (error) {
    if (error instanceof ZodError) {
      const paths = error.issues.map(issue => {
        const unknownKey = issue.code === 'unrecognized_keys' ? issue.keys.at(0) : undefined;
        const issuePath = issue.path.map(segment => (typeof segment === 'symbol' ? String(segment) : segment));
        const plotPath =
          unknownKey === undefined
            ? issuePath
            : [...issuePath, typeof unknownKey === 'symbol' ? String(unknownKey) : unknownKey];
        if (plotPath[0] === 'marks' && typeof plotPath[1] === 'number') {
          const extensionIndex = plotPath[1] - chartMarks.length;
          return extensionIndex >= 0 ? ['plotExtension', 'marks', extensionIndex, ...plotPath.slice(2)] : ['recipe'];
        }
        if (encodings.spatial !== undefined && plotPath[0] === 'view')
          return [
            'recipe',
            'encodings',
            encodings.spatial.kind,
            ...(plotPath[1] === 'arrangements' && plotPath[2] === 0 ? plotPath.slice(3) : []),
          ];
        if (source.coordinate !== undefined && plotPath[0] === 'coordinate') return plotPath;
        const [field, index, ...rest] = plotPath;
        if (field === 'scales' && typeof index === 'number') {
          const authoredIndex = extension?.scales?.findIndex(scale => scale.name === scales[index]?.name) ?? -1;
          return authoredIndex < 0 ? ['recipe'] : ['plotExtension', field, authoredIndex, ...rest];
        }
        if (field === 'guides' && typeof index === 'number') {
          const guide = guides?.[index];
          const authoredIndex = guide === undefined ? -1 : (extension?.guides?.indexOf(guide) ?? -1);
          return authoredIndex < 0 ? ['recipe'] : ['plotExtension', field, authoredIndex, ...rest];
        }
        if (field === 'transform' && typeof index === 'number') {
          return index < (extension?.transform?.length ?? 0) ? ['plotExtension', ...plotPath] : ['recipe'];
        }
        if (typeof field === 'string' && extension && Object.hasOwn(extension, field))
          return ['plotExtension', ...plotPath];
        return ['recipe'];
      });
      throw new RetikzChartError({
        code: RetikzChartErrorCode.ResolvePlotInvalid,
        message: 'Resolved Chart Plot does not match PlotSchema',
        details: { path: paths[0] ?? [], paths },
        cause: error,
      });
    }

    throw error;
  }
};
