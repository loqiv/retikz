import { describe, expect, it } from 'vitest';

import { LinkPresentationSchema } from '../../src/_link';

const minimalLegend = {
  namespace: 'standard',
  type: 'legend',
  content: { kind: 'items', items: [] },
} as const;

describe('Diagram 表示 schema', () => {
  it('解析每个固定槽并保留完整的 Core TextBlock 编写', () => {
    const presentation = LinkPresentationSchema.parse({
      title: {
        text: [
          'Architecture',
          { text: 'Runtime', fill: '#2563eb', opacity: 0.8, font: { size: 18, weight: 600 } },
          {
            segments: [
              { text: 'O(', fill: '#111827', font: { style: 'italic' } },
              { tex: 'n^2', displayMode: false, fill: '#dc2626', opacity: 0.7 },
              { text: ')' },
            ],
          },
        ],
      },
      description: { text: 'A complete renderer-neutral diagram' },
      legend: minimalLegend,
    });

    expect(JSON.parse(JSON.stringify(presentation))).toEqual(presentation);
    expect(presentation.title?.text).toEqual([
      'Architecture',
      { text: 'Runtime', fill: '#2563eb', opacity: 0.8, font: { size: 18, weight: 600 } },
      {
        segments: [
          { text: 'O(', fill: '#111827', font: { style: 'italic' } },
          { tex: 'n^2', displayMode: false, fill: '#dc2626', opacity: 0.7 },
          { text: ')' },
        ],
      },
    ]);
    expect(presentation.legend).toMatchObject({ namespace: 'standard', type: 'legend' });
  });

  it('接受编写的空白而不修剪它', () => {
    expect(LinkPresentationSchema.parse({ title: { text: '   ' } }).title?.text).toBe('   ');
    expect(
      LinkPresentationSchema.parse({ description: { text: [{ segments: [{ tex: '  ' }] }] } }).description?.text,
    ).toEqual([{ segments: [{ tex: '  ' }] }]);
  });

  it('保留有效的空 Core TextBlock 编写', () => {
    expect(LinkPresentationSchema.parse({ title: { text: '' } }).title?.text).toBe('');
    expect(LinkPresentationSchema.parse({ title: { text: [''] } }).title?.text).toEqual(['']);
    expect(LinkPresentationSchema.parse({ title: { text: [{ text: '' }] } }).title?.text).toEqual([{ text: '' }]);
    expect(
      LinkPresentationSchema.parse({ title: { text: [{ segments: [{ text: '' }, { tex: '' }] }] } }).title?.text,
    ).toEqual([{ segments: [{ text: '' }, { tex: '' }] }]);
  });

  it('接受空展示区对象并拒绝未知字段', () => {
    expect(LinkPresentationSchema.parse({})).toEqual({});
    expect(() => LinkPresentationSchema.parse({ unknown: true })).toThrow();
  });
});
