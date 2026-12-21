import { expect, it } from 'vitest';

import { inspectSchemaEvalCoverage, writeSchemaCoverageReport } from '../../../../../../scripts/evals';
import { lowerPlotWithLineage, resolveCoordinateRegistry } from '../../../src';
import { MARK_REGISTRY } from '../../../src/providers/mark';
import { pairs } from '../cases/authoring.eval';
import { suite } from '../suite';

for (const [a, b] of pairs)
  for (const [item, other] of [
    [a, b],
    [b, a],
  ] as const)
    it(item.id, () => {
      const correct = suite.grade(item, JSON.stringify(item.expected));
      expect(correct.success, correct.diagnostics.join('\n')).toBe(true);
      const spec = suite.schema.parse(item.expected);
      const orders = [
        { day: 1, sales: 20, rank: 2, amount: 12 },
        { day: 2, sales: 35, rank: 1, amount: 24 },
        { day: 3, sales: 60, rank: 2, amount: 36 },
        { day: 4, sales: 50, rank: 1, amount: 48 },
      ];
      const { lineage } = lowerPlotWithLineage(spec, { orders }, { environment: {}, lineage: {} });
      expect(lineage.marks.map(mark => mark.markType)).toEqual(spec.marks.map(mark => mark.type));
      const wrong = suite.grade(item, JSON.stringify(other.expected));
      expect(wrong.schemaValid).toBe(true);
      expect(wrong.success).toBe(false);
      expect(JSON.parse(suite.prompt(item)!.user)).toEqual({ schema: suite.contract, task: item.task });
    });
it('从实际注册表反查图元与坐标覆盖，拒绝重复题号', () => {
  expect(new Set(suite.cases.map(item => item.id)).size).toBe(suite.cases.length);
  const specs = suite.cases.map(item => suite.schema.parse(item.expected));
  expect(new Set(specs.flatMap(spec => spec.marks.map(mark => mark.type)))).toEqual(
    new Set(Object.keys(MARK_REGISTRY)),
  );
  expect(
    new Set(
      specs.flatMap(spec =>
        spec.coordinate ? [spec.coordinate.type] : (spec.composition?.views?.map(view => view.coordinate.type) ?? []),
      ),
    ),
  ).toEqual(new Set(resolveCoordinateRegistry().keys()));
});
it('本地校验拒绝 JSON Schema 无法表达的跨字段冲突和图元错层', () => {
  const item = suite.cases[0];
  for (const invalid of [
    { ...item.expected, composition: { defaultView: 'a', views: [{ id: 'a', coordinate: { type: 'cartesian2D' } }] } },
    {
      ...item.expected,
      scales: [
        { name: 'a', type: 'linear' },
        { name: 'a', type: 'linear' },
      ],
    },
    { ...item.expected, marks: [{ type: 'point', encodings: {}, size: 4 }] },
  ])
    expect(suite.grade(item, JSON.stringify(invalid)).schemaValid).toBe(false);
});
it('导出完整输入的离线断言清单，保留尚未覆盖的分支', () => {
  const report = inspectSchemaEvalCoverage(suite.contract, suite.cases, suite.grade);
  writeSchemaCoverageReport(report, {
    directory: new URL('../../../../../../notes/reports/', import.meta.url),
    name: 'plot-eval-offline',
    title: 'Plot 根配置离线断言覆盖',
    description:
      '聚焦图元、坐标和绑定选择。嵌套样式、扩展和跨字段校验仍有缺口，Zod refinement 由本地判分执行。未采样模型。',
  });
  for (const item of suite.cases)
    expect(report.entries.some(entry => entry.witnesses.some(w => w.caseId === item.id))).toBe(true);
});
