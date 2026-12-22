import { RetikzDataError } from '@retikz/data';
import type {
  DataLineageEvent,
  FieldSourcePathMap,
  Datasets,
  DataRecord,
  IRDataModel,
  IRDataTransformDeclaration,
} from '@retikz/data';
import type { AssertEqual, RequireExactlyOne } from '@retikz/foundation';
import { pickDefined } from '@retikz/foundation';
import { readPreparedPlotLineage, preparePlotLineageData } from '@retikz/plot';
import type {
  IRPlot,
  PlotsLoweringOptions,
  PlotHostLineageMetadata,
  PlotLineageOptions,
  PlotLineageRun,
  PreparedPlotData,
} from '@retikz/plot';
import type {
  InputPlotCoordinate,
  InputPlotEmbed,
  InputPlotPanel,
  MarkTransformShortcutDefinition,
} from '@retikz/plot-vanilla';
import { plotInputEmbedAdapter } from '@retikz/plot-vanilla';
import type { LayoutProps, ReactEmbeddableComponent } from '@retikz/react';
import { Layout } from '@retikz/react';
import type { FC, ReactNode } from 'react';
import { useMemo } from 'react';

import { PlotDisplayName } from './display-name';
import { RetikzPlotReactError } from './error';
import { resolvePlotAuthoring } from './plot-runtime';
import { mergePlotThemeDefinitions, usePlotThemeDefinitions } from './theme-context';

type PlotLayoutHostProps = Pick<LayoutProps, 'className' | 'style' | 'renderer'> &
  Pick<NonNullable<LayoutProps['compile']>, 'themeDefinitions'>;

/** React `<Plot>` 暴露的运行时图元血缘属性 */
export type PlotLineageProps = {
  /** 与 `onLineage` 配合使用。省略时按默认设置采集，传 `false` 禁用 */
  lineage?: false | PlotLineageOptions;
  /** 宿主侧查询、AI 或权限元数据 */
  hostLineageMetadata?: PlotHostLineageMetadata;
  /** 客户端成功提交后接收血缘，同一请求和观察者仅通知一次。新采集的事件先交给 `data.sink`，服务端渲染不通知 */
  onLineage?: (lineage: PlotLineageRun) => void;
};

type PlotStandaloneProps = PlotLayoutHostProps & PlotLineageProps;

/** Plot standalone 入口消费且 embedded 不支持的字段 */
const PLOT_STANDALONE_PROP_KEYS = [
  'className',
  'style',
  'renderer',
  'themeDefinitions',
  'lineage',
  'hostLineageMetadata',
  'onLineage',
] as const satisfies ReadonlyArray<keyof PlotStandaloneProps>;

type PlotStandalonePropKeysCheck = AssertEqual<(typeof PLOT_STANDALONE_PROP_KEYS)[number], keyof PlotStandaloneProps>;

const plotStandalonePropKeysCheck: PlotStandalonePropKeysCheck = true;
void plotStandalonePropKeysCheck;

/** `<Plot>` 两条入口共享的展示属性与下沉选项 */
export type PlotCommonProps = PlotStandaloneProps &
  InputPlotPanel &
  Pick<IRPlot, 'width' | 'height'> &
  PlotsLoweringOptions & {
    /** 根级数据执行配置；`spec` 已声明时不能重复提供 */
    dataExecution?: IRPlot['dataExecution'];
  };

/** Plot 级主题覆盖属性 */
export type PlotThemeProps = {
  /** Plot 视觉默认值的稀疏覆盖 */
  defaultPlot?: IRPlot['defaultPlot'];
  /** 按坐标轴维度应用的有序样式覆盖规则 */
  plotRules?: IRPlot['plotRules'];
};

/** 传入已完成 `IRPlot` 规范时的 `<Plot>` 属性 */
export type PlotIRProps = PlotCommonProps &
  PlotThemeProps &
  RequireExactlyOne<{
    /** 按数据引用名索引的外部行数据集，与 `preparedData` 互斥 */
    datasets: Datasets;
    /** 与当前 `spec` 匹配的已完成数据计算结果，与 `datasets` 互斥 */
    preparedData: PreparedPlotData;
  }> & {
    /** 完整的 `IRPlot` 根节点 */
    spec: IRPlot;
    /** 互斥占位字段，`spec` 入口禁止同时传入 `children` */
    children?: never;
  };

/** 使用 React 组合 DSL 编写 Plot 时的 `<Plot>` 属性 */
export type PlotDslProps = PlotCommonProps &
  PlotThemeProps & {
    /** 互斥占位字段，组合 DSL 入口禁止同时传入 `spec` */
    spec?: never;
    /** 面板身份标识，兼作嵌入式 DSL 的默认数据集引用名 */
    id?: string;
    /** 嵌入式 DSL 使用的显式数据集引用名 */
    dataReference?: string;
    /** 运行时数据行 */
    rows: Array<DataRecord>;
    /** 互斥占位字段，行数据 DSL 入口不接受 `preparedData` */
    preparedData?: never;
    /** 图元、比例尺、坐标轴、图例与组合布局等 React 子声明 */
    children: ReactNode;
    /** 字段名与字段类型模型 */
    model?: IRDataModel;
    /** 逻辑字段到物理数据路径的映射 */
    fieldMap?: FieldSourcePathMap;
    /** 坐标系输入 */
    coordinate?: InputPlotCoordinate;
    /** Plot 组合布局输入 */
    composition?: IRPlot['composition'];
    /** 装配在子声明之前执行的根级数据变换 */
    dataTransforms?: Array<IRDataTransformDeclaration>;
    /** 将特定图元形态转换为根级数据变换的简写扩展 */
    markTransformShortcuts?: Array<MarkTransformShortcutDefinition>;
  };

/** `<Plot>` 组件属性，`spec` 入口与组合 DSL 入口二选一 */
export type PlotProps = PlotIRProps | PlotDslProps;

/** 从 React 面板 props 组装 Plot Vanilla Input 的 Scope 部分 */
const createPlotPanelInput = (props: InputPlotPanel): InputPlotPanel | undefined => {
  const panel = pickDefined(props, ['position', 'transforms', 'zIndex', 'clip', 'theme']);
  return Object.keys(panel).length === 0 ? undefined : panel;
};

/** 将 React Plot props 收敛为由 Plot Vanilla adapter 消费的 Input */
const createPlotInput = (props: Readonly<Record<string, unknown>>): InputPlotEmbed => {
  const plotProps = props as PlotProps;
  const unsupportedStandaloneProps = PLOT_STANDALONE_PROP_KEYS.filter(key => Object.hasOwn(plotProps, key));
  if (unsupportedStandaloneProps.length > 0) {
    throw new RetikzPlotReactError(
      `plot react: embedded Plot does not support standalone props: ${unsupportedStandaloneProps.join(', ')}; move Layout host props to the outer <Layout> and remove standalone lineage props`,
    );
  }

  const authored = resolvePlotAuthoring(plotProps, { embedded: true });
  const panel = createPlotPanelInput(plotProps);

  return {
    ...authored,
    ...(panel === undefined ? {} : { panel }),
  };
};

/** Plot React 组件 */
const PlotContent: FC<InputPlotEmbed> = () => null;

const EmbeddablePlotContent: ReactEmbeddableComponent<InputPlotEmbed, InputPlotEmbed, typeof plotInputEmbedAdapter> =
  Object.assign(PlotContent, {
    isTier2Embeddable: true as const,
    inputEmbedAdapter: plotInputEmbedAdapter,
  });

const DEFAULT_LINEAGE: PlotLineageOptions = {};
const EMPTY_EXTRA: Readonly<Record<string, unknown>> = Object.freeze({});

const PlotComponent: FC<PlotProps> = props => {
  const {
    // 宿主与血缘属性（不参与 authored 计算）
    className,
    style,
    renderer,
    themeDefinitions,
    lineage,
    hostLineageMetadata,
    onLineage,
    // 面板 Scope 属性
    position,
    transforms,
    zIndex,
    clip,
    theme,
    // Plot 共享与下沉属性
    width,
    height,
    dataExecution,
    defaultPlot,
    plotRules,
    layout,
    definitions,
    implementations,
    provenance,
    datumProvenance,
    datumIdField,
    datasetFieldMaps,
    validateData,
    resolveField,
    resolveLabel,
    invalid,
    colorSchemes,
    anchorIdGenerators,
    warnings,
    onWarning,
    // IR / DSL 入口属性
    spec,
    datasets,
    preparedData,
    id,
    dataReference,
    rows,
    children,
    model,
    fieldMap,
    coordinate,
    composition,
    dataTransforms,
    markTransformShortcuts,
    ...rest
  } = props as PlotProps & Record<string, unknown>;

  const extraProps = Object.keys(rest).length === 0 ? EMPTY_EXTRA : rest;
  const ambientPlotThemeDefinitions = usePlotThemeDefinitions();

  const effectiveDefinitions = useMemo(() => {
    if (ambientPlotThemeDefinitions === undefined) return definitions;
    return {
      ...definitions,
      plotThemeDefinitions: mergePlotThemeDefinitions(ambientPlotThemeDefinitions, definitions?.plotThemeDefinitions),
    };
  }, [ambientPlotThemeDefinitions, definitions]);

  const authored = useMemo(() => {
    const contentProps = {
      ...(extraProps === EMPTY_EXTRA ? {} : extraProps),
      ...(width === undefined ? {} : { width }),
      ...(height === undefined ? {} : { height }),
      ...(dataExecution === undefined ? {} : { dataExecution }),
      ...(defaultPlot === undefined ? {} : { defaultPlot }),
      ...(plotRules === undefined ? {} : { plotRules }),
      ...(layout === undefined ? {} : { layout }),
      ...(effectiveDefinitions === undefined ? {} : { definitions: effectiveDefinitions }),
      ...(implementations === undefined ? {} : { implementations }),
      ...(provenance === undefined ? {} : { provenance }),
      ...(datumProvenance === undefined ? {} : { datumProvenance }),
      ...(datumIdField === undefined ? {} : { datumIdField }),
      ...(datasetFieldMaps === undefined ? {} : { datasetFieldMaps }),
      ...(validateData === undefined ? {} : { validateData }),
      ...(resolveField === undefined ? {} : { resolveField }),
      ...(resolveLabel === undefined ? {} : { resolveLabel }),
      ...(invalid === undefined ? {} : { invalid }),
      ...(colorSchemes === undefined ? {} : { colorSchemes }),
      ...(anchorIdGenerators === undefined ? {} : { anchorIdGenerators }),
      ...(warnings === undefined ? {} : { warnings }),
      ...(onWarning === undefined ? {} : { onWarning }),
      ...(spec === undefined ? {} : { spec }),
      ...(datasets === undefined ? {} : { datasets }),
      ...(preparedData === undefined ? {} : { preparedData }),
      ...(id === undefined ? {} : { id }),
      ...(dataReference === undefined ? {} : { dataReference }),
      ...(rows === undefined ? {} : { rows }),
      ...(children === undefined ? {} : { children }),
      ...(model === undefined ? {} : { model }),
      ...(fieldMap === undefined ? {} : { fieldMap }),
      ...(coordinate === undefined ? {} : { coordinate }),
      ...(composition === undefined ? {} : { composition }),
      ...(dataTransforms === undefined ? {} : { dataTransforms }),
      ...(markTransformShortcuts === undefined ? {} : { markTransformShortcuts }),
    } as PlotProps;
    return resolvePlotAuthoring(contentProps);
  }, [
    anchorIdGenerators,
    children,
    colorSchemes,
    composition,
    coordinate,
    dataExecution,
    dataReference,
    dataTransforms,
    datasetFieldMaps,
    datasets,
    datumIdField,
    datumProvenance,
    defaultPlot,
    effectiveDefinitions,
    extraProps,
    fieldMap,
    height,
    id,
    implementations,
    invalid,
    layout,
    markTransformShortcuts,
    model,
    onWarning,
    plotRules,
    preparedData,
    provenance,
    resolveField,
    resolveLabel,
    rows,
    spec,
    validateData,
    warnings,
    width,
  ]);

  const panel = useMemo(
    () => createPlotPanelInput({ position, transforms, zIndex, clip, theme }),
    [clip, position, theme, transforms, zIndex],
  );
  const request = onLineage && lineage !== false ? (lineage ?? DEFAULT_LINEAGE) : undefined;
  const { prepared, pendingEvents } = useMemo(() => {
    if (authored.preparedData !== undefined || request === undefined) return { prepared: authored.preparedData };
    const data = request.data ?? {};
    const events: Array<DataLineageEvent> = [];
    const result = preparePlotLineageData(
      authored.spec,
      authored.datasets,
      authored.lowerOptions,
      data.sink === undefined ? data : { ...data, sink: event => events.push(event) },
    );
    return { prepared: result, pendingEvents: events };
  }, [authored, request]);
  const notifyLineage = useMemo(() => {
    if (request === undefined || onLineage === undefined || prepared === undefined) return undefined;
    // 宿主可重复发布同一作者输入的成功帧，同一观察者仅交付一次该请求的溯源
    let delivered = false;
    return () => {
      if (delivered) return;
      delivered = true;
      const run = readPreparedPlotLineage(authored.spec, prepared, {
        ...authored.lowerOptions,
        lineage: request,
        hostLineageMetadata,
      });
      const sink = request.data?.sink;
      if (sink && pendingEvents) {
        try {
          for (const event of pendingEvents) sink(event);
        } catch (cause) {
          if (cause instanceof RetikzDataError) throw cause;
          throw new RetikzDataError('data lineage: sink callback failed', { cause });
        } finally {
          // 更换观察者可重新读取血缘，但同一批数据事件只交付一次。
          pendingEvents.length = 0;
        }
      }
      onLineage(run);
    };
  }, [request, onLineage, prepared, pendingEvents, authored, hostLineageMetadata]);
  const content = useMemo<InputPlotEmbed>(
    () =>
      prepared === undefined || prepared === authored.preparedData
        ? authored
        : { spec: authored.spec, lowerOptions: authored.lowerOptions, preparedData: prepared },
    [authored, prepared],
  );
  const compile = useMemo(
    () => (themeDefinitions === undefined ? undefined : { themeDefinitions }),
    [themeDefinitions],
  );
  const embedElement = useMemo(
    () => <EmbeddablePlotContent {...content} {...(panel === undefined ? {} : { panel })} />,
    [content, panel],
  );

  return (
    <Layout className={className} style={style} renderer={renderer} compile={compile} onCompileResult={notifyLineage}>
      {embedElement}
    </Layout>
  );
};

/**
 * 独立渲染图表或嵌入外层 `<Layout>`
 * @description 嵌入时将 `className`、`style`、`renderer` 交给外层布局，将 `themeDefinitions` 放入外层 `compile`，移除 `lineage`、`hostLineageMetadata`、`onLineage`
 * @throws {RetikzPlotReactError} 嵌入时传入上述任一独立属性就会报错，即使值是 `undefined`
 */
export const Plot = PlotComponent as ReactEmbeddableComponent<
  PlotProps,
  InputPlotEmbed,
  typeof plotInputEmbedAdapter
> & {
  createInputEmbedProps: (props: Readonly<Record<string, unknown>>) => InputPlotEmbed;
};

Plot.displayName = PlotDisplayName.Plot;
Plot.isTier2Embeddable = true;
Plot.inputEmbedAdapter = plotInputEmbedAdapter;
Plot.createInputEmbedProps = createPlotInput;
