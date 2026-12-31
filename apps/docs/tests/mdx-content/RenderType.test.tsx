import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { walk, walkType } from '@/modules/docs/components';
import { RenderType } from '@/modules/docs/components/mdx-content/zod-schema/RenderType';

describe('RenderType', () => {
  it('将数组类型呈现为一个代码标记', () => {
    const markup = renderToStaticMarkup(
      <RenderType
        name="ExampleSchema.transforms"
        repr={{
          kind: 'array',
          element: { kind: 'ref', name: 'TransformSchema', url: '/kernel/components/scope/reference' },
          constraints: [],
        }}
      />,
    );

    expect(markup).toMatch(/bg-muted[^>]*><span[^>]*>TransformSchema<\/span>\[\]<\/span>$/);
    expect(markup.match(/bg-muted/g)).toHaveLength(1);
  });

  it('使用判别字段、字段类型和开放属性渲染对象联合分支', () => {
    const schema = z.union([
      z.strictObject({
        kind: z.literal('sum'),
        field: z.string(),
        as: z.string(),
      }),
      z.looseObject({
        kind: z.string(),
      }),
    ]);

    const markup = renderToStaticMarkup(<RenderType repr={walkType(schema)} name="ExampleSchema.mode" />);

    expect(markup).toContain('kind:');
    expect(markup).toContain('&quot;sum&quot;');
    expect(markup).toContain('field:');
    expect(markup).toContain('string');
    expect(markup).toContain('[key: string]: unknown');
  });

  it('使用显式分隔符呈现交集成员', () => {
    const schema = z.intersection(
      z.strictObject({ kind: z.string() }),
      z.record(z.string(), z.union([z.string(), z.number()])),
    );

    const markup = renderToStaticMarkup(<RenderType repr={walkType(schema)} name="ExampleSchema.mode" />);

    expect(markup).toContain('kind:');
    expect(markup).toContain('&amp;');
  });

  it('呈现带 rest 元素的可变长元组（含基础类型、可空/联合包裹与 Plot 避让策略链）', async () => {
    const numberTupleMarkup = renderToStaticMarkup(
      <RenderType repr={walkType(z.tuple([z.number()], z.number()))} name="Rotate.angles" />,
    );
    expect(numberTupleMarkup.replace(/<[^>]+>/g, '')).toBe('[number, ...number[]]');

    const nullableRestMarkup = renderToStaticMarkup(
      <RenderType repr={walkType(z.tuple([z.number()], z.string().nullable()))} name="Example.nullableRest" />,
    );
    expect(nullableRestMarkup.replace(/<[^>]+>/g, '')).toBe('[number, ...(string|null)[]]');

    const nestedDefaultRestMarkup = renderToStaticMarkup(
      <RenderType
        repr={walkType(z.tuple([z.number()], z.string().nullable().default(null).default(null)))}
        name="Example.nestedDefaultRest"
      />,
    );
    expect(nestedDefaultRestMarkup.replace(/<[^>]+>/g, '')).toBe('[number, ...(string|null)[]]');

    const unionRestMarkup = renderToStaticMarkup(
      <RenderType repr={walkType(z.tuple([z.string()], z.union([z.string(), z.number()])))} name="Example.rest" />,
    );
    expect(unionRestMarkup).toContain('...(');
    expect(unionRestMarkup).toContain(')[]');

    const { AxisTickLabelLayoutSchema } = await import('@retikz/plot');
    const layoutWalk = walk(AxisTickLabelLayoutSchema);
    expect(layoutWalk.kind).toBe('alias');
    if (layoutWalk.kind !== 'alias') throw new Error('expected alias');

    const layoutMarkup = renderToStaticMarkup(<RenderType repr={layoutWalk.type} name="AxisTickLabelLayoutSchema" />);
    expect(layoutMarkup.replace(/<[^>]+>/g, '')).toContain(
      '[AxisTickLabelAvoidStrategySchema, ...AxisTickLabelAvoidStrategySchema[]]',
    );
  });
});
