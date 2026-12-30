import { resolveCoreProviderDependencies } from '@retikz/core';
import {
  createLegend,
  LegendContentKind,
  legendDefinition,
  legendProvider,
  legendProviderContribution,
} from '@retikz/standard/presentation';
import { embed, compileToScene, normalizeScene, renderToSvg, scene } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import type { LegendOptions } from '../../src/presentation';
import { legend, legendInputEmbedAdapter } from '../../src/presentation';

const input = {
  id: 'authored-legend',
  meta: { source: 'vanilla' },
  title: { type: 'node', position: [0, 0], text: 'Status' },
  contentAlign: 'end',
  content: {
    kind: LegendContentKind.Items,
    items: [
      {
        key: 'active',
        sample: { type: 'node', position: [0, 0], text: 'A' },
        label: { type: 'node', position: [0, 0], text: 'Active' },
      },
    ],
  },
} satisfies LegendOptions;

describe('图例（）', () => {
  it('按每个 Legend 源槽位转交借用的实例输入，不写入 IR', () => {
    const sample = { key: 'sample input' };
    const label = { key: 'label input' };
    const child = (runtimeInput: object) =>
      embed({
        props: runtimeInput,
        adapter: {
          kind: 'probe',
          lower: () => ({
            node: createLegend({ content: { kind: 'items', items: [] } }),
            providerDependencies: { roots: [], providers: [] },
            runtimeInputs: [{ path: [], input: runtimeInput }],
          }),
        },
      });
    const normalized = normalizeScene(
      scene({
        children: [
          legend({ content: { kind: 'items', items: [{ key: 'pair', sample: child(sample), label: child(label) }] } }),
        ],
      }),
    );
    expect(normalized.runtimeInputs).toEqual([
      { path: ['children', 0, 'content', 'items', 0, 'sample'], input: sample },
      { path: ['children', 0, 'content', 'items', 0, 'label'], input: label },
    ]);
    expect(normalized.runtimeInputs?.[0].input).toBe(sample);
    expect(JSON.stringify(normalized.ir)).not.toContain('sample input');
  });

  it('创建一个稳定的嵌入，其适配器下沉到规范的 Legend IR', () => {
    const legendEmbed = legend(input);
    const normalized = normalizeScene(scene({ children: [legendEmbed] }));

    expect(legendEmbed).toMatchObject({ type: 'embed', adapter: { kind: 'standard.legend' }, id: 'authored-legend' });
    expect(normalized.ir.children[0]).toEqual(createLegend(input));
    expect(normalized.ir.children[0]).toMatchObject({ contentAlign: 'end' });
    expect(normalized.contributions[0]).toEqual(legendProviderContribution);
  });

  it('在相同的编译环境中渲染与直接规范 IR 相同的 SVG', () => {
    const legendEmbed = legend(input);
    const normalized = normalizeScene(scene({ children: [legendEmbed] }));
    const direct = normalized.ir.children[0];
    const directCompile = resolveCoreProviderDependencies({ contributions: [legendProviderContribution] });
    const directOutput = renderToSvg(
      compileToScene({ type: 'scene', version: 1, children: [direct] }, { compile: directCompile }).scene,
    );
    const vanillaOutput = renderToSvg(compileToScene(scene({ children: [legendEmbed] })).scene);

    expect(legendProvider.makeDefinition([])).toBe(legendDefinition);
    expect(vanillaOutput).toBe(directOutput);
  });

  it('允许省略条目与刻度 key 并在报错文案中回退为索引标识', () => {
    const keylessItems = legend({
      content: {
        kind: LegendContentKind.Items,
        items: [{ sample: { type: 'node', position: [0, 0], text: 'A' } }],
      },
    });
    const normalizedItems = normalizeScene(scene({ children: [keylessItems] }));
    expect(normalizedItems.ir.children[0]).toEqual(
      createLegend({
        content: {
          kind: LegendContentKind.Items,
          items: [{ sample: { type: 'node', position: [0, 0], text: 'A' } }],
        },
      }),
    );

    const keylessRamp = legend({
      content: {
        kind: LegendContentKind.Ramp,
        sample: { type: 'node', position: [0, 0], text: 'R' },
        ticks: [{ offset: 0, label: { type: 'node', position: [0, 0], text: 'Low' } }, { offset: 1 }],
      },
    });
    const normalizedRamp = normalizeScene(scene({ children: [keylessRamp] }));
    expect(normalizedRamp.ir.children[0]).toEqual(
      createLegend({
        content: {
          kind: LegendContentKind.Ramp,
          sample: { type: 'node', position: [0, 0], text: 'R' },
          ticks: [{ offset: 0, label: { type: 'node', position: [0, 0], text: 'Low' } }, { offset: 1 }],
        },
      }),
    );

    const emptyNormalize = () => ({
      children: [],
      providerDependencies: { roots: [], providers: [] },
      authoringSites: [],
    });
    expect(() =>
      legendInputEmbedAdapter.lower(
        {
          content: {
            kind: LegendContentKind.Items,
            items: [{ sample: { type: 'node', position: [0, 0], text: 'A' } }],
          },
        },
        { id: 'legend', kind: 'standard.legend', identityPath: ['legend'], normalizeChildren: emptyNormalize },
      ),
    ).toThrow(/Standard Legend item #0 sample/);
    expect(() =>
      legendInputEmbedAdapter.lower(
        {
          content: {
            kind: LegendContentKind.Ramp,
            sample: { type: 'node', position: [0, 0], text: 'R' },
            ticks: [{ offset: 0, label: { type: 'node', position: [0, 0], text: 'Low' } }],
          },
        },
        {
          id: 'legend',
          kind: 'standard.legend',
          identityPath: ['legend'],
          normalizeChildren: children => ({
            children:
              children.length === 1 && (children[0] as { text?: string }).text === 'R' ? [children[0] as never] : [],
            providerDependencies: { roots: [], providers: [] },
            authoringSites: [],
          }),
        },
      ),
    ).toThrow(/Standard Legend tick #0 label/);
  });

  it('允许在 title、items[].label 与 ticks[].label 中直接传入字符串并保留在 IR 中', () => {
    const titleOnly = normalizeScene(
      scene({
        children: [legend({ title: 'Empty', content: { kind: LegendContentKind.Items, items: [] } })],
      }),
    );
    expect(titleOnly.ir.children[0]).toEqual(
      createLegend({ title: 'Empty', content: { kind: LegendContentKind.Items, items: [] } }),
    );

    const itemsLegend = normalizeScene(
      scene({
        children: [
          legend({
            title: 'Status',
            content: {
              kind: LegendContentKind.Items,
              items: [{ sample: { type: 'node', position: [0, 0], text: '●' }, label: 'Active' }],
            },
          }),
        ],
      }),
    );
    expect(itemsLegend.ir.children[0]).toEqual(
      createLegend({
        title: 'Status',
        content: {
          kind: LegendContentKind.Items,
          items: [{ sample: { type: 'node', position: [0, 0], text: '●' }, label: 'Active' }],
        },
      }),
    );

    const rampLegend = normalizeScene(
      scene({
        children: [
          legend({
            title: 'Intensity',
            content: {
              kind: LegendContentKind.Ramp,
              sample: { type: 'node', position: [0, 0], text: 'R' },
              ticks: [
                { offset: 0, label: 'Low' },
                { offset: 1, label: 'High' },
              ],
            },
          }),
        ],
      }),
    );
    expect(rampLegend.ir.children[0]).toEqual(
      createLegend({
        title: 'Intensity',
        content: {
          kind: LegendContentKind.Ramp,
          sample: { type: 'node', position: [0, 0], text: 'R' },
          ticks: [
            { offset: 0, label: 'Low' },
            { offset: 1, label: 'High' },
          ],
        },
      }),
    );
  });
});
