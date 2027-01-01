import * as extension from '@retikz/extension';
import type { JsonValue } from '@retikz/foundation';
import { expect, it } from 'vitest';
import { ZodType, toJSONSchema } from 'zod';

import type { SchemaCoverageReport } from '../../../../scripts/evals';
import { inspectSchemaEvalCoverage, isJsonObject } from '../../../../scripts/evals';
import { inheritedEvidence } from './inherited-evidence';
import { markSuites, suites } from './suites';

for (const suite of suites) {
  for (const item of suite.cases) {
    it(item.id, () => {
      const prompt = suite.prompt(item);
      expect(JSON.parse(prompt!.user)).toEqual({ schema: suite.contract, task: item.task });
      expect(suite.grade(item, JSON.stringify(item.expected))).toMatchObject({ success: true, diagnostics: [] });
      const contrast = item.counterexample?.expected ?? suite.cases.find(other => other.id !== item.id)!.expected;
      expect(suite.grade(item, JSON.stringify(contrast))).toMatchObject({ schemaValid: true, success: false });
    });
  }
}
it('requires distinct stable ids', () => {
  const ids = suites.flatMap(s => s.cases.map(c => c.id));
  expect(new Set(ids).size).toBe(ids.length);
});

const bindings = [
  [extension.oplusMarkDefinition, extension.OplusMarkParamsSchema],
  [extension.otimesMarkDefinition, extension.OtimesMarkParamsSchema],
  [extension.asteriskMarkDefinition, extension.AsteriskMarkParamsSchema],
  [extension.ticksMarkDefinition, extension.TicksMarkParamsSchema],
  [extension.chevronsMarkDefinition, extension.ChevronsMarkParamsSchema],
  [extension.halfCircleMarkDefinition, extension.HalfCircleMarkParamsSchema],
  [extension.breakMarkDefinition, extension.BreakMarkParamsSchema],
] as const;
// MarkDefinition 不公开 paramsSchema，专有参数由对应 emit 在消费时解析。
it('将七组参数题交给实际注册的 Mark 消费', () => {
  expect(new Set(bindings.map(([, schema]) => schema))).toEqual(new Set(markSuites.map(s => s.schema)));
  for (const definition of extension.extensionMarkDefinitions) {
    const context = { stroke: 'black', fill: 'red', strokeWidth: 1, round: (n: number) => n };
    expect(() => [...definition.emit({ ...context, params: { unknownField: 1 } })], definition.name).toThrow(
      extension.RetikzExtensionError,
    );
    if (!bindings.some(([owner]) => owner === definition))
      expect([...definition.emit({ ...context, params: {} })].length, definition.name).toBeGreaterThan(0);
  }
  for (const [definition, schema] of bindings) {
    expect(extension.extensionMarkDefinitions).toContain(definition);
    const suite = markSuites.find(s => s.schema === schema)!;
    for (const item of suite.cases) {
      const params = item.expected;
      if (!isJsonObject(params)) throw Error(item.id);
      const emitted = [...definition.emit({ params, stroke: 'black', fill: 'red', strokeWidth: 1, round: n => n })];
      expect(emitted.length, item.id).toBeGreaterThan(0);
    }
  }
});

// Every nested subject is tied to a concrete, scored path of the complete input.
// Wildcards select ordered array members; an object's branch must parse before it counts.
const nested: Record<string, Array<string>> = {
  PathClipCommandSchema: ['params.commands.*'],
};
function select(value: JsonValue, path: Array<string>, prefix = '$'): Array<{ value: JsonValue; prefix: string }> {
  if (!path.length) return [{ value, prefix }];
  const [key, ...rest] = path;
  if (key === '*') return Array.isArray(value) ? value.flatMap((v, i) => select(v, rest, prefix + '[' + i + ']')) : [];
  return isJsonObject(value) && Object.hasOwn(value, key) ? select(value[key], rest, prefix + '.' + key) : [];
}
it('matches public schemas and registered parameter contracts to executable evidence', () => {
  const direct = new Set<ZodType>(suites.map(s => s.schema));
  const eligible = new Set<ZodType>([
    ...extension.extensionClipDefinitions.map(d => d.schema),
    ...extension.extensionBoundaryDefinitions.map(d => d.paramsSchema),
    ...bindings.map(([, schema]) => schema),
    ...extension.extensionShapeDefinitions.map(d => d.paramsSchema),
  ]);
  for (const suite of suites) expect(eligible.has(suite.schema), suite.cases[0].id).toBe(true);
  expect(direct.size).toBe(suites.length);
  const definitions = new Set<unknown>([
    ...extension.extensionShapeDefinitions,
    ...extension.extensionClipDefinitions,
    ...extension.extensionArrowDefinitions,
    ...extension.extensionBoundaryDefinitions,
    ...extension.extensionPatternDefinitions,
    ...extension.extensionMarkDefinitions,
  ]);
  const exported = Object.entries(extension).filter(
    ([name, value]) => name.endsWith('Definition') && typeof value === 'object',
  );
  const published = new Set<unknown>(exported.map(([, value]) => value));
  for (const [name, definition] of exported) expect(definitions.has(definition), name).toBe(true);
  for (const definition of definitions) expect(published.has(definition)).toBe(true);
  for (const d of [...extension.extensionBoundaryDefinitions, ...extension.extensionShapeDefinitions])
    expect(direct.has(d.paramsSchema), d.name).toBe(true);
  for (const d of extension.extensionClipDefinitions) expect(direct.has(d.schema), d.kind).toBe(true);
  const evidence = inheritedEvidence();
  const slices: Array<{ name: string; schema: ZodType; report: SchemaCoverageReport }> = [];
  for (const [name, schema] of Object.entries(extension)) {
    if (!(schema instanceof ZodType) || direct.has(schema)) continue;
    const paths = nested[name];
    expect(paths, name).toBeDefined();
    const owner = suites.find(s => s.schema === extension.PathClipSchema)!;
    const samples = owner.cases.flatMap(item => {
      const score = owner.grade(item, JSON.stringify(item.expected));
      expect(score.success, item.id).toBe(true);
      return paths
        .flatMap(path => select(item.expected, path.split('.')))
        .filter(({ value }) => schema.safeParse(value).success)
        .map(({ value, prefix }) => {
          const checks = score.checks
            .filter(c => c.path === prefix || c.path.startsWith(prefix + '.') || c.path.startsWith(prefix + '['))
            .map(c => ({ ...c, path: '$' + c.path.slice(prefix.length) }));
          return { id: item.id + '@' + prefix, task: item.task, expected: value, score: { ...score, checks } };
        })
        .filter(sample => sample.score.checks.some(c => c.kind === 'value' && c.passed));
    });
    expect(samples.length, name).toBeGreaterThan(0);
    const contract = toJSONSchema(schema, { io: 'input', reused: 'ref' });
    const scores = new Map(samples.map(sample => [sample.id, sample.score]));
    const report = inspectSchemaEvalCoverage(contract, samples, item => scores.get(item.id)!);
    evidence.index(schema, report);
    slices.push({ name, schema, report });
  }
  expect(new Set(slices.map(slice => slice.name))).toEqual(new Set(Object.keys(nested)));
  for (const { name, schema, report } of slices) {
    evidence.link(schema, report);
    expect(
      report.entries.filter(e => e.status === 'gap').map(e => e.path + ' ' + e.pointer),
      name,
    ).toEqual([]);
  }
});

const { link: shareInherited } = inheritedEvidence();
for (const suite of suites) {
  it(suite.cases[0].id + ' — every property and union branch is scored', () => {
    const report = inspectSchemaEvalCoverage(suite.contract, suite.cases, suite.grade);
    if (suite.schema === extension.CompoundClipSchema) shareInherited(suite.schema, report);
    expect(report.entries.filter(e => e.status === 'gap').map(e => e.path + ' ' + e.kind + ' ' + e.pointer)).toEqual(
      [],
    );
  });
}
