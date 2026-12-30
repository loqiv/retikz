import { categoricalColorAt, getDefaultCoreThemeTokens, ThemeMode } from '@retikz/core';
import { Node, convertReactToInputScene } from '@retikz/react';
import * as vanilla from '@retikz/standard-vanilla/block';
import * as ir from '@retikz/standard/block';
import { normalizeScene, scene, compileToScene, renderToSvg } from '@retikz/vanilla';
import { expect, it } from 'vitest';

import { Block, BlockHeader, BlockContent, BlockField, BlockOutputSection } from '../../src/block';

it('公开入口输出同一可序列化内容并自动收集编译依赖', () => {
  const field = { label: 'Status', value: { text: 'Accepted', style: { font: { weight: 600 } } } };
  const jsx = convertReactToInputScene(
    <Block id="card">
      <BlockContent>
        <BlockOutputSection id="result" summary="HTTP">
          <BlockField {...field} />
        </BlockOutputSection>
      </BlockContent>
    </Block>,
  );
  const input = scene({
    children: [
      vanilla.block({
        id: 'card',
        children: [
          vanilla.blockContent({
            children: [
              vanilla.blockOutputSection({ id: 'result', summary: 'HTTP', children: [vanilla.blockField(field)] }),
            ],
          }),
        ],
      }),
    ],
  });
  const direct = ir.createBlock({
    id: 'card',
    children: [
      ir.createBlockContent({
        children: [
          ir.createBlockOutputSection({ id: 'result', summary: 'HTTP', children: [ir.createBlockField(field)] }),
        ],
      }),
    ],
  });
  expect(normalizeScene(jsx).ir).toEqual(normalizeScene(input).ir);
  expect(JSON.parse(JSON.stringify(normalizeScene(input).ir.children[0]))).toEqual(JSON.parse(JSON.stringify(direct)));
  const svg = renderToSvg(compileToScene(jsx).scene);
  expect(svg).toContain('Accepted');
  expect(svg).toMatch(/<text\b(?=[^>]*font-weight="600")(?=[^>]*font-size="14")[^>]*>/);
  expect(svg).toEqual(renderToSvg(compileToScene(input).scene));
});

it.each([undefined, '#bc3210'] as const)('binds both header slots to the nearest block color: %s', color => {
  const slot = (text: string) => ({ type: 'node' as const, text });
  const jsx = convertReactToInputScene(
    <Block color={color}>
      <BlockHeader prefix={<Node text="before" />} suffix={<Node text="after" />} />
    </Block>,
  );
  const options = { prefix: slot('before'), suffix: slot('after') };
  const input = scene({ children: [vanilla.block({ color, children: [vanilla.blockHeader(options)] })] });
  const direct = ir.createBlock({ color, children: [ir.createBlockHeader(options)] });
  expect(normalizeScene(jsx).ir).toEqual(normalizeScene(input).ir);
  expect(JSON.parse(JSON.stringify(normalizeScene(input).ir.children[0]))).toEqual(JSON.parse(JSON.stringify(direct)));
  const svg = renderToSvg(compileToScene(jsx).scene);
  const defaultColor = categoricalColorAt(getDefaultCoreThemeTokens(ThemeMode.Light).palette.categorical, 0);
  expect(svg.match(new RegExp('fill="' + (color ?? defaultColor).replace(/[()]/g, '\\$&') + '"', 'g'))).toHaveLength(4);
  expect(svg).not.toMatch(/<rect\b[^>]* stroke="currentColor"/);
  expect(svg.match(/font-size="14"/g)).toHaveLength(1);
  expect(svg.match(/font-size="12"/g)).toHaveLength(1);
  expect(svg.match(/fill-opacity="0\.12"/g)).toHaveLength(2);
});

it('作者 Scope 不截断父级颜色，嵌套 Block 则拥有自己的颜色', () => {
  const header = (text: string) => vanilla.blockHeader({ prefix: { type: 'node', text } });
  const rendered = compileToScene(
    scene({
      children: [
        vanilla.block({
          color: '#178164',
          children: [{ type: 'scope', children: [header('outer'), vanilla.block({ children: [header('inner')] })] }],
        }),
      ],
    }),
  );
  const svg = renderToSvg(rendered.scene);
  const defaultColor = categoricalColorAt(getDefaultCoreThemeTokens(ThemeMode.Light).palette.categorical, 0);
  for (const color of ['#178164', defaultColor])
    expect(svg.match(new RegExp('fill="' + color.replace(/[()]/g, '\\$&') + '"', 'g'))).toHaveLength(2);
});

it('Block 及其子部件通过 itemKey 透传到 IR key，不读取 React key', () => {
  const jsx = convertReactToInputScene(
    <Block key="rk-block" itemKey="blk-1">
      <BlockHeader key="rk-hdr" itemKey="hdr-1" />
    </Block>,
  );
  const blockNode = normalizeScene(jsx).ir.children[0] as Record<string, unknown>;
  const headerNode = (blockNode.children as Array<Record<string, unknown>>)[0];

  expect(blockNode.key).toBe('blk-1');
  expect(headerNode.key).toBe('hdr-1');
});
