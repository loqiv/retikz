import type { JsonValue } from '@retikz/foundation';
import { expect, it } from 'vitest';

import { isJsonObject } from '../../../../scripts/evals';
import { suites } from './suites';

function numbers(
  value: JsonValue,
  visit: (key: string, value: number, set: (next: JsonValue) => void) => void,
  path = '$',
) {
  if (!isJsonObject(value) && !Array.isArray(value)) return;
  for (const [key, child] of Object.entries(value)) {
    const at = Array.isArray(value) ? path + '[' + key + ']' : path + '.' + key;
    if (typeof child === 'number')
      visit(at, child, next => {
        if (Array.isArray(value)) value[Number(key)] = next;
        else value[key] = next;
      });
    else numbers(child, visit, at);
  }
}
it('原始数值精确，统一内距按四边判分', () => {
  const paddingPaths = new Set<string>();
  const sources = new Set<JsonValue>();
  for (const suite of suites)
    for (const item of suite.cases) {
      const answer = structuredClone(item.expected);
      const grade = () => suite.grade(item, JSON.stringify(answer));
      numbers(answer, (path, value, set) => {
        if (path === '$.data' || path.startsWith('$.data[') || path.startsWith('$.data.')) {
          sources.add(item.expected.type);
          set(value + 0.0000005);
          const wrong = grade();
          expect(wrong, path).toMatchObject({ schemaValid: true, success: false });
          expect(wrong.checks).toContainEqual(expect.objectContaining({ kind: 'value', path, passed: false }));
        } else if (path.endsWith('.padding')) {
          set({ default: value });
          if (item.expected.type === 'grid') expect(grade().schemaValid).toBe(false);
          else {
            paddingPaths.add(item.id + path);
            expect(grade().success, item.id + path).toBe(true);
            set({ left: value });
            expect(grade(), item.id + path).toMatchObject({ schemaValid: true, success: false });
            set({ left: value, right: value, top: value, bottom: value });
            expect(grade().success, item.id + path).toBe(true);
            set({ default: value, left: value + 1 });
            expect(grade(), path).toMatchObject({ schemaValid: true, success: false });
          }
        }
        set(value);
      });
    }
  expect(paddingPaths).toContain('surface-clip$.padding');
  expect(paddingPaths).toContain('matrix-axes$.items[0][1].layout.padding');
  expect(sources).toEqual(new Set(['array', 'map', 'matrix', 'chain', 'queue', 'stack']));
});
