import { expect, it } from 'vitest';
import { literal, strictObject } from 'zod';

import { defineCellFormatter, defineCellPresentation, defineTableStructure, RetikzTableError } from '../../src';
import { presentTable } from '../../src/pipeline/presentation';
import { resolveTableStructure } from '../../src/pipeline/structure';
import { formatDefaultTable } from '../utils/stages';

it.each(['structure', 'formatter', 'presentation'] as const)('%s 保留不可转为字符串的回调异常及阶段上下文', stage => {
  const cause: unknown = Object.create(null);
  const fail = (): never => {
    throw cause;
  };
  const run = () => {
    if (stage === 'structure') {
      const structure = defineTableStructure({
        kind: 'broken',
        schema: strictObject({ kind: literal('broken') }),
        build: fail,
      });
      return resolveTableStructure({ kind: 'broken' }, { structureDefinitions: [structure] });
    }

    const model = resolveTableStructure({
      kind: 'manual',
      rows: [[{ id: 'amount', value: 1, [stage]: { name: 'broken' } }]],
    });
    const optionsSchema = strictObject({});
    if (stage === 'formatter') {
      return formatDefaultTable(model, [defineCellFormatter({ name: 'broken', optionsSchema, format: fail })]);
    }
    return presentTable(formatDefaultTable(model), {
      presentationDefinitions: [defineCellPresentation({ name: 'broken', optionsSchema, present: fail })],
    });
  };

  try {
    run();
    expect.fail('expected a Table provider failure');
  } catch (error) {
    expect(error).toBeInstanceOf(RetikzTableError);
    if (!(error instanceof RetikzTableError)) throw error;
    expect(error.message).toContain(`${stage} "broken"`);
    expect(error.cause).toBe(cause);
  }
});
