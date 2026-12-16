import { BranchDiagram as RuntimeBranchDiagram } from '@retikz/lane-react/branch';
import type { BranchDiagramProps } from '@retikz/lane-react/branch';
import type { FlowDiagramProps } from '@retikz/link-react/flow';
import { FlowDiagram as RuntimeFlowDiagram } from '@retikz/link-react/flow';
import type { PlotProps } from '@retikz/plot-react';
import { Plot as RuntimePlot } from '@retikz/plot-react';
import type { ReactInputEmbedContext } from '@retikz/react';
import type { DetailTableProps, InputEmbeddableTableComponent, ManualTableProps } from '@retikz/table-react';
import { DetailTable as RuntimeDetailTable, ManualTable as RuntimeManualTable } from '@retikz/table-react';
import type { FC } from 'react';

import { PreviewThemeDefinitionBundle } from './presets/context';
import { PreviewPlotThemeDefinitions } from './presets/plot';
import { PreviewTableThemeDefinitions } from './presets/table';

/** 只为绕过 React context 的 Layout-embedded adapter 补齐 docs Plot definitions */
const withPlotThemeDefinitions = (props: PlotProps): PlotProps => ({
  ...props,
  definitions: {
    ...props.definitions,
    plotThemeDefinitions:
      props.definitions?.plotThemeDefinitions === undefined
        ? PreviewPlotThemeDefinitions
        : [...PreviewPlotThemeDefinitions, ...props.definitions.plotThemeDefinitions],
  },
});

const runtimePlotAdapter = RuntimePlot.inputEmbedAdapter;

/** docs preview 的 Plot 边界，同时覆盖 standalone 与 Layout-embedded runtime definitions */
export const PreviewPlot = Object.assign(((props: PlotProps) => <RuntimePlot {...props} />) as FC<PlotProps>, {
  displayName: 'PreviewPlot',
  isTier2Embeddable: true as const,
  inputEmbedAdapter: runtimePlotAdapter,
  createInputEmbedProps: (props: Readonly<Record<string, unknown>>) =>
    RuntimePlot.createInputEmbedProps(withPlotThemeDefinitions(props as PlotProps)),
});

const withFlowThemeDefinitions = (props: FlowDiagramProps): FlowDiagramProps => ({
  ...props,
  linkThemeDefinitions:
    props.linkThemeDefinitions === undefined
      ? PreviewThemeDefinitionBundle.link
      : [...new Set([...PreviewThemeDefinitionBundle.link, ...props.linkThemeDefinitions])],
  flowThemeDefinitions:
    props.flowThemeDefinitions === undefined
      ? PreviewThemeDefinitionBundle.flow
      : [...new Set([...PreviewThemeDefinitionBundle.flow, ...props.flowThemeDefinitions])],
});

/** docs preview 的 FlowDiagram 边界，显式覆盖全部同名 Theme definitions */
export const PreviewFlowDiagram: typeof RuntimeFlowDiagram = Object.assign(
  ((props: FlowDiagramProps) => <RuntimeFlowDiagram {...withFlowThemeDefinitions(props)} />) as FC<FlowDiagramProps>,
  {
    displayName: 'PreviewFlowDiagram',
    isTier2Embeddable: true as const,
    inputEmbedAdapter: RuntimeFlowDiagram.inputEmbedAdapter,
    createInputEmbedProps: (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) =>
      RuntimeFlowDiagram.createInputEmbedProps(withFlowThemeDefinitions(props as FlowDiagramProps), context),
  },
);

/** 只为绕过 React context 的 Layout-embedded adapter 补齐 docs Table definitions */
const withTableThemeDefinitions = <
  TProps extends { tableThemeDefinitions?: DetailTableProps['tableThemeDefinitions'] },
>(
  props: TProps,
): TProps => ({
  ...props,
  tableThemeDefinitions:
    props.tableThemeDefinitions === undefined
      ? PreviewTableThemeDefinitions
      : [...PreviewTableThemeDefinitions, ...props.tableThemeDefinitions],
});

/** docs preview 的 DetailTable 边界 */
export const PreviewDetailTable: InputEmbeddableTableComponent<DetailTableProps> = Object.assign(
  ((props: DetailTableProps) => <RuntimeDetailTable {...props} />) as FC<DetailTableProps>,
  {
    displayName: 'PreviewDetailTable',
    isTier2Embeddable: true as const,
    inputEmbedAdapter: RuntimeDetailTable.inputEmbedAdapter,
    createInputEmbedProps: (props: Readonly<Record<string, unknown>>) =>
      RuntimeDetailTable.createInputEmbedProps(withTableThemeDefinitions(props as DetailTableProps)),
  },
);

/** docs preview 的 ManualTable 边界 */
export const PreviewManualTable: InputEmbeddableTableComponent<ManualTableProps> = Object.assign(
  ((props: ManualTableProps) => <RuntimeManualTable {...props} />) as FC<ManualTableProps>,
  {
    displayName: 'PreviewManualTable',
    isTier2Embeddable: true as const,
    inputEmbedAdapter: RuntimeManualTable.inputEmbedAdapter,
    createInputEmbedProps: (props: Readonly<Record<string, unknown>>) =>
      RuntimeManualTable.createInputEmbedProps(withTableThemeDefinitions(props as ManualTableProps)),
  },
);

const withBranchThemeDefinitions = (props: BranchDiagramProps): BranchDiagramProps => ({
  ...props,
  laneThemeDefinitions:
    props.laneThemeDefinitions === undefined
      ? PreviewThemeDefinitionBundle.lane
      : [...new Set([...PreviewThemeDefinitionBundle.lane, ...props.laneThemeDefinitions])],
});

/** 共享 Lane 主题的 Branch 文档预览 */
export const PreviewBranchDiagram: typeof RuntimeBranchDiagram = Object.assign(
  ((props: BranchDiagramProps) => (
    <RuntimeBranchDiagram {...withBranchThemeDefinitions(props)} />
  )) as FC<BranchDiagramProps>,
  {
    displayName: 'PreviewBranchDiagram',
    isTier2Embeddable: true as const,
    inputEmbedAdapter: RuntimeBranchDiagram.inputEmbedAdapter,
    createInputEmbedProps: (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) =>
      RuntimeBranchDiagram.createInputEmbedProps(withBranchThemeDefinitions(props as BranchDiagramProps), context),
  },
);
