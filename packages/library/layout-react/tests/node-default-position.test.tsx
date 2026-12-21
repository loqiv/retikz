import { convertReactToInputScene, Layout, Node } from '@retikz/react';
import { compileToScene, renderToSvg } from '@retikz/vanilla';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FlexLayout, FlexLayoutItem, GridLayout, GridLayoutItem, OverlayLayout, OverlayLayoutItem } from '../src';

const layouts = [
  {
    name: 'flex',
    wrap: (a: ReactNode, b: ReactNode) => (
      <FlexLayout>
        <FlexLayoutItem>{a}</FlexLayoutItem>
        <FlexLayoutItem>{b}</FlexLayoutItem>
      </FlexLayout>
    ),
  },
  {
    name: 'grid',
    wrap: (a: ReactNode, b: ReactNode) => (
      <GridLayout columns={[{ kind: 'content', mode: 'natural' }]}>
        <GridLayoutItem>{a}</GridLayoutItem>
        <GridLayoutItem>{b}</GridLayoutItem>
      </GridLayout>
    ),
  },
  {
    name: 'overlay',
    wrap: (a: ReactNode, b: ReactNode) => (
      <OverlayLayout>
        <OverlayLayoutItem>{a}</OverlayLayoutItem>
        <OverlayLayoutItem>{b}</OverlayLayoutItem>
      </OverlayLayout>
    ),
  },
];

describe('Layout 子默认位置', () => {
  it.each(layouts)('$name 测量与输出等价于显式局部原点', ({ wrap }) => {
    const content = (explicit: boolean) =>
      wrap(explicit ? <Node position={[0, 0]} text="A" /> : <Node text="A" />, <Node text="B" position={[0, 0]} />);
    const shell = (explicit: boolean) =>
      renderToStaticMarkup(<Layout idPrefix="default-position">{content(explicit)}</Layout>);
    const markup = shell(false);
    expect(markup).toContain('<svg');
    expect(markup).toEqual(shell(true));

    const compile = (explicit: boolean) => compileToScene(convertReactToInputScene(content(explicit))).scene;
    const implicit = compile(false);
    expect(implicit).toEqual(compile(true));
    const svg = renderToSvg(implicit);
    expect(svg).toContain('>A<');
    expect(svg).toContain('>B<');
  });
});
