// @vitest-environment jsdom
import { defineTheme } from '@retikz/core';
import type { ReconcilerDiagnostic } from '@retikz/reconciler';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { convertReactToInputScene, Layout, Node, RetikzReactError, ThemeProvider } from '../../src';
import type { ReactEmbeddableComponent } from '../../src';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Kernel 主题审计回归（@retikz/react）', () => {
  it('已挂载 Layout 收到非法 ThemeProvider 类名时保留已提交画面、上报 onDiagnostic，恢复有效主题后继续更新', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const diagnostics: Array<ReconcilerDiagnostic> = [];
    const onDiagnostic = vi.fn((diagnostic: ReconcilerDiagnostic) => {
      diagnostics.push(diagnostic);
    });

    try {
      await act(() =>
        root.render(
          <ThemeProvider theme={{ classes: { ok: { node: { style: { fill: '#112233' } } } } }}>
            <Layout onDiagnostic={onDiagnostic}>
              <Node className="ok" position={[10, 10]} />
            </Layout>
          </ThemeProvider>,
        ),
      );

      const firstRect = container.querySelector('rect');
      expect(firstRect?.getAttribute('fill')).toBe('#112233');
      expect(diagnostics).toHaveLength(0);

      // 切换为含空格的非法类名：不得在渲染期直接炸树，保留旧 DOM 并通过 onDiagnostic 上报
      await act(() =>
        root.render(
          <ThemeProvider theme={{ classes: { 'bad class': { node: { style: { fill: '#ff0000' } } } } }}>
            <Layout onDiagnostic={onDiagnostic}>
              <Node className="ok" position={[10, 10]} />
            </Layout>
          </ThemeProvider>,
        ),
      );

      expect(container.querySelector('rect')?.getAttribute('fill')).toBe('#112233');
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]?.phase).toBe('normalize');

      // 恢复为合法主题后正常重编译并提交新颜色
      await act(() =>
        root.render(
          <ThemeProvider theme={{ classes: { ok: { node: { style: { fill: '#445566' } } } } }}>
            <Layout onDiagnostic={onDiagnostic}>
              <Node className="ok" position={[10, 10]} />
            </Layout>
          </ThemeProvider>,
        ),
      );

      expect(container.querySelector('rect')?.getAttribute('fill')).toBe('#445566');
    } finally {
      await act(() => root.unmount());
    }
  });

  it('首帧挂载触发重名 themeDefinitions 错误时先经 onDiagnostic 上报诊断再抛出', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const container = document.createElement('div');
    const root = createRoot(container);
    const onDiagnostic = vi.fn<(diagnostic: ReconcilerDiagnostic) => void>();
    const dupA = defineTheme({ name: 'dup', resolve: () => ({}) });
    const dupB = defineTheme({ name: 'dup', resolve: () => ({}) });

    try {
      let caught: unknown;
      try {
        await act(() =>
          root.render(
            <ThemeProvider themeDefinitions={[dupA]}>
              <Layout compile={{ themeDefinitions: [dupB] }} onDiagnostic={onDiagnostic}>
                <Node position={[0, 0]} />
              </Layout>
            </ThemeProvider>,
          ),
        );
      } catch (error) {
        caught = error;
      }

      expect(String(caught)).toMatch(/dup/);
      expect(onDiagnostic).toHaveBeenCalledTimes(1);
      expect(onDiagnostic.mock.calls[0]?.[0]).toMatchObject({ phase: 'normalize', severity: 'error' });
    } finally {
      consoleError.mockRestore();
      await act(() => root.unmount());
    }
  });

  it('自定义嵌入组件工厂抛出普通 Error 时包装为 RetikzReactError 并保留 cause', () => {
    const rawCause = new Error('embed-factory-failed');
    const BrokenEmbed: ReactEmbeddableComponent<Record<string, never>> = Object.assign(() => null, {
      displayName: 'BrokenEmbed',
      isTier2Embeddable: true as const,
      inputEmbedAdapter: {
        kind: 'test.broken',
        lower: () => ({
          node: { type: 'node' as const, id: 'n', position: [0, 0] as [number, number] },
          providerDependencies: { roots: [], providers: [] },
        }),
      },
      createInputEmbedProps: () => {
        throw rawCause;
      },
    });

    try {
      convertReactToInputScene(<BrokenEmbed />);
      expect.unreachable('Expected RetikzReactError');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzReactError);
      expect((error as RetikzReactError).cause).toBe(rawCause);
    }
  });
});
