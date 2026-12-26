import type { IRDataTransformDeclaration } from '@retikz/data';
import { PlotGuide } from '@retikz/plot';

import { RetikzPlotVanillaError } from '../../error';
import type { PlotDeclarationNormalizationState, PlotAuthoringDeclaration, AxisBoundMark } from './contracts';
import type { InputPlotFacet, InputPlotScaffold } from './input';
import type { InputPlotAxis, InputPlotLegend } from './input-guides';
import type { InputPlotIntervalMark, InputPlotLinkMark, InputPlotPathMark, InputPlotPointMark } from './input-marks';
import type { InputPlotScale } from './input-scales';
import { normalizeIntervalDeclaration, recordResolveLabel } from './interval';
import { normalizePlotLinkMark } from './link';

/** 把单个 JSON-safe declaration 写入 normalization 累加器 */
export const applyDeclaration = (
  declaration: PlotAuthoringDeclaration,
  into: PlotDeclarationNormalizationState,
): void => {
  const context = declaration.context ?? {};
  const child: { props: unknown } = { props: declaration.props };
  if (declaration.kind === 'facet') {
    into.facets.push(child.props as InputPlotFacet);
    return;
  }

  if (declaration.kind === 'scaffold') {
    const scaffold = child.props as InputPlotScaffold;
    if (!Array.isArray(declaration.props.tracks) || declaration.props.tracks.length === 0) {
      throw new RetikzPlotVanillaError(`buildPlotIR: <PlotScaffold id="${scaffold.id}"> requires at least one track`);
    }

    into.scaffolds.push(scaffold);
    return;
  }

  if (declaration.kind === 'track') {
    throw new RetikzPlotVanillaError('buildPlotIR: <PlotTrack> must be declared inside <PlotScaffold>');
  }

  if (declaration.kind === 'link-mark') {
    const props = child.props as InputPlotLinkMark;
    const { resolveLabel } = props;
    const source = normalizePlotLinkMark(props);
    const mark = { ...context, ...source, type: 'link' } as AxisBoundMark;
    into.marks.push(mark);
    recordResolveLabel(into, source.id, resolveLabel);
  } else if (declaration.kind === 'path-mark' || declaration.kind === 'point-mark') {
    const props = child.props as InputPlotPathMark | InputPlotPointMark;
    const { resolveLabel, ...source } = props;
    const type = declaration.kind === 'path-mark' ? 'path' : 'point';
    const path = type === 'path' ? (props as InputPlotPathMark) : undefined;
    const series = path?.encodings.series;
    const encodings: typeof source.encodings =
      type === 'path' &&
      series !== undefined &&
      source.encodings.color === undefined &&
      source.properties?.color === undefined
        ? Object.assign({}, source.encodings, { color: series })
        : source.encodings;
    const mark = {
      ...context,
      ...source,
      encodings,
      type,
    } as AxisBoundMark;
    into.marks.push(mark);
    recordResolveLabel(into, source.id, resolveLabel);
    if (
      path?.properties?.closed === true ||
      path?.properties?.closure !== undefined ||
      path?.encodings.closure !== undefined
    ) {
      into.hasClosedLine = true;
    }
  } else if (declaration.kind === 'interval-mark') {
    normalizeIntervalDeclaration(child.props as InputPlotIntervalMark, context, into);
  } else if (declaration.kind === 'axis') {
    const {
      dimension,
      scale,
      line,
      ticks,
      crossing,
      tickLabels,
      grid,
      coordinateView,
      facetId,
      scaffoldId,
      trackId,
      placement,
      title,
      zIndex,
      id,
    } = child.props as InputPlotAxis;
    if (scale !== undefined) {
      if (dimension !== 'x' && dimension !== 'y') {
        throw new RetikzPlotVanillaError(
          `buildPlotIR: <PlotAxis scale> only supports built-in x / y dimensions; bind custom coordinate role "${dimension}" via <PlotScale> or IRPlot.scales and coordinate scale bindings`,
        );
      }

      into.scales.push({ dimension, type: scale });
    }

    const effectiveFacetId = facetId ?? context.facetId;
    const effectiveScaffoldId = scaffoldId ?? context.scaffoldId;
    const effectiveTrackId = trackId ?? context.trackId;
    const scopes = [coordinateView, effectiveFacetId, effectiveScaffoldId, effectiveTrackId];
    if (scopes.filter(scope => scope !== undefined).length > 1)
      throw new RetikzPlotVanillaError('plot authoring: axis scope conflicts with inherited binding');
    const binding =
      coordinateView !== undefined
        ? { coordinateView }
        : effectiveFacetId !== undefined
          ? { facetId: effectiveFacetId }
          : effectiveScaffoldId !== undefined
            ? { scaffoldId: effectiveScaffoldId }
            : effectiveTrackId !== undefined
              ? { trackId: effectiveTrackId }
              : {};
    into.guides.push({
      type: PlotGuide.Axis,
      dimension,
      ...(id !== undefined ? { id } : {}),
      ...binding,
      ...(zIndex !== undefined ? { zIndex } : {}),
      ...(placement !== undefined ? { placement } : {}),
      ...(line !== undefined ? { line } : {}),
      ...(ticks !== undefined ? { ticks } : {}),
      ...(crossing !== undefined ? { crossing } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(tickLabels !== undefined ? { tickLabels } : {}),
      ...(grid !== undefined ? { grid } : {}),
    });
  } else if (declaration.kind === 'legend') {
    const { channel, scale, title, position, direction, ticks, tickLabels, style, zIndex } =
      child.props as InputPlotLegend;
    into.guides.push({
      type: PlotGuide.Legend,
      channel,
      ...(scale !== undefined ? { scale } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(position !== undefined ? { position } : {}),
      ...(direction !== undefined ? { direction } : {}),
      ...(ticks !== undefined ? { ticks } : {}),
      ...(tickLabels !== undefined ? { tickLabels } : {}),
      ...(style !== undefined ? { style } : {}),
      ...(zIndex !== undefined ? { zIndex } : {}),
    });
  } else if (declaration.kind === 'scale') {
    into.scales.push(child.props as InputPlotScale);
  } else if (declaration.kind === 'transform') {
    // 通用数据声明携带独立 operation 和稀疏执行配置
    into.transforms.push(child.props as IRDataTransformDeclaration);
  }
};
