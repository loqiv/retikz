// @vitest-environment jsdom

import { ChartData } from '@retikz/chart-react';
import { ScatterChart, ScatterEncodings } from '@retikz/chart-react/point';
import { ThemeMode } from '@retikz/core';
import { FlowEdge, FlowNode } from '@retikz/link-react/flow';
import { useTheme } from '@retikz/react';
import type { FC } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountedMarkup } from '../../../../packages/kernel/react/tests/helpers/mounted-markup';
import { PreviewDimensionsContext } from '../../src/modules/docs/components/component-preview/context';
import {
  PreviewDetailTable,
  PreviewFlowDiagram,
  PreviewThemeProvider,
  PreviewTheme,
  resolvePreviewTheme,
} from '../../src/modules/docs/components/component-preview/theme';
import { buildPreviewIR } from '../../src/modules/docs/components/component-preview/utils';
import { buildVanillaPreview } from '../../src/modules/docs/components/component-preview/vanilla-preview';
import { logicFigureFlowProps, logicFigureNodeStyle } from '../../src/modules/docs/components/logic-figure';
import ThemeInheritance from '../../src/modules/docs/contents/kernel/components/layout/usage/theme-inheritance';
import ScatterResponsiveDemo from '../../src/modules/docs/contents/viz/chart/points/scatter/scatter-fertility-work.zh.demo';
import { useComponentPreviewStore } from '../../src/modules/docs/store';

const originalTheme = useComponentPreviewStore.getState().themeName;

afterEach(() => {
  vi.restoreAllMocks();
  useComponentPreviewStore.getState().setTheme(originalTheme);
  document.body.replaceChildren();
});

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('ComponentPreview 全局主题', () => {
  it.each([
    { mode: ThemeMode.Light, color: 'hsl(210, 70%, 54%)' },
    { mode: ThemeMode.Dark, color: 'hsl(210, 76%, 64%)' },
  ])('将命名的 $mode 主题应用于响应式 Scatter 演示', ({ mode, color }) => {
    const markup = mountedMarkup(
      <PreviewThemeProvider theme={{ name: PreviewTheme.Vibrant, mode }}>
        <PreviewDimensionsContext.Provider value={{ width: 720, height: 440 }}>
          <ScatterResponsiveDemo />
        </PreviewDimensionsContext.Provider>
      </PreviewThemeProvider>,
    );

    expect(markup).toContain('<svg');
    expect(markup).toContain(color);
    expect(markup.match(/<svg/g)).toHaveLength(1);
    expect(markup).toContain('width="720"');
    expect(markup).toContain('height="440"');
  });

  it('预览主题更改时更新响应式 Chart 颜色', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    for (const style of [PreviewTheme.Default, PreviewTheme.Vibrant, PreviewTheme.Default]) {
      await act(async () => {
        root.render(
          <PreviewThemeProvider theme={resolvePreviewTheme(style, ThemeMode.Light)}>
            <PreviewDimensionsContext.Provider value={{ width: 720, height: 440 }}>
              <ScatterResponsiveDemo />
            </PreviewDimensionsContext.Provider>
          </PreviewThemeProvider>,
        );
        await Promise.resolve();
      });
      const color = style === PreviewTheme.Default ? 'hsl(210, 38%, 48%)' : 'hsl(210, 70%, 54%)';

      expect(container.innerHTML).toContain(color);
    }

    act(() => root.unmount());
  });

  it('使用环境预览定义渲染主题交互演示基线', () => {
    const markup = mountedMarkup(
      <PreviewThemeProvider>
        <ThemeInheritance />
      </PreviewThemeProvider>,
    );

    expect(markup).toContain('<svg');
    expect(markup).toContain('#dbeafe');
  });

  it('将所选 Theme 和 ThemeMode 写入 Core 选择器', () => {
    expect(resolvePreviewTheme(PreviewTheme.Academic, ThemeMode.Dark)).toEqual({
      name: PreviewTheme.Academic,
      mode: ThemeMode.Dark,
    });
  });

  it('选择文档默认选项时省略样式', () => {
    expect(resolvePreviewTheme(PreviewTheme.Default, ThemeMode.Light)).toEqual({ mode: ThemeMode.Light });
  });

  it('PreviewThemeProvider 将持久 ID 桥接到 React 环境主题', () => {
    useComponentPreviewStore.getState().setTheme(PreviewTheme.Clean);

    const ThemeReader: FC = () => {
      const theme = useTheme();
      return <output>{theme?.name}</output>;
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <PreviewThemeProvider>
          <ThemeReader />
        </PreviewThemeProvider>,
      );
    });

    expect(container.textContent).toBe(PreviewTheme.Clean);

    act(() => root.unmount());
  });

  it('当显式预览主题省略样式时，保留 Core 默认基线', () => {
    useComponentPreviewStore.getState().setTheme(PreviewTheme.Vibrant);

    const ThemeReader: FC = () => {
      const theme = useTheme();
      return <output>{theme?.name ?? 'default'}</output>;
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <PreviewThemeProvider theme={{ mode: ThemeMode.Light }}>
          <ThemeReader />
        </PreviewThemeProvider>,
      );
    });

    expect(container.textContent).toBe('default');

    act(() => root.unmount());
  });

  it('显式预览 Theme 的优先级高于后续全局变化', () => {
    useComponentPreviewStore.getState().setTheme(PreviewTheme.Clean);

    const ThemeReader: FC = () => {
      const theme = useTheme();
      return <output>{theme?.name}</output>;
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <PreviewThemeProvider theme={{ name: PreviewTheme.Academic, mode: ThemeMode.Light }}>
          <ThemeReader />
        </PreviewThemeProvider>,
      );
    });

    expect(container.textContent).toBe(PreviewTheme.Academic);

    act(() => useComponentPreviewStore.getState().setTheme(PreviewTheme.Vibrant));

    expect(container.textContent).toBe(PreviewTheme.Academic);

    act(() => root.unmount());
  });

  it('将显式预览黑暗模式传递给 React 环境主题', () => {
    const ThemeReader: FC = () => {
      const theme = useTheme();
      return <output>{theme?.mode}</output>;
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <PreviewThemeProvider theme={{ mode: ThemeMode.Dark }}>
          <ThemeReader />
        </PreviewThemeProvider>,
      );
    });

    expect(container.textContent).toBe('dark');

    act(() => root.unmount());
  });

  it('渲染独立预览 Table，无需注册文档定义两次', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    expect(() =>
      mountedMarkup(
        <PreviewThemeProvider theme={{ name: PreviewTheme.Academic, mode: ThemeMode.Light }}>
          <PreviewDetailTable
            id="preview-table"
            dataReference="people"
            rows={[{ name: 'Ada' }]}
            columns={[{ id: 'name', field: 'name' }]}
          />
        </PreviewThemeProvider>,
      ),
    ).not.toThrow();
  });

  it('使选定的 Chart 主题可用于独立的 Chart 预览', () => {
    expect(() =>
      mountedMarkup(
        <PreviewThemeProvider theme={{ name: PreviewTheme.Vibrant, mode: ThemeMode.Light }}>
          <ScatterChart>
            <ChartData rows={[{ income: 12000, life: 74 }]} />
            <ScatterEncodings x="income" y="life" />
          </ScatterChart>
        </PreviewThemeProvider>,
      ),
    ).not.toThrow();
  });

  it('使用默认主题渲染独立的 Flow 预览', () => {
    expect(() =>
      mountedMarkup(
        <PreviewThemeProvider theme={{ mode: ThemeMode.Light }}>
          <PreviewFlowDiagram width={320} height={180}>
            <FlowNode id="source" text="Source" />
            <FlowNode id="target" text="Target" />
            <FlowEdge source="source" target="target" />
          </PreviewFlowDiagram>
        </PreviewThemeProvider>,
      ),
    ).not.toThrow();
  });

  it('将逻辑主题默认值保留在 Source IR 之外，并支持显式字体覆盖', () => {
    const preview = buildPreviewIR(() => (
      <PreviewFlowDiagram {...logicFigureFlowProps()}>
        <FlowNode id="source" text="Source" style={logicFigureNodeStyle.important} />
        <FlowNode id="target" text="Target" />
        <FlowEdge source="source" target="target" label="Next" />
      </PreviewFlowDiagram>
    ));
    const source = preview.sourceIr.children[0];
    expect(source).not.toHaveProperty('defaultFlow');
    expect(source).not.toHaveProperty('groups');
    expect(source).not.toHaveProperty('layouts');
    for (const mode of [ThemeMode.Light, ThemeMode.Dark]) {
      const output = buildVanillaPreview(preview, { theme: { mode } });
      expect(output.svg).toContain('font-size="14"');
      expect(output.svg).toContain('font-size="12"');
    }
    const override = buildPreviewIR(() => (
      <PreviewFlowDiagram {...logicFigureFlowProps()} defaultFlow={{ node: { style: { font: { size: 20 } } } }}>
        <FlowNode id="source" text="Source" />
      </PreviewFlowDiagram>
    ));
    expect(buildVanillaPreview(override, { theme: { mode: ThemeMode.Light } }).svg).toContain('font-size="20"');
  });
});
