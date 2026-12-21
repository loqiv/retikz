import { toJSONSchema } from 'zod';

import { buildSchemaEvalPrompt, gradeSchemaAnswer } from '../../../../../scripts/evals';
import { PlotSchema } from '../../src';
import { plotCases } from './cases/authoring.eval';
import type { PlotCase } from './cases/authoring.eval';

const contract = toJSONSchema(PlotSchema, { io: 'input', reused: 'ref' });
const grade = (item: PlotCase, answer: string) =>
  gradeSchemaAnswer(item, answer, {
    validate(value) {
      const parsed = PlotSchema.safeParse(value);
      return parsed.success ? [] : parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`);
    },
    project: value => value,
    isDiscriminator: path => /\.(type|kind|mode)$/.test(path),
  });
export const suite = {
  schema: PlotSchema,
  cases: plotCases,
  contract,
  grade,
  prompt: (item: PlotCase) =>
    buildSchemaEvalPrompt(
      contract,
      item,
      '输出单个完整 Plot JSON 节点，使用题目指定的名字和顺序，省略未要求的可选配置。',
    ),
};
