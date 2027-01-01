import { CURRENT_IR_VERSION, resolveCoreProviderDependencies, RetikzCoreErrorCode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { PlotDefinitions, PlotImplementations, PlotLowerOptions } from '../../src/pipeline';
import { createPlotProviderContribution } from '../../src/pipeline';
import { compileTestResult } from '../helpers/compilation';

describe('Plot Provider Contribution 稳定面', () => {
  it('复用同名行数组，拒绝不同引用覆盖同名数据集', () => {
    const rows = [{ value: 1 }];
    const first = createPlotProviderContribution({ sales: rows });
    const shared = createPlotProviderContribution({ sales: rows });
    const conflict = createPlotProviderContribution({ sales: [...rows] });

    expect(
      resolveCoreProviderDependencies({ contributions: [first, shared] }).composites?.map(item => item.type),
    ).toEqual(['track', 'legend', 'plot']);
    expect(() => resolveCoreProviderDependencies({ contributions: [first, conflict] })).toThrow(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Provider,
        cause: expect.objectContaining({ message: expect.stringMatching(/sales.*conflicts by identity/) }),
      }),
    );
  });

  it.each([
    { widths: [137], expectedWidth: 137 },
    { widths: [137, 137], expectedWidth: 137 },
    { widths: [137, 210], expectedWidth: 480 },
  ])('仅保留所有提供者一致的固有尺寸，宽度为 $widths', ({ widths, expectedWidth }) => {
    const contributions = widths.map(width => createPlotProviderContribution({}, { layout: { width, height: 89 } }));
    const plot = resolveCoreProviderDependencies({ contributions }).composites?.find(item => item.type === 'plot');
    if (!plot?.layout) throw new Error('missing plot layout');
    expect(
      Reflect.apply(plot.layout, plot, [
        {},
        { kind: 'contribution', axis: 'both', proposal: { x: { kind: 'intrinsic' }, y: { kind: 'intrinsic' } } },
        {},
      ]),
    ).toMatchObject({ contribution: { width: expectedWidth, height: 89 } });
  });

  it('合并不同分组对象中的相同共享字段，允许各 Plot 使用不同尺寸', () => {
    const channels: PlotDefinitions['channels'] = [];
    const dataTransforms: PlotImplementations['dataTransforms'] = [];
    const contributions = [200, 400].map(width =>
      createPlotProviderContribution(
        {},
        {
          layout: { width, height: width / 2, fontSize: 12 },
          definitions: { channels },
          implementations: { dataTransforms },
        },
      ),
    );

    const definitions = resolveCoreProviderDependencies({ contributions });
    expect(() =>
      compileTestResult({ version: CURRENT_IR_VERSION, type: 'scene', children: [] }, definitions),
    ).not.toThrow();
  });

  it.each<[PlotLowerOptions, PlotLowerOptions, string]>([
    [{ layout: { fontSize: 12 } }, { layout: { fontSize: 16 } }, 'layout.fontSize'],
    [{ definitions: { channels: [] } }, { definitions: { channels: [] } }, 'definitions.channels'],
    [
      { implementations: { dataTransforms: [] } },
      { implementations: { dataTransforms: [] } },
      'implementations.dataTransforms',
    ],
  ])('拒绝冲突的共享字段：%j / %j', (first, second, field) => {
    expect(() =>
      resolveCoreProviderDependencies({
        contributions: [createPlotProviderContribution({}, first), createPlotProviderContribution({}, second)],
      }),
    ).toThrow(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Provider,
        cause: expect.objectContaining({ message: expect.stringContaining(field) }),
      }),
    );
  });

  it('以 Plot 为唯一根依赖，解析所需的形状、轨道布局与图例', () => {
    const contribution = createPlotProviderContribution({});
    expect(contribution.roots).toEqual([{ capability: 'composite', namespace: 'plot', type: 'plot' }]);

    const definitions = resolveCoreProviderDependencies({ contributions: [contribution] });
    expect(definitions.shapes?.map(shape => shape.name)).toEqual(['sector', 'contour']);
    expect(definitions.composites?.map(item => item.type)).toEqual(['track', 'legend', 'plot']);
  });
});
