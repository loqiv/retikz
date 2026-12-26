import { expect, it } from 'vitest';
import { literal, number, strictObject, ZodError } from 'zod';

import {
  defineCellFormatter,
  defineCellPresentation,
  defineCellVisualScale,
  defineTableStructure,
  RetikzTableError,
  RetikzTableErrorCode,
} from '../../src';
import { presentTable } from '../../src/pipeline/presentation';
import { resolveTableCellPlans } from '../../src/pipeline/rule';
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

it('视觉编码比例尺 optionsSchema 校验失败时包装为 RetikzTableError 并保留 encodings[i].scale.options 路径', () => {
  const customScale = defineCellVisualScale({
    name: 'strict-band',
    optionsSchema: strictObject({
      steps: number().int().positive(),
    }),
    resolve: () => ({
      of: () => '#111111',
      legendForm: 'swatch',
      domain: [1],
      range: ['#111111'],
    }),
  });
  const model = resolveTableStructure({
    kind: 'manual',
    rows: [[{ id: 'v', value: 10 }]],
  });

  let caught: unknown;
  try {
    resolveTableCellPlans(model, {
      scaleContext: {
        categoricalColors: ['#111111'],
        sequentialColors: ['#ffffff', '#000000'],
      },
      visualScaleDefinitions: [customScale],
      encodings: [
        {
          id: 'enc-0',
          selector: { locations: ['body'] },
          channel: 'backgroundFill',
          scale: { name: 'strict-band', options: { steps: -2 } },
        },
      ],
    });
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(RetikzTableError);
  const typed = caught as RetikzTableError;
  expect(typed.code).toBe(RetikzTableErrorCode.EncodingInvalid);
  expect(typed.cause).toBeInstanceOf(ZodError);
  expect(typed.details.providerKey).toBe('strict-band');
  expect(typed.details.path).toEqual(['encodings', 0, 'scale', 'options', 'steps']);
  expect(typed.details.issues?.[0]?.path).toEqual(['encodings', 0, 'scale', 'options', 'steps']);
});
