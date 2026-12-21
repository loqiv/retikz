import { ArraySchema } from '@retikz/standard/collection';
import { expect, it } from 'vitest';

import { isJsonObject } from '../../../../../../scripts/evals';
import { gradedValuePaths } from '../../subject';
import { arraySuite } from '../suite';

// JSON Schema 的同源引用可能指向 defaultCell，须在两个作者位置分别核对。
it('默认格与单格局部尺寸、圆角须有独立赋值证据', () => {
  const fields = Object.keys(ArraySchema.options[0].shape.defaultCell.unwrap().shape.layout.unwrap().shape);
  const paths = gradedValuePaths(arraySuite);
  for (const prefix of ['$.defaultCell', '$.items[*]']) {
    for (const key of fields) expect(paths).toContain(prefix + '.layout.' + key);
    expect(paths).toContain(prefix + '.style.cornerRadius');
  }
  const item = arraySuite.cases.find(candidate => candidate.id === 'array-local')!;
  const { items } = structuredClone(item.expected);
  const cell = Array.isArray(items) ? items[1] : undefined;
  if (!isJsonObject(cell) || !isJsonObject(cell.layout) || !isJsonObject(cell.style)) throw Error(item.id);
  expect(cell.layout.width, '$.items[1].layout.width').toBe(22);
  delete cell.layout.width;
  cell.style.cornerRadius = 6;
  const wrong = arraySuite.grade(item, JSON.stringify({ ...item.expected, items }));
  expect(wrong).toMatchObject({ schemaValid: true, success: false });
  for (const path of ['$.items[1].layout.width', '$.items[1].style.cornerRadius'])
    expect(wrong.checks).toContainEqual(expect.objectContaining({ path, kind: 'value', passed: false }));
});
