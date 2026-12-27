// @vitest-environment jsdom
import type { AnyPathDefinition, PathLayoutPart } from '@retikz/core';
import { definePath, PathBaseSchema } from '@retikz/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { infer as ZodInfer } from 'zod';
import { literal } from 'zod';

import type { LayoutProps } from '../../../src';
import { Layout, Node, Path, Step } from '../../../src';
import { mountedMarkup } from '../../helpers/mounted-markup';

describe('Layout 公共 API', () => {
  it('从包条目导出 Layout 及其公共选项类型', () => {
    const props: LayoutProps = {
      width: 120,
      height: 80,
      reconciler: { mode: 'incremental' },
      children: (
        <Node id="a" position={[0, 0]}>
          A
        </Node>
      ),
    };
    const svg = renderToStaticMarkup(<Layout {...props} />);

    expect(svg).toContain('<svg');
    expect(svg).toMatch(/><\/svg>$/);
  });

  it('compile.paths 接受带完整 subject schema 的自定义 Definition 并在 Layout 中真实生效，未注册时拒绝', () => {
    const schema = PathBaseSchema.extend({ kind: literal('precise-options') });
    let emitCalls = 0;
    let emittedCount = 0;
    const definition = definePath<ZodInfer<typeof schema>, PathLayoutPart<'stroke'>>({
      name: 'precise-options',
      schema,
      layout: context => {
        const part = context.layoutStroke();
        return part ? { boundsPoints: part.boundsPoints, outputInput: part } : null;
      },
      emit: (context, part) => {
        emitCalls += 1;
        const primitives = context.emitPart(part);
        emittedCount += primitives.length;
        return primitives;
      },
    });
    const paths: ReadonlyArray<AnyPathDefinition> = [definition];
    const svg = mountedMarkup(
      <Layout compile={{ paths }}>
        <Path kind="precise-options">
          <Step kind="move" to={[0, 0]} />
          <Step kind="line" to={[40, 0]} />
        </Path>
      </Layout>,
    );

    expect(svg).toContain('<svg');
    expect(svg).toContain('width="60"');
    expect(svg).toContain('height="20"');
    expect(emitCalls).toBe(1);
    expect(emittedCount).toBeGreaterThan(0);
    expect(() =>
      mountedMarkup(
        <Layout>
          <Path kind="precise-options">
            <Step kind="move" to={[0, 0]} />
            <Step kind="line" to={[40, 0]} />
          </Path>
        </Layout>,
      ),
    ).toThrow(/precise-options/);
  });
});
