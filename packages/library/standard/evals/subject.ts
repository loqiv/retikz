import { BoxSpacingValueSchema, resolveBoxSpacing } from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';
import { toJSONSchema } from 'zod';
import type { input, ZodType, ZodIssue } from 'zod';

import { isJsonObject, buildSchemaEvalPrompt, gradeSchemaAnswer } from '../../../../scripts/evals';
import type { SchemaEvalCase } from '../../../../scripts/evals';

type Fields = Record<string, JsonValue>;
type Task = SchemaEvalCase<Fields> & { wrong: Fields };

export type SubjectCase<S extends ZodType> = Task & { expected: NoInfer<input<S>> };

// 仅比较题设中统一的盒间距，保留显式分边写法、遗漏项、未知字段和原始 data。
function project(input: JsonValue, reference: JsonValue): JsonValue {
  if (Array.isArray(input) && Array.isArray(reference)) return input.map((value, i) => project(value, reference[i]));
  if (!isJsonObject(input) || !isJsonObject(reference) || reference.type === 'grid') return input;
  const result = { ...input };
  for (const [key, expected] of Object.entries(reference)) {
    if (key === 'data' || !Object.hasOwn(input, key)) continue;
    const value = input[key];
    if (key === 'padding' && typeof expected === 'number' && isJsonObject(value)) {
      const spacing = BoxSpacingValueSchema.safeParse(value);
      // 未给齐的边不能借宿主默认值碰巧等于题设。
      if (
        spacing.success &&
        Object.values(resolveBoxSpacing(spacing.data, expected === 0 ? 1 : 0)).every(side => side === expected)
      )
        result[key] = expected;
    } else if (typeof value === 'object' && value !== null) result[key] = project(value, expected);
  }
  return result;
}

// 联合分支的诊断路径相对各自入口，展开后再核对具体的互斥或约束原因。
function issueMessages(issues: ReadonlyArray<ZodIssue>, parent: Array<PropertyKey> = []): Array<string> {
  return issues.flatMap(issue => {
    const path = [...parent, ...issue.path];
    if (issue.code === 'unrecognized_keys')
      return issue.keys.map(key => [...path, key].join('.') + ': ' + issue.message);
    return issue.code === 'invalid_union'
      ? issue.errors.flatMap(branch => issueMessages(branch, path))
      : [path.join('.') + ': ' + issue.message];
  });
}

/** 题目约束作者写法，直接比较原始输入，不让编译期的默认值掩盖漏写。 */
export function subject<S extends ZodType>(source: S, tasks: Array<SubjectCase<S>>) {
  const schema: ZodType = source;
  const cases: Array<Task> = tasks;
  const contract = toJSONSchema(schema, { io: 'input', reused: 'ref' });
  return {
    schema,
    contract,
    cases,
    prompt: (item: Task) =>
      buildSchemaEvalPrompt(
        contract,
        item,
        '只输出符合完整输入契约的单个 JSON 对象。保留题设指定的表示与顺序，坐标用二元数组，未指定的可选字段省略，不展开默认值。',
      ),
    grade: (item: SchemaEvalCase<Fields>, answer: string) =>
      gradeSchemaAnswer(item, answer, {
        validate: raw => {
          const parsed = schema.safeParse(raw);
          return parsed.success ? [] : issueMessages(parsed.error.issues);
        },
        project,
        exactNumber: path => /^\$\.data(?:\[|\.|$)/.test(path),
        isDiscriminator: path => /\.(namespace|type|kind|route|mode)$/.test(path),
      }),
  };
}

// 只认通过判分的原始赋值路径，不把共享 JSON Schema 的代表路径当成实际输入位置。
export function gradedValuePaths(suite: ReturnType<typeof subject>) {
  return new Set(
    suite.cases.flatMap(item =>
      suite
        .grade(item, JSON.stringify(item.expected))
        .checks.filter(check => check.kind === 'value' && check.passed)
        .map(check => check.path.replace(/\[\d+\]/g, '[*]')),
    ),
  );
}
