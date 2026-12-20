// @vitest-environment jsdom
import type { IRScene } from '@retikz/core';
import { createCompositeInputBindings, CompositeBaseSchema, defineComposite, RetikzCoreErrorCode } from '@retikz/core';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { literal, string } from 'zod';

import type { LayoutProps } from '../../../src';
import { Layout } from '../../../src';
import { emptyFixtureLayout } from '../../helpers/layout-fixture';
import { mountedMarkup } from '../../helpers/mounted-markup';

/**
 * <Layout composites={...}> Tier 2 透传
 * @description React 把 composites prop 透传给 SceneReconciler 的 CompileOptions.composites；
 *   展开始终在 core。本轮 Tier 2 节点经 <Layout ir={...}> 直喂
 */
const labeledBox = defineComposite({
  namespace: 'example',
  type: 'labeledBox',
  schema: CompositeBaseSchema.extend({
    namespace: literal('example'),
    type: literal('labeledBox'),
    text: string(),
  }),
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: (node, chosen, ctx) => ({
    children: [
      { type: 'node', id: 'lb', position: [0, 0], shape: 'rectangle', text: String(ctx.runtimeInput ?? node.text) },
    ],
  }),
});

const ir: IRScene = {
  version: 1,
  type: 'scene',
  children: [{ namespace: 'example', type: 'labeledBox', text: 'Hi' }],
};

describe('<Layout composites> Tier 2 透传', () => {
  it('在同一挂载中叠加并撤销根配置，显式绑定始终对应原始 IR', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const diagnostic = vi.fn();
    const render = (
      compile: { composites: [typeof labeledBox]; compositeInputs: ReturnType<typeof createCompositeInputBindings> },
      overlay: boolean,
      scene: IRScene = ir,
      onDiagnostic: LayoutProps['onDiagnostic'] = diagnostic,
    ) => {
      flushSync(() =>
        root.render(
          <Layout
            width={100}
            height={100}
            ir={scene}
            compile={compile}
            onDiagnostic={onDiagnostic}
            theme={overlay ? { mode: 'dark' } : undefined}
            viewBox={overlay ? { x: 0, y: 0, width: 120, height: 100 } : undefined}
          />,
        ),
      );
      return container.textContent;
    };
    const makeCompile = (text: string, source: IRScene = ir) => ({
      composites: [labeledBox] as [typeof labeledBox],
      compositeInputs: createCompositeInputBindings(source, [{ path: ['children', 0], input: text }]),
    });
    try {
      expect(render(makeCompile('first'), true)).toContain('first');
      expect(render(makeCompile('clone'), true, { ...ir })).toContain('clone');
      expect(render(makeCompile('second'), false)).toContain('second');
      const invalid = makeCompile('invalid', { ...ir, viewBox: { x: 0, y: 0, width: 20, height: 10 } });
      expect(render(invalid, true)).toContain('second');
      // 同一失败输入在无关重渲染（如 onDiagnostic 换引用）时不得重复上报诊断
      expect(render(invalid, true, ir, item => diagnostic(item))).toContain('second');
      expect(render(makeCompile('third'), true)).toContain('third');
      expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          code: RetikzCoreErrorCode.ContractViolation,
          cause: expect.objectContaining({ message: expect.stringMatching(/do not match/) }),
        }),
      );
    } finally {
      root.unmount();
    }
  });

  it('根配置不能掩盖显式绑定和原场景不匹配', () => {
    const viewBox = { x: 0, y: 0, width: 120, height: 100 };
    const compositeInputs = createCompositeInputBindings({ ...ir, viewBox }, [{ path: ['children', 0], input: 1 }]);
    expect(() =>
      renderToString(
        <Layout
          width={100}
          height={100}
          ir={ir}
          viewBox={viewBox}
          compile={{ composites: [labeledBox], compositeInputs }}
        />,
      ),
    ).toThrow(/do not match/);
  });

  it('注入 composites 后含 composite 的 IR 渲染出 rect', () => {
    const svg = mountedMarkup(<Layout width={100} height={100} ir={ir} compile={{ composites: [labeledBox] }} />);

    expect(svg).toContain('<rect');
  });

  it('未注入对应 composite → 跳过该节点（不抛、不渲染 rect）', () => {
    expect(() => mountedMarkup(<Layout width={100} height={100} ir={ir} />)).not.toThrow();
    expect(mountedMarkup(<Layout width={100} height={100} ir={ir} />)).not.toContain('<rect');
  });
});
