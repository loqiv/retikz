import type { IRNodeStyle, IRPathStyle, Side } from '@retikz/core';
import { defineTheme } from '@retikz/core';
import type { LaneThemeDefinition } from '@retikz/lane';
import type { LinkThemeDefinition } from '@retikz/link';
import type { FlowDiagramProps } from '@retikz/link-react/flow';
import { defineFlowTheme } from '@retikz/link/flow';
import { defineTableTheme } from '@retikz/table';

/** 逻辑图中按边和比例定位的 Flow 端点。 */
export const logicFigureEndpoint = (id: string, side: Side, fraction: number) => ({ id, anchor: { side, fraction } });

const logicFigureThemeName = 'docs.logic';

/** Docs 逻辑图节点常用语义样式预设 */
export const logicFigureNodeStyle = {
  important: { color: 'dodgerblue' },
  importantData: { color: 'darkorange' },
  algorithm: { color: 'darkviolet' },
  caption: { stroke: 'none', fill: 'none', textColor: 'gray' },
  operation: { stroke: 'gray', strokeWidth: 1, fill: 'lightgray', textColor: 'currentColor', opacity: { fill: 0.16 } },
  secondary: { stroke: 'none', fill: 'lightgray', opacity: { fill: 0.25 }, textColor: 'gray' },
  error: { color: '#cf3f3f' },
  success: { color: '#3b9b63' },
  warning: { color: '#d97706' },
  disabled: { color: 'gray', dashPattern: [6, 4], textColor: 'gray', opacity: 0.6 },
} as const satisfies Record<string, IRNodeStyle>;

/** Docs 逻辑图边常用语义样式预设 */
export const logicFigureEdgeStyle = {
  secondary: { dashPattern: [6, 4], stroke: 'gray' },
  dependency: { dashPattern: [6, 4] },
  dataFlow: { stroke: 'gray', strokeWidth: 1 },
} as const satisfies Record<string, IRPathStyle>;

/** 站点逻辑图中的表格统一使用紧凑正文与加粗表头 */
export const logicFigureTableTheme = defineTableTheme({
  name: logicFigureThemeName,
  resolve: () => ({
    defaults: {
      defaultCellLayout: { body: { padding: 4 }, columnHeader: { padding: 4 } },
      defaultCellStyle: {
        body: {
          content: {
            defaults: {
              node: { style: { font: { size: 14 } }, label: { font: { size: 14 } } },
              path: { label: { font: { size: 14 } } },
            },
          },
        },
        columnHeader: {
          background: { fill: 'lightgray', fillOpacity: 0.3 },
          content: {
            defaults: {
              node: { style: { font: { size: 12, weight: 'bold' } }, label: { font: { size: 12, weight: 'bold' } } },
              path: { label: { font: { size: 12, weight: 'bold' } } },
            },
          },
        },
      },
      layout: {
        borders: {
          outer: {
            top: { kind: 'line', stroke: 'gray', width: 1 },
            right: { kind: 'line', stroke: 'gray', width: 1 },
            bottom: { kind: 'line', stroke: 'gray', width: 1 },
            left: { kind: 'line', stroke: 'gray', width: 1 },
          },
          horizontal: { kind: 'line', stroke: 'lightgray', width: 1 },
          vertical: { kind: 'line', stroke: 'lightgray', width: 1 },
        },
      },
    },
  }),
});

/** 站点逻辑图沿用 Core 默认色板 */
export const logicFigureCoreTheme = defineTheme({ name: logicFigureThemeName, resolve: () => ({}) });

/** 站点逻辑图不覆盖 Link 外框默认值 */
export const logicFigureLinkTheme: LinkThemeDefinition = {
  name: logicFigureThemeName,
  resolve: () => ({}),
};

/** 站点逻辑图不覆盖 Lane 外框默认值 */
export const logicFigureLaneTheme: LaneThemeDefinition = {
  name: logicFigureThemeName,
  resolve: () => ({}),
};

/** 站点逻辑图 Flow 默认字号配置 */
export const logicFigureFlowTheme = defineFlowTheme({
  name: logicFigureThemeName,
  resolve: () => ({
    node: { style: { font: { size: 14 } } },
    edge: { labelFont: { size: 12 } },
  }),
});

type LogicFigureFlowProps = Pick<FlowDiagramProps, 'theme' | 'linkThemeDefinitions' | 'flowThemeDefinitions'>;

/** 提供 Docs logic 主题配置，直接传给 PreviewFlowDiagram / FlowDiagram */
export const logicFigureFlowProps = (): LogicFigureFlowProps => ({
  theme: { name: logicFigureThemeName },
  linkThemeDefinitions: [logicFigureLinkTheme],
  flowThemeDefinitions: [logicFigureFlowTheme],
});
