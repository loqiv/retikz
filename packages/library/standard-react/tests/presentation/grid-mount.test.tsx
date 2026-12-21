// @vitest-environment jsdom
import { Layout } from '@retikz/react';
import { createGrid, gridDefinition } from '@retikz/standard/presentation';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { expect, it, vi } from 'vitest';

it('编译具有显式定义的直接 Standard IR 并提交 SVG 网格', async () => {
  const ir = {
    type: 'scene' as const,
    version: 1 as const,
    children: [createGrid({ bounds: { start: [0, 0], end: [20, 20] }, line: { spacing: 10 } })],
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const diagnostic = vi.fn();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(() =>
      root.render(
        <Layout ir={ir} compile={{ composites: [gridDefinition] }} onDiagnostic={diagnostic} width={120} height={80} />,
      ),
    );
    expect(diagnostic).not.toHaveBeenCalled();
    expect(container.querySelectorAll('svg path[d]')).toHaveLength(6);
  } finally {
    try {
      await act(() => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  }
});
