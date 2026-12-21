import {
  createRibbonPathDefinition,
  ribbonPathDefinition,
  RibbonPathSchema,
  RibbonDirectionSchema,
} from '@retikz/extension';
import type { JsonValue } from '@retikz/foundation';
import { expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import { isJsonObject } from '../../../../../../scripts/evals';
import { compileTestResult } from '../../../tests/helpers/compilation';
import { centerline } from '../cases/construction.eval';
import { suite, customCap, customProfile } from '../suite';

it('accepts an equivalent linear width curve, but not one with a different middle width', () => {
  const item = suite.cases.find(entry => entry.id === 'ribbon-taper')!;
  for (const [middle, success] of [
    [5, true],
    [6, false],
  ] as const) {
    const input = centerline({
      width: {
        kind: 'stops',
        stops: [
          { offset: 1, value: 2 },
          { offset: 0.5, value: middle },
          { offset: 0, value: 8 },
        ],
      },
    });
    expect(suite.grade(item, JSON.stringify(input))).toMatchObject({ schemaValid: true, success });
  }
});

it('keeps the runtime-only named-origin restriction visible in the offline audit', () => {
  const item = suite.cases.find(c => c.id === 'ribbon-nested-direction')!;
  const width = { kind: 'fixed', value: 8 };
  // Zod exports the Core polar origin string branch; the recursive refinement
  // forbidding named origins in a ribbon direction has no JSON Schema keyword.
  const contract = toJSONSchema(RibbonDirectionSchema, { io: 'input', reused: 'ref' });
  expect(JSON.stringify(contract)).toContain('"origin"');
  for (const origin of ['port', { origin: 'port', angle: 0, radius: 4 }]) {
    const direction = { origin, angle: 90, radius: 5 };
    const result = RibbonDirectionSchema.safeParse(direction);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some(issue => issue.message.includes('named origin'))).toBe(true);
    expect(suite.grade(item, JSON.stringify(centerline({ width, end: { direction } }))).schemaValid).toBe(false);
  }
});

const task = (id: string) => suite.cases.find(c => c.id === id)!;
const inputFor = (id: string) => RibbonPathSchema.parse(task(id).expected);

it.each(['ribbon-direction', 'ribbon-label-typesetting'])('%s 接受同义单标签，不接受重复、错文案或错层', id => {
  const item = task(id);
  const raw = item.expected;
  if (!isJsonObject(raw) || !isJsonObject(raw.kindOptions)) throw Error(id);
  const label = raw.kindOptions.label;
  if (!isJsonObject(label)) throw Error(id);
  const options = raw.kindOptions;
  const grade = (labels: JsonValue, top = false) =>
    suite.grade(
      item,
      JSON.stringify(
        top
          ? { ...raw, kindOptions: { ...options, label: undefined }, label: labels }
          : { ...raw, kindOptions: { ...options, label: labels } },
      ),
    );
  expect(grade([label]).success).toBe(true);
  expect(grade([label, label]).success).toBe(false);
  expect(grade([{ ...label, text: 'wrong' }]).success).toBe(false);
  expect(grade(label, true).success).toBe(false);
});

it('排版题必须显式记录定位模式，即使省略不改变当前几何', () => {
  const item = task('ribbon-label-typesetting');
  const raw = structuredClone(item.expected);
  if (!isJsonObject(raw) || !isJsonObject(raw.kindOptions) || !isJsonObject(raw.kindOptions.label))
    throw Error(item.id);
  delete raw.kindOptions.label.positionMode;
  expect(suite.grade(item, JSON.stringify(raw))).toMatchObject({ schemaValid: true, success: false });
});

it('保持多标签顺序和显式省略约束', () => {
  const item = task('ribbon-label-defaults');
  const raw = structuredClone(item.expected);
  if (!isJsonObject(raw) || !isJsonObject(raw.kindOptions) || !Array.isArray(raw.kindOptions.label))
    throw Error(item.id);
  raw.kindOptions.label.reverse();
  expect(suite.grade(item, JSON.stringify(raw)).success).toBe(false);
  raw.kindOptions.label.reverse();
  if (!isJsonObject(raw.kindOptions.label[0])) throw Error(item.id);
  raw.kindOptions.label[0].placement = 'outside';
  expect(suite.grade(item, JSON.stringify(raw)).success).toBe(false);
});

it('箭头与标记题只验输入保真，两个位置均不可遗漏', () => {
  const item = task('ribbon-arrow-mark');
  for (const key of ['arrow', 'marks']) {
    const raw = structuredClone(item.expected);
    if (!isJsonObject(raw)) throw Error(item.id);
    delete raw[key];
    expect(suite.grade(item, JSON.stringify(raw))).toMatchObject({ schemaValid: true, success: false });
  }
});

it('注册题通过真实装配，缺少任意注册、名称或参数错误均失败', () => {
  const item = task('ribbon-profile');
  const compile = (profiles = [customProfile], caps = [customCap]) =>
    compileTestResult(
      { type: 'scene', version: 1, children: [inputFor(item.id)] },
      { paths: [createRibbonPathDefinition({ profiles, caps })] },
    );
  // gain=2 产生宽度 8，size=3 将终点从 x=100 延长到 x=103。
  expect(compile().scene.primitives).toMatchObject([
    {
      type: 'path',
      commands: expect.arrayContaining([
        { kind: 'move', to: [0, 4] },
        { kind: 'line', to: [103, -4] },
      ]),
    },
  ]);
  expect(() => compile([])).toThrow(/flow.custom/);
  expect(() => compile(undefined, [])).toThrow(/port.custom/);
  for (const [key, original, replacement] of [
    ['name', 'flow.custom', 'unknown'],
    ['name', 'port.custom', 'unknown'],
    ['gain', 2, 0],
    ['size', 3, 0],
  ] as const) {
    const answer = JSON.stringify(item.expected, (field, value: unknown) =>
      field === key && value === original ? replacement : value,
    );
    expect(suite.grade(item, answer).schemaValid).toBe(false);
  }
});

it('非零终宽的半圆帽有别于平端帽', () => {
  const item = task('ribbon-smooth-stops');
  const path = inputFor(item.id);
  const compile = () =>
    compileTestResult({ type: 'scene', version: 1, children: [path] }, { paths: [ribbonPathDefinition] }).scene
      .primitives;
  const round = compile();
  if (path.kindOptions.mode !== 'centerline') throw Error(item.id);
  path.kindOptions.end.cap = { name: 'butt' };
  expect(compile()).not.toEqual(round);
  expect(suite.grade(item, JSON.stringify(item.expected).replace('"round"', '"butt"'))).toMatchObject({
    schemaValid: true,
    success: false,
  });
});

it('拒绝零方向向量', () => {
  const input = centerline({ width: { kind: 'fixed', value: 8 }, end: { direction: [0, 0] } });
  expect(suite.grade(task('ribbon-nested-direction'), JSON.stringify(input)).schemaValid).toBe(false);
});
