import { ribbon } from '@retikz/standard-vanilla/ribbon';
import type { RibbonOptions } from '@retikz/standard-vanilla/ribbon';
import { createRibbon, ribbonDefinition } from '@retikz/standard/ribbon';
import { compileToScene, normalizeScene, scene } from '@retikz/vanilla';
import { expect, it } from 'vitest';

it('流带保留宿主属性、断面、标签和侧边样式，自动注册后与直接 IR 编译等价', () => {
  const options = {
    id: 'flow',
    meta: { row: 7 },
    animations: [
      {
        property: 'opacity',
        duration: 200,
        keyframes: [
          { at: 0, value: 0.5 },
          { at: 1, value: 1 },
        ],
      },
    ],
    start: { position: [0, 0], cap: 'round' },
    end: { position: [200, 0], cap: { kind: 'arrow', length: 16, tip: 'align' } },
    curve: 'line',
    width: 24,
    style: { fill: '#fab123', stroke: '#234567', strokeWidth: 2 },
    strokeSides: 'edges',
    label: [{ text: 'Flow' }, { text: 'Out', position: 'end' }],
  } satisfies RibbonOptions;
  const band = ribbon(options);
  const input = scene([band]);
  const direct = { type: 'scene' as const, version: 1 as const, children: [createRibbon(options)] };

  expect(band.id).toBe(options.id);
  expect(normalizeScene(input).ir).toStrictEqual(direct);
  expect(compileToScene(input).scene).toEqual(
    compileToScene(direct, { compile: { composites: [ribbonDefinition] } }).scene,
  );
});
