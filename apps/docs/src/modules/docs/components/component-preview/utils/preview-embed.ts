import type { ChartLayoutProps } from '@retikz/chart-react';
import { ChartLayout } from '@retikz/chart-react';
import { LineChart, SlopeChart } from '@retikz/chart-react/line';
import {
  BubbleChart,
  ConnectedScatterChart,
  RangedDotChart,
  RegressionChart,
  ScatterChart,
  StripChart,
} from '@retikz/chart-react/point';
import type { AssertEqual } from '@retikz/foundation';
import { BranchDiagram } from '@retikz/lane-react/branch';
import type { LinkLayoutHostProps } from '@retikz/link-react';
import { FlowDiagram } from '@retikz/link-react/flow';
import type { PlotLineageProps } from '@retikz/plot-react';
import { Plot } from '@retikz/plot-react';
import type { LayoutProps } from '@retikz/react';
import type { CompileOptions } from '@retikz/reconciler';
import type { AnyInputEmbedAdapter } from '@retikz/vanilla';
import type { ReactElement, ReactNode } from 'react';
import { createElement, Fragment, isValidElement } from 'react';

type PlotStandaloneProps = Pick<
  LayoutProps & CompileOptions,
  'className' | 'style' | 'renderer' | 'theme' | 'themeDefinitions'
> &
  PlotLineageProps;

const PLOT_STANDALONE_PROP_KEYS = [
  'className',
  'style',
  'renderer',
  'theme',
  'themeDefinitions',
  'lineage',
  'onLineage',
] as const satisfies ReadonlyArray<keyof PlotStandaloneProps>;

type PlotStandalonePropKeysCheck = AssertEqual<(typeof PLOT_STANDALONE_PROP_KEYS)[number], keyof PlotStandaloneProps>;

const plotStandalonePropKeysCheck: PlotStandalonePropKeysCheck = true;
void plotStandalonePropKeysCheck;

const plotStandalonePropKeys = new Set<string>(PLOT_STANDALONE_PROP_KEYS);

type PreviewHostDimensions = Pick<LayoutProps, 'width' | 'height'>;

const FLOW_HOST_PROP_KEYS = [
  'authoring',
  'handlers',
  'reconciler',
  'onDiagnostic',
  'width',
  'height',
  'viewBox',
  'className',
  'style',
  'renderer',
  'theme',
  'animate',
  'snapshotAt',
  'animationRef',
  'idPrefix',
  'nodeDistance',
  'fontSize',
  'shapes',
  'boundaries',
  'clips',
  'arrows',
  'patterns',
  'paths',
  'composites',
  'themeDefinitions',
  'lowerTex',
  'onArtifacts',
  'onCompileResult',
] as const satisfies ReadonlyArray<keyof LinkLayoutHostProps>;

const flowHostPropKeys = new Set<string>(FLOW_HOST_PROP_KEYS);

type FlowHostPropKeysCheck = AssertEqual<(typeof FLOW_HOST_PROP_KEYS)[number], keyof LinkLayoutHostProps>;

const flowHostPropKeysCheck: FlowHostPropKeysCheck = true;
void flowHostPropKeysCheck;

/** 移除预览 standalone 根已由宿主消费、不能再次交给 InputEmbed 的字段 */
const omitPreviewHostProps = (
  props: Readonly<Record<string, unknown>>,
  hostPropKeys: ReadonlySet<string>,
): Readonly<Record<string, unknown>> =>
  Object.fromEntries(Object.entries(props).filter(([key]) => !hostPropKeys.has(key)));

/** 从 ChartLayout declaration 提取预览 host 尺寸，并保留镜像后的 Source layout */
const preparePreviewChartProps = (
  props: Readonly<Record<string, unknown>>,
): Readonly<{ props: Readonly<Record<string, unknown>>; host: PreviewHostDimensions }> => {
  let host: PreviewHostDimensions = {};

  const visit = (value: ReactNode): ReactNode => {
    if (Array.isArray(value)) return value.map(visit);
    if (!isValidElement(value)) return value;
    if (value.type === Fragment) return createElement(Fragment, { key: value.key }, visit(value.props.children));
    if (value.type !== ChartLayout) return value;

    const layoutProps = value.props as ChartLayoutProps;
    host = {
      ...(layoutProps.width === undefined ? {} : { width: layoutProps.width }),
      ...(layoutProps.height === undefined ? {} : { height: layoutProps.height }),
    };
    const layout =
      layoutProps.layout ??
      (layoutProps.width === undefined && layoutProps.height === undefined
        ? undefined
        : {
            ...(layoutProps.width === undefined ? {} : { width: layoutProps.width }),
            ...(layoutProps.height === undefined ? {} : { height: layoutProps.height }),
          });

    return layout === undefined ? null : createElement(ChartLayout, { key: value.key, layout });
  };

  return { props: { ...props, children: visit(props.children as ReactNode) }, host };
};

type MaybeEmbeddableComponent = {
  isTier2Embeddable?: boolean;
  inputEmbedAdapter?: AnyInputEmbedAdapter;
};

/** 判断 React 元素类型是否带有可嵌入静态标记 */
export const isPreviewEmbeddable = (component: ReactElement['type']): boolean =>
  typeof component !== 'string' && (component as MaybeEmbeddableComponent).isTier2Embeddable === true;

const readPreviewEmbedAdapter = (component: ReactElement['type']): AnyInputEmbedAdapter | null =>
  isPreviewEmbeddable(component) ? ((component as MaybeEmbeddableComponent).inputEmbedAdapter ?? null) : null;

/** 把 standalone 预览根投影为同一组件 InputEmbed 可消费的内容 props */
export const previewEmbedPropsOf = (
  component: ReactElement['type'],
  props: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => {
  const adapter = readPreviewEmbedAdapter(component);
  if (adapter === Plot.inputEmbedAdapter) return omitPreviewHostProps(props, plotStandalonePropKeys);
  if (
    [
      SlopeChart,
      LineChart,
      ScatterChart,
      BubbleChart,
      ConnectedScatterChart,
      RangedDotChart,
      RegressionChart,
      StripChart,
    ].some(chart => adapter === chart.inputEmbedAdapter)
  )
    return preparePreviewChartProps(props).props;

  if (adapter === FlowDiagram.inputEmbedAdapter || adapter === BranchDiagram.inputEmbedAdapter)
    return omitPreviewHostProps(props, flowHostPropKeys);

  return props;
};

/** 读取预览根最终交给外层 Layout 的输出尺寸 */
export const previewHostDimensionsOf = (
  component: ReactElement['type'],
  props: Readonly<Record<string, unknown>> & PreviewHostDimensions,
): PreviewHostDimensions => {
  const adapter = readPreviewEmbedAdapter(component);
  if (
    [
      SlopeChart,
      LineChart,
      ScatterChart,
      BubbleChart,
      ConnectedScatterChart,
      RangedDotChart,
      RegressionChart,
      StripChart,
    ].some(chart => adapter === chart.inputEmbedAdapter)
  )
    return preparePreviewChartProps(props).host;

  return {
    ...(props.width === undefined ? {} : { width: props.width }),
    ...(props.height === undefined ? {} : { height: props.height }),
  };
};
