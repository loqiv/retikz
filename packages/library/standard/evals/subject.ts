import type { JsonValue } from '@retikz/foundation';
import { toJSONSchema } from 'zod';
import type { input, ZodType } from 'zod';

import { buildSchemaEvalPrompt, gradeSchemaAnswer } from '../../../../scripts/evals';
import type { SchemaEvalCase } from '../../../../scripts/evals';

type Fields = Record<string, JsonValue>;
type Task = SchemaEvalCase<Fields> & { wrong: Fields };

/** 题目约束作者写法，直接比较原始输入，不让编译期的默认值掩盖漏写。 */
export function subject<S extends ZodType>(source: S, tasks: Array<Task & { expected: NoInfer<input<S>> }>) {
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
          return parsed.success ? [] : parsed.error.issues.map(i => i.path.join('.') + ': ' + i.message);
        },
        project: raw => raw,
        isDiscriminator: path => /\.(namespace|type|kind|route|mode)$/.test(path),
      }),
  };
}
