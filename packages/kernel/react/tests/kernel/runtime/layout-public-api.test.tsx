// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { LayoutProps } from '../../../src';
import { Layout, Node } from '../../../src';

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
});
