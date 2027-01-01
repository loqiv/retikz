import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import { createLayoutProbeRecoverableError, defineComposite, RetikzCoreError, RetikzCoreErrorCode } from '@retikz/core';
import { SceneReconciler } from '@retikz/reconciler';
import { StandardBlockType } from '@retikz/standard/block';
import { StandardCollectionType } from '@retikz/standard/collection';
import { StandardPresentationType } from '@retikz/standard/presentation';
import { StandardRibbonType } from '@retikz/standard/ribbon';
import { StandardShapeType } from '@retikz/standard/shape';
import { assert, expect, onTestFinished, test, vi } from 'vitest';

import { selectSchema } from '../src/core/schema-query.js';
import {
  describeSchema,
  isRetikzCliError,
  prepareDiagram,
  renderPng,
  renderPrepared,
  renderSvg,
  RetikzCliError,
  RetikzCliErrorCode,
} from '../src/index.js';
import { run } from '../src/run.js';

const fixture = fileURLToPath(new URL('./fixtures/kernel.json', import.meta.url));
const json = await readFile(fixture, 'utf8');
const ir = JSON.parse(json);

const cli = async (args: Array<string>, status = 0, input?: string) => {
  let stdout = '';
  // Mock-isolated tests can reset the module graph; use the command and its errors from the same graph.
  const { run: runCommand } = await import('../src/run.js');
  const code = await runCommand([...args, '--json'], {
    stdin: Readable.from(input ? [input] : []),
    stdout: text => {
      stdout += text;
    },
    stderr: assert.fail,
  });
  expect(code, stdout.slice(0, 500)).toBe(status);
  const receipt = JSON.parse(stdout);
  assert.strictEqual(receipt.receiptVersion, 1);
  assert.strictEqual(receipt.ok, status === 0);
  return receipt;
};

test('doctor advertises delivered formats and CLI version; schema uses resolvable recursive references', async () => {
  const doctor = (await cli(['doctor'])).data;
  expect(doctor.png).toBe(doctor.nativeCanvas);
  assert.deepEqual(doctor.formats, doctor.png ? ['svg', 'png'] : ['svg']);
  const canvas = await import('@napi-rs/canvas').catch(() => undefined);
  assert.strictEqual(doctor.measurer, canvas ? 'canvas' : 'fallback');
  assert.strictEqual(prepareDiagram(ir).measurer, doctor.measurer);
  expect(doctor.versions['@retikz/cli']).toMatch(/^\d+\.\d+\.\d+/);
  expect(doctor.versions['@retikz/render']).toMatch(/^\d+\.\d+\.\d+/);
  expect((await cli(['schema'])).data.packages.map((pkg: { name: string }) => pkg.name)).toEqual(doctor.packages);
  const catalog = (await cli(['schema', 'core'])).data;
  expect(catalog.version).toBe(doctor.versions['@retikz/core']);
  expect(catalog.schemas.map((entry: { name: string }) => entry.name)).toEqual([
    'coordinate',
    'node',
    'path',
    'scene',
    'scope',
  ]);
  for (const { name, description } of catalog.schemas) {
    const detail = (await cli(['schema', 'core', name])).data;
    expect(detail.description).toBe(description);
    const branches = detail.schema.anyOf ?? [detail.schema];
    for (const branch of branches) {
      const resolved = branch.$ref ? detail.schema.$defs[branch.$ref.split('/').at(-1)] : branch;
      const type = resolved.properties.type;
      const definition = type.$ref ? detail.schema.$defs[type.$ref.split('/').at(-1)] : type;
      expect(definition.const ?? definition.enum?.[0]).toBe(name);
    }
  }
  expect(doctor.packages).toEqual(['core', 'extension', 'layout', 'standard']);

  const { schema } = await describeSchema('core', 'scene', { depth: 0 });
  const sceneProperties = schema.properties as Record<string, unknown>;
  const sceneDefs = schema.$defs as Record<string, unknown>;
  assert.ok(sceneProperties.children);
  assert.ok(Object.keys(sceneDefs).length);
  const refs = [...JSON.stringify(schema).matchAll(/"\$ref":"([^"]+)"/g)];
  assert.ok(refs.length > 0);
  for (const [, ref] of refs) {
    assert.ok(ref.startsWith('#'));
    assert.ok(
      ref
        .slice(1)
        .split('/')
        .slice(1)
        .reduce<unknown>((obj, key) => (obj as Record<string, unknown>)[key], schema),
    );
  }
  expect((await cli(['schema', 'core', 'scene', '--depth', '0'], 2)).errors[0]).toMatchObject({
    code: 'ARGUMENT',
    message: expect.stringContaining('32,000'),
  });

  expect((await cli(['schema', 'flow'], 2)).errors[0].code).toBe('UNKNOWN_PACKAGE');
  for (const name of ['nodes', 'Node', 'toString', '../node']) {
    const unknownSchema = await cli(['schema', 'core', name], 2);
    expect(unknownSchema.errors[0].code).toBe('UNKNOWN_SCHEMA');
    expect(unknownSchema.errors[0].message).toContain('@retikz/core');
  }
  await cli(['schema', 'toString'], 2);
});

test('extension catalog resolves public parameter schemas and renders the packaged examples', async () => {
  const catalog = (await cli(['schema', 'extension'])).data;
  expect(catalog.version).toBe((await cli(['doctor'])).data.versions['@retikz/extension']);
  const names = catalog.schemas.map(({ name }: { name: string }) => name);
  expect(names).toEqual(expect.arrayContaining(['star-shape', 'sidePorts-boundary', 'ticks-mark', 'compound-clip']));
  const batch = await describeSchema('extension', names);
  expect(batch.schemas).toHaveLength(names.length);
  expect((await cli(['schema', 'extension', 'star-shape', '--path', 'points'])).data.schema.minimum).toBe(3);

  const examples = new URL('../../../library/extension/skills/retikz-extension/examples/', import.meta.url);
  const directory = await mkdtemp(join(tmpdir(), 'retikz-extension-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  for (const [name, markers] of [
    ['connections', ['Store', 'Queue']],
    ['windows', ['<pattern', '<clipPath', '@keyframes']],
  ] as const) {
    const source = fileURLToPath(new URL(name + '.json', examples));
    const target = join(directory, name + '.svg');
    expect((await cli(['validate', source])).warnings).toEqual([]);
    expect((await cli(['render', source, '-o', target])).warnings).toEqual([]);
    const content = await readFile(target, 'utf8');
    for (const marker of markers) expect(content).toContain(marker);
  }
});

test('extension provider schema and geometry errors are invalid input', async () => {
  const children = [
    { type: 'step', kind: 'move', to: [0, 0] },
    { type: 'step', kind: 'line', to: [80, 0] },
  ];
  const path = { type: 'path', children };
  for (const [child, code] of [
    [{ type: 'node', shape: 'star' }, 'IR_TYPE'],
    [{ type: 'node', boundary: { type: 'sidePorts', params: { count: 17 } } }, 'IR_SCHEMA'],
    [{ type: 'scope', clip: { kind: 'circle', params: {} }, children: [] }, 'IR_TYPE'],
    [{ ...path, marks: [{ shape: 'ticks', position: 0.5, params: { count: 4 } }] }, 'IR_SCHEMA'],
    [
      {
        type: 'node',
        shape: { type: 'trapezoid', params: { shortSideRatio: Number.MIN_VALUE } },
        layout: { padding: 10 },
      },
      'EXTENSION_GEOMETRY_INVALID',
    ],
  ] as const) {
    const receipt = await cli(['validate', '-'], 3, JSON.stringify({ type: 'scene', version: 1, children: [child] }));
    expect(receipt.errors[0].code).toBe(code);
  }
});

test('standard catalog resolves all five subpaths and its examples compile with shared dependencies', async () => {
  const catalog = (await cli(['schema', 'standard'])).data;
  expect(catalog.version).toBe((await cli(['doctor'])).data.versions['@retikz/standard']);
  const names = catalog.schemas.map(({ name }: { name: string }) => name);
  const expected = [
    StandardShapeType,
    StandardRibbonType,
    StandardPresentationType,
    StandardCollectionType,
    StandardBlockType,
  ].flatMap(types => Object.values(types));
  expect([...names].sort()).toEqual(expected.sort());
  const batch = await describeSchema('standard', names);
  expect(batch.schemas.map(item => item.name)).toEqual(names);
  expect((await cli(['schema', 'standard', 'tree', '--path', 'layout.levelGap'])).data.schema.default).toBe(32);
  const examples = new URL('../../../library/standard/skills/retikz-standard/examples/', import.meta.url);
  const directory = await mkdtemp(join(tmpdir(), 'retikz-standard-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  for (const [name, markers] of [
    ['outlines', ['<path']],
    ['guides', ['Station', '<path']],
    ['collections', ['Parse', 'OUT']],
    ['cards', ['Sensor', 'sample']],
  ] as const) {
    const source = fileURLToPath(new URL(name + '.json', examples));
    const target = join(directory, name + '.svg');
    expect((await cli(['validate', source])).warnings).toEqual([]);
    expect((await cli(['render', source, '-o', target])).warnings).toEqual([]);
    const content = await readFile(target, 'utf8');
    for (const marker of markers) expect(content).toContain(marker);
  }
});

test('standard ribbon validates and renders with the built-in definitions', async () => {
  const scene = {
    type: 'scene',
    version: 1,
    children: [
      {
        namespace: 'standard',
        type: 'ribbon',
        start: [0, 0],
        end: [120, 0],
        label: { text: 'Flow' },
      },
    ],
  };
  expect((await cli(['validate', '-'], 0, JSON.stringify(scene))).warnings).toEqual([]);
  const svg = renderSvg(scene);
  expect(svg).toContain('<path');
  expect(svg).toContain('Flow');
});

test('ribbon geometry errors identify the authored field and scene occurrence', async () => {
  const ribbon = {
    namespace: 'standard',
    type: 'ribbon',
    start: [0, 0],
    end: [100, 0],
  };
  const invalidRibbon = { ...ribbon, end: [0, 0] };
  for (const [fields, path] of [
    [{ end: [0, 0] }, '/children/0/end'],
    [{ width: 20, label: { text: 'Flow', position: { segment: 1 } } }, '/children/0/label/position/segment'],
    [
      {
        width: 20,
        via: [
          [50, 0],
          [50, 0],
        ],
      },
      '/children/0/via/1',
    ],
    [{ width: 200, end: { position: [100, 0], cap: 'arrow' } }, '/children/0/end/cap'],
    [{ end: { position: [100, 0], curve: 'arc', tangent: 0 } }, '/children/0/end/curve'],
    [
      {
        curve: 'chord',
        focus: [50, 50],
        end: { position: [100, 0], tension: 2.5 },
      },
      '/children/0/end/tension',
    ],
  ] as const) {
    const scene = JSON.stringify({ type: 'scene', version: 1, children: [{ ...ribbon, ...fields }] });
    expect((await cli(['validate', '-'], 3, scene)).errors[0]).toMatchObject({
      code: 'STANDARD_GEOMETRY_INVALID',
      path,
    });
  }
  const scene = JSON.stringify({
    type: 'scene',
    version: 1,
    children: [
      { ...ribbon, width: 12 },
      { type: 'scope', children: [invalidRibbon] },
    ],
  });
  expect((await cli(['validate', '-'], 3, scene)).errors[0].path).toBe('/children/1/children/0/end');
  const nested = JSON.stringify({
    type: 'scene',
    version: 1,
    children: [
      {
        namespace: 'layout',
        type: 'flex',
        children: [{ kind: 'flex', child: { namespace: 'standard', type: 'surface', child: invalidRibbon } }],
      },
    ],
  });
  expect((await cli(['validate', '-'], 3, nested)).errors[0].path).toBe('/children/0/children/0/child/child/end');

  const invalidLabel = { ...ribbon, width: 20, label: { text: 'Flow', position: { segment: 1 } } };
  for (const [container, path] of [
    [{ type: 'array', items: [{ content: invalidLabel }] }, '/children/0/items/0/content/label/position/segment'],
    [
      { type: 'legend', content: { kind: 'items', items: [{ key: 'flow', sample: invalidRibbon, label: 'Flow' }] } },
      '/children/0/content/items/0/sample/end',
    ],
    [{ type: 'blockHeader', prefix: invalidRibbon }, '/children/0/prefix/end'],
    [{ type: 'blockSection', summary: invalidRibbon }, '/children/0/summary/end'],
  ] as const) {
    const input = JSON.stringify({ type: 'scene', version: 1, children: [{ namespace: 'standard', ...container }] });
    expect((await cli(['validate', '-'], 3, input)).errors[0]).toMatchObject({
      code: 'STANDARD_GEOMETRY_INVALID',
      path,
    });
  }

  // CLI 路径绑定仅作用于内置 Ribbon，不得向调用方自定义复合组件注入 runtimeInput
  let seenRuntimeInput: unknown = 'uncalled';
  const customDefinition = defineComposite({
    namespace: 'custom',
    type: 'probe',
    schema: { parse: (value: unknown) => value as { namespace: 'custom'; type: 'probe' } } as never,
    prepare: (_source, context) => {
      seenRuntimeInput = context.runtimeInput;
      return undefined;
    },
    layout: (_, request) =>
      request.kind === 'contribution'
        ? {
            kind: 'contribution',
            contribution:
              request.axis === 'x'
                ? { axis: 'x', width: 10 }
                : request.axis === 'y'
                  ? { axis: 'y', height: 10 }
                  : { axis: 'both', width: 10, height: 10 },
          }
        : {
            kind: 'layout',
            layout: { allocationBounds: { x: 0, y: 0, width: 10, height: 10 }, outputInput: undefined },
          },
    compose: () => ({ children: [] }),
  });
  prepareDiagram(
    { type: 'scene', version: 1, children: [{ namespace: 'custom', type: 'probe' }] },
    { definitions: { composites: [customDefinition] } },
  );
  expect(seenRuntimeInput).toBeUndefined();
});

test('standard rejects invalid composite inputs before rendering', async () => {
  const scene = JSON.stringify({
    type: 'scene',
    version: 1,
    children: [{ namespace: 'standard', type: 'polygon', center: [0, 0], radius: 20, sides: 2 }],
  });
  expect((await cli(['validate', '-'], 3, scene)).errors[0].code).toBe('IR_SCHEMA');
});

test('layout catalog resolves input schemas and the installed composites render nested children', async () => {
  const catalog = (await cli(['schema', 'layout'])).data;
  expect(catalog.version).toBe((await cli(['doctor'])).data.versions['@retikz/layout']);
  const names = catalog.schemas.map(({ name }: { name: string }) => name);
  expect(names).toEqual(['flex', 'grid', 'overlay', 'track']);
  for (const name of names) {
    const { schema } = (await cli(['schema', 'layout', name])).data;
    expect(schema.properties.type.const).toBe(name);
    expect(schema.properties.children).toBeDefined();
  }
  const example = fileURLToPath(
    new URL('../../../library/layout/skills/retikz-layout/examples/showcase.json', import.meta.url),
  );
  expect((await cli(['validate', example])).warnings).toEqual([]);
  const directory = await mkdtemp(join(tmpdir(), 'retikz-layout-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const target = join(directory, 'layout.svg');
  await cli(['render', example, '-o', target]);
  const svg = await readFile(target, 'utf8');
  expect(svg).toContain('Build');
  expect(svg).toContain('Passed');
  expect(svg).toContain('Live');
});

test('layout rejects invalid item kinds and overlapping explicit grid placements as input errors', async () => {
  const item = { kind: 'grid', row: { start: 0 }, column: { start: 0 }, child: { type: 'node', text: 'A' } };
  for (const [children, code] of [
    [[{ ...item, kind: 'flex' }], 'IR_SCHEMA'],
    [[item, item], 'LAYOUT_PLACEMENT_INVALID'],
  ] as const) {
    const grid = { namespace: 'layout', type: 'grid', columns: [{ kind: 'fixed', value: 80 }], children };
    const flex = { namespace: 'layout', type: 'flex', children: [{ kind: 'flex', child: grid }] };
    for (const container of [grid, flex]) {
      const scene = JSON.stringify({ type: 'scene', version: 1, children: [container] });
      expect((await cli(['validate', '-'], 3, scene)).errors[0].code).toBe(code);
    }
  }
});

test('default output is the receipt data as one compact JSON line', async () => {
  for (const args of [
    ['doctor'],
    ['validate', fixture],
    ['schema'],
    ['schema', 'layout', 'flex', '--path', 'children.child'],
    ['schema', 'layout', 'grid', '--path', 'children.child'],
    ['schema', 'layout', 'overlay', '--path', 'children.child'],
    ['schema', 'layout', 'track', '--path', 'children.slots'],
    ['schema', 'layout', 'track', '--path', 'children.slots.child'],
  ]) {
    const { data } = await cli(args);
    let output = '';
    const code = await run(args, {
      stdin: Readable.from([]),
      stdoutIsTTY: true,
      stdout: text => {
        output += text;
      },
      stderr: assert.fail,
    });
    expect(code).toBe(0);
    expect(output).toBe(JSON.stringify(data) + '\n');
    expect(output.length).toBeLessThanOrEqual(16_000);
  }
});

test('oversized schemas are always blocked at the 32,000-char ceiling on both TTY and non-TTY', async () => {
  for (const flags of [[], ['--json']]) {
    const args = ['schema', 'layout', 'grid', '--depth', '0', ...flags];
    let output = '';
    let error = '';
    const io = {
      stdin: Readable.from([]),
      stdout: (text: string) => {
        output += text;
      },
      stderr: (text: string) => {
        error += text;
      },
    };
    // Both non-TTY pipes (agent hosts) and interactive TTYs enforce the hard 32,000-char ceiling.
    for (const stdoutIsTTY of [false, true]) {
      output = '';
      error = '';
      expect(await run(args, { ...io, stdoutIsTTY })).toBe(2);
      if (flags.length) {
        expect(JSON.parse(output)).toMatchObject({
          ok: false,
          errors: [{ code: 'ARGUMENT', message: expect.stringContaining('32,000') }],
        });
        expect(JSON.parse(output)).not.toHaveProperty('data');
      } else {
        expect(output).toBe('');
        expect(error).toContain('32,000');
        expect(error).not.toContain('--no-limit');
      }
    }
    // --no-limit is no longer accepted as an escape hatch.
    output = '';
    error = '';
    expect(await run([...args, '--no-limit'], io)).toBe(2);
  }
  await cli(['validate', '-', '--no-limit'], 2, '{}');
  // Programmatic Node API still returns the complete schema object without the CLI stdout ceiling.
  const fullGrid = await describeSchema('layout', 'grid', { depth: 0 });
  expect((fullGrid.schema.properties as Record<string, unknown>).columns).toBeDefined();
});

test('all core component default queries and narrow author paths stay within budget', async () => {
  const catalog = (await cli(['schema', 'core'])).data;
  for (const { name } of catalog.schemas) {
    const receipt = await cli(['schema', 'core', name]);
    expect(JSON.stringify(receipt).length + 1).toBeLessThanOrEqual(16_000);
  }
  for (const [name, path] of [
    ['node', 'style.font'],
    ['node', 'layout'],
    ['node', 'shape'],
    ['path', 'arrow'],
    ['path', 'children.kind'],
    ['scope', 'children.type'],
  ]) {
    const receipt = await cli(['schema', 'core', name, '--path', path]);
    expect(JSON.stringify(receipt).length + 1).toBeLessThanOrEqual(16_000);
  }
});

test('schema path selects author fields and depth counts visible property levels', async () => {
  const node = ['schema', 'core', 'node'];
  const query = async (...args: Array<string>) => (await cli([...node, ...args])).data.schema;
  const root = await query();
  expect(root.properties.style.type).toBe('object');
  expect(root.properties.style.properties).toBeUndefined();
  expect(root.$defs).toBeUndefined();
  const style = await query('--path', 'style');
  expect(style.properties.font.properties).toBeUndefined();
  const font = await query('--path', 'style.font');
  expect((await query('--path', 'style', '--depth', '2')).properties.font).toEqual(font);
  expect(font.properties.weight.anyOf).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'number' })]));
  const full = await query('--path', 'style.font', '--depth', '0');
  expect(full.properties.family).toBeDefined();
  expect(full.$defs[full.properties.family.$ref.split('/').at(-1)]).toBeDefined();
  for (const path of ['style.missing', 'style..font', 'constructor']) await cli([...node, '--path', path], 2);
  for (const depth of ['-1', '1.5', '', 'abc']) await cli([...node, '--depth', depth], 2);
  await cli(['schema', 'core', '--path', 'style'], 2);
  await cli(['doctor', '--depth', '1'], 2);
});

test('bounded schema receipts share animation items without merging branches or losing descriptions', async () => {
  const args = ['schema', 'core', 'scope', '--path', 'children.animations'];
  const query = async (flags: Array<string>) => {
    let output = '';
    const code = await run([...args, ...flags], {
      stdin: Readable.from([]),
      stdout: text => {
        output += text;
      },
      stderr: assert.fail,
    });
    expect(code).toBe(0);
    return output;
  };
  const compact = await query(['--json']);
  expect(compact.length).toBeLessThanOrEqual(8_000);
  const { data } = JSON.parse(compact);
  expect(JSON.parse(await query([]))).toEqual(data);
  const view = data.schema;
  const ref = view.anyOf[0].items.$ref;
  expect(ref).toMatch(/^#\/\$defs\//);
  expect(view.$defs[ref.slice('#/$defs/'.length)].oneOf).toHaveLength(5);
  const branches = [];
  for (const name of ['node', 'path', 'scope']) {
    const { schema } = (await cli(['schema', 'core', name, '--path', 'animations'])).data;
    assert.isString(schema.description);
    branches.push({ description: schema.description, items: { $ref: ref } });
  }
  expect(view.anyOf).toMatchObject(branches);
});

test('label variants share the field structure but retain their own descriptions', async () => {
  for (const name of ['scope', 'scene']) {
    const receipt = await cli(['schema', 'core', name, '--path', 'children.children.label']);
    expect(JSON.stringify(receipt).length + 1).toBeLessThanOrEqual(8_500);
    const view = receipt.data.schema;
    const resolvedBranches = view.anyOf.map(
      (branch: { $ref?: string; description?: string; allOf?: Array<{ $ref?: string }> }) =>
        branch.$ref ? view.$defs[branch.$ref.slice('#/$defs/'.length)] : branch,
    );
    const variants = ['host centerline', 'folded segment', 'generated curve'].map(keyword =>
      resolvedBranches.find((variant: { description?: string }) => variant.description?.includes(keyword)),
    );
    expect(variants.map(variant => variant?.description)).toEqual([
      expect.stringContaining('host centerline'),
      expect.stringContaining('folded segment'),
      expect.stringContaining('generated curve'),
    ]);
    const ref = variants[0].allOf[0].$ref;
    expect(variants.every(variant => variant.allOf[0].$ref === ref)).toBe(true);
    expect(view.$defs[ref.slice('#/$defs/'.length)]).toMatchObject({ required: ['text'], additionalProperties: false });
  }
});

test('deduplicated path targets retain a recursive polar origin without repeating identical target branches', async () => {
  for (const [name, path] of [
    ['path', 'children.to'],
    ['scene', 'children.children.to'],
    ['scope', 'children.children.to'],
  ]) {
    const { data } = await cli(['schema', 'core', name, '--path', path]);
    expect(JSON.stringify(data).length + 1).toBeLessThanOrEqual(16_000);
    const view = data.schema;
    expect(view.anyOf).toHaveLength(3);
    const resolveRef = (node: { $ref?: string; [key: string]: unknown }) =>
      node.$ref ? view.$defs[node.$ref.slice('#/$defs/'.length)] : node;
    const target = resolveRef(view.anyOf[0]);
    const polarNode = target.anyOf[1];
    const polarPointer = polarNode.$ref ?? '#/anyOf/0/anyOf/1';
    const polar = resolveRef(polarNode);
    expect(polar.properties.origin.anyOf).toContainEqual({ $ref: polarPointer });
  }
});

test('nested shared definitions resolve recursive edges from the nearest moved ancestor', () => {
  const child = { $ref: '#/$defs/child' };
  const parent = { type: 'object', properties: { 'nested~/child': child } };
  const example = { $ref: '#/oneOf/0/properties/nested~0~1child' };
  const root = {
    $defs: { child: { type: 'object', properties: { next: child }, examples: [example] } },
    oneOf: [parent, parent, child],
  };
  const sharedParent = selectSchema({ ...root, oneOf: [parent, parent] }, undefined, 3);
  const parentRef = sharedParent?.oneOf?.[0].$ref;
  assert.ok(sharedParent?.$defs && parentRef);
  expect(sharedParent.$defs[parentRef.slice('#/$defs/'.length)]).toMatchObject({
    properties: {
      'nested~/child': { properties: { next: { $ref: parentRef + '/properties/nested~0~1child' } } },
    },
  });

  const view = selectSchema(root, undefined, 3);
  assert.ok(view?.$defs && view.oneOf);
  const [outer, repeated, inner] = view.oneOf;
  assert.ok(outer.$ref && inner.$ref);
  expect(repeated).toEqual(outer);
  expect(view.$defs[outer.$ref.slice('#/$defs/'.length)].properties).toEqual({ 'nested~/child': inner });
  expect(view.$defs[inner.$ref.slice('#/$defs/'.length)]).toEqual({
    type: 'object',
    properties: { next: inner },
    examples: [{ $ref: '#/oneOf/0/properties/nested~0~1child' }],
  });
});

test('bounded sharing preserves distinct recursive targets, property depth and literal data', () => {
  const value = {
    type: 'string',
    description: 'A shared field with enough detail to warrant a local schema definition.',
  };
  const child = { $ref: '#/$defs/child' };
  const root = {
    $defs: { child: { type: 'object', properties: { value, next: child } } },
    oneOf: [child, { ...child, description: 'A different recursive target.' }],
    examples: [value, value],
  };
  const original = structuredClone(root);
  const view = selectSchema(root, undefined, 2);
  assert.ok(view?.$defs);
  expect(Object.values(view.$defs)).toEqual([value]);
  const field = { $ref: '#/$defs/' + Object.keys(view.$defs)[0] };
  expect(view.oneOf).toEqual([
    { type: 'object', properties: { value: field, next: { $ref: '#/oneOf/0' } } },
    {
      type: 'object',
      description: 'A different recursive target.',
      properties: { value: field, next: { $ref: '#/oneOf/1' } },
    },
  ]);
  expect(view.examples).toEqual(original.examples);
  const nested = selectSchema(
    { $defs: root.$defs, properties: { direct: child, wrapped: { properties: { child } } } },
    undefined,
    2,
  );
  expect(nested?.properties).toEqual({
    direct: { type: 'object', properties: { value, next: { $ref: '#/properties/direct' } } },
    wrapped: { properties: { child: { type: 'object' } } },
  });
  expect(selectSchema(root, undefined, 0)).toEqual(original);
});

test('stdin, file and programmatic SVG agree; IR failure preserves the previous file', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'retikz-m1-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const output = join(directory, 'example.svg');

  assert.deepEqual(await cli(['validate', fixture]), await cli(['validate', '-'], 0, json));
  const receipt = await cli(['render', '-', '-o', output], 0, json);
  const svg = await readFile(output, 'utf8');
  assert.strictEqual(svg, renderSvg(ir));
  assert.match(svg, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.strictEqual((svg.match(/xmlns=/g) ?? []).length, 1);
  for (const node of ir.children) assert.ok(svg.includes(node.text));
  assert.deepEqual(receipt.artifacts, [{ path: output, format: 'svg', bytes: Buffer.byteLength(svg) }]);

  const invalid = structuredClone(ir);
  invalid.children[0].position[1] = 'bad';
  const failure = await cli(['render', '-', '-o', output], 3, JSON.stringify(invalid));
  assert.strictEqual(failure.errors[0].path, '/children/0/position/1');
  assert.deepEqual(failure.artifacts, []);
  assert.strictEqual(await readFile(output, 'utf8'), svg);
  await cli(['render', fixture, '-o', join(directory, 'absent', 'out.svg')], 5);
});

test('union schema errors preserve exact field paths without cross-branch leakage', async () => {
  const badText = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({ type: 'scene', version: 1, children: [{ type: 'node', text: 123 }] }),
  );
  expect(badText.errors).toEqual([
    expect.objectContaining({
      code: 'IR_SCHEMA',
      path: '/children/0/text',
      message: 'Invalid input: expected string or array, received number',
      hint: 'Check this value against retikz schema core node --path text.',
    }),
  ]);

  const unwrappedSegments = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({ type: 'scene', version: 1, children: [{ type: 'node', text: { segments: [{ text: 'A' }] } }] }),
  );
  expect(unwrappedSegments.errors).toEqual([
    expect.objectContaining({
      code: 'IR_SCHEMA',
      path: '/children/0/text',
      message: 'Invalid input: expected string or array, received object',
      hint: 'Check this value against retikz schema core node --path text.',
    }),
  ]);

  const badId = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({ type: 'scene', version: 1, children: [{ type: 'node', id: 123 }] }),
  );
  expect(badId.errors).toEqual([
    expect.objectContaining({
      code: 'IR_TYPE',
      path: '/children/0/id',
      hint: 'Check this value against retikz schema core node --path id.',
    }),
  ]);

  const badPathZIndex = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'path',
          zIndex: 1.5,
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [10, 0] },
          ],
        },
      ],
    }),
  );
  expect(badPathZIndex.errors).toEqual([
    expect.objectContaining({
      code: 'IR_TYPE',
      path: '/children/0/zIndex',
      hint: 'Check this value against retikz schema core path --path zIndex.',
    }),
  ]);

  const multiField = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      children: [{ type: 'node', position: [0, 'bad'], style: { fill: 123 } }],
    }),
  );
  expect(multiField.errors.map((item: { path?: string }) => item.path)).toEqual([
    '/children/0/position/1',
    '/children/0/style/fill',
  ]);

  const unknownKey = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      children: [{ type: 'node', id: 'a', clip: { kind: 'no-such-clip' } }],
    }),
  );
  expect(unknownKey.errors).toHaveLength(1);
  expect(unknownKey.errors[0].path).toBe('/children/0');
  expect(unknownKey.errors[0].message).toContain('clip');
});

test('known compile, provider, and warning diagnostics are distinct from usage, JSON and I/O errors', async () => {
  const input = structuredClone(ir);
  input.children[1].id = input.children[0].id;
  const warning = (await cli(['validate', '-'], 0, JSON.stringify(input))).warnings[0];
  assert.strictEqual(warning.path, '/children/1/id');
  assert.strictEqual(warning.code, 'DUPLICATE_NODE_ID');

  input.theme = { name: 'no-such-theme' };
  const themeError = (await cli(['validate', '-'], 3, JSON.stringify(input))).errors[0];
  expect(themeError.code).toBe('CORE_RESOLVE_ERROR');
  expect(themeError.path).toBe('/theme');

  const badShape = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({ type: 'scene', version: 1, children: [{ type: 'node', id: 'a', shape: 'no-such-shape' }] }),
  );
  expect(badShape.errors[0].code).toBe('CORE_PROVIDER_ERROR');

  const badArrow = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'path',
          arrow: { end: { shape: 'no-such-arrow' } },
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [10, 0] },
          ],
        },
      ],
    }),
  );
  expect(badArrow.errors[0].code).toBe('CORE_PROVIDER_ERROR');

  assert.strictEqual((await cli(['validate', '-'], 3, '{')).errors[0].code, 'JSON_PARSE');
  await cli(['validate', fixture, '-o', 'invalid.svg'], 2);
  await cli(['validate', fixture + '.missing'], 5);
});

test('leading --json works, option values do not enable JSON mode, and --theme keeps IR dark mode unless overridden', async () => {
  let stdout = '';
  let stderr = '';
  const leadingJson = await run(['--json', 'doctor'], {
    stdin: Readable.from([]),
    stdout: text => {
      stdout += text;
    },
    stderr: text => {
      stderr += text;
    },
  });
  expect(leadingJson).toBe(0);
  expect(stderr).toBe('');
  const doctorReceipt = JSON.parse(stdout);
  expect(doctorReceipt.command).toBe('doctor');
  expect(doctorReceipt.ok).toBe(true);

  stdout = '';
  stderr = '';
  const optionValueJson = await run(['render', fixture, '-o', '--json'], {
    stdin: Readable.from([]),
    stdout: text => {
      stdout += text;
    },
    stderr: text => {
      stderr += text;
    },
  });
  expect(optionValueJson).toBe(2);
  expect(stdout).toBe('');
  expect(stderr).toContain('ARGUMENT');

  const directory = await mkdtemp(join(tmpdir(), 'retikz-theme-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const darkIr = JSON.stringify({ ...ir, theme: { mode: 'dark' } });
  const kept = await cli(['render', '-', '-o', join(directory, 'kept.svg')], 0, darkIr);
  expect(kept.data.theme).toBe('dark');
  const overridden = await cli(['render', '-', '-o', join(directory, 'light.svg'), '--theme', 'light'], 0, darkIr);
  expect(overridden.data.theme).toBe('light');
  await cli(['render', '-', '-o', join(directory, 'auto.svg'), '--theme', 'auto'], 2, darkIr);
});

test('nested probe paths prefix relative fields once and preserve absolute paths', () => {
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const mount = vi.spyOn(SceneReconciler.prototype, 'mount');
  for (const details of [{ path: ['fill'] }, { fieldPath: ['children', 2, 'fill'] }]) {
    const cause = new RetikzCoreError(RetikzCoreErrorCode.Color, 'invalid fill', { details });
    const inner = createLayoutProbeRecoverableError('inner', { irPath: ['children', 2], cause });
    mount.mockImplementationOnce(() => {
      throw createLayoutProbeRecoverableError('outer', { irPath: ['children', 1], cause: inner });
    });
    expect(() => prepareDiagram(ir)).toThrow(
      expect.objectContaining({
        details: expect.objectContaining({ diagnostics: [expect.objectContaining({ path: '/children/2/fill' })] }),
      }),
    );
  }
});

test('only registered layout probe failures unwrap to input diagnostics', () => {
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const cause = new RetikzCoreError(RetikzCoreErrorCode.Color, 'invalid fill');
  const probe = createLayoutProbeRecoverableError('probe', { cause });
  const unrelated = new RetikzCoreError(probe.code, 'probe', { cause });
  const mount = vi.spyOn(SceneReconciler.prototype, 'mount');
  mount.mockImplementationOnce(() => {
    throw probe;
  });
  expect(() => prepareDiagram(ir)).toThrow(
    expect.objectContaining({
      cause: probe,
      details: expect.objectContaining({ diagnostics: [{ code: cause.code, message: cause.message }] }),
    }),
  );
  mount.mockImplementationOnce(() => {
    throw unrelated;
  });
  expect(() => prepareDiagram(ir)).toThrow(unrelated);
});

test("validate and render preserve the compiler's structured field location", async () => {
  const directory = await mkdtemp(join(tmpdir(), 'retikz-location-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const source = JSON.stringify({ ...ir, children: [{ type: 'node', style: { fill: 0.5 } }] });
  const validation = await cli(['validate', '-'], 3, source);
  expect(validation.errors[0]).toMatchObject({
    code: 'CORE_COLOR_ERROR',
    path: '/children/0/style/fill',
  });
  const render = await cli(['render', '-', '-o', join(directory, 'diagram.svg')], 3, source);
  expect(render.errors).toEqual(validation.errors);
  expect(render.artifacts).toEqual([]);
});

test('programmatic API throws unified RetikzCliError and captures SVG animation warnings without console.warn', async () => {
  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  try {
    renderSvg({ type: 'scene', version: 1, children: [{ type: 'node', text: 123 }] });
    assert.fail('Expected renderSvg to throw');
  } catch (error) {
    expect(isRetikzCliError(error)).toBe(true);
    expect(error).toBeInstanceOf(RetikzCliError);
    if (isRetikzCliError(error)) {
      expect(error.code).toBe(RetikzCliErrorCode.Input);
      expect(error.details.diagnostics?.[0]?.path).toBe('/children/0/text');
    }
  }

  const prepared = prepareDiagram(ir);
  await expect(renderPng(prepared, { dpr: 0 })).rejects.toMatchObject({
    code: RetikzCliErrorCode.PngOption,
  });
  await expect(renderPng(prepared, { background: '   ' })).rejects.toMatchObject({
    code: RetikzCliErrorCode.PngOption,
  });

  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const animatedIr = {
    type: 'scene',
    version: 1,
    children: [
      {
        type: 'path',
        id: 'p1',
        style: { stroke: 'none', fill: '#000000' },
        animations: [
          {
            property: 'pathDraw',
            duration: 300,
            keyframes: [
              { at: 0, value: 0 },
              { at: 1, value: 1 },
            ],
          },
        ],
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: [20, 0] },
        ],
      },
    ],
  };
  const rendered = renderPrepared(prepareDiagram(animatedIr));
  expect(warnSpy).not.toHaveBeenCalled();
  expect(rendered.warnings).toEqual([
    expect.objectContaining({
      code: 'SVG_ANIMATION_WARN',
    }),
  ]);

  const directory = await mkdtemp(join(tmpdir(), 'retikz-anim-warn-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const animReceipt = await cli(['render', '-', '-o', join(directory, 'anim.svg')], 0, JSON.stringify(animatedIr));
  expect(warnSpy).not.toHaveBeenCalled();
  expect(animReceipt.warnings).toEqual(
    expect.arrayContaining([expect.objectContaining({ code: 'SVG_ANIMATION_WARN' })]),
  );
});

test('PNG rendering preserves scene dimensions, scales pixels, and keeps old output on failure', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'retikz-png-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const output = join(directory, 'bitmap.png');
  const args = ['render', '-', '-o', output];
  const canvas = await import('@napi-rs/canvas').catch(() => undefined);
  expect((await cli(['doctor'])).data.png).toBe(!!canvas);
  if (!canvas) {
    expect((await cli(args, 4, json)).errors[0].code).toBe('CANVAS_UNAVAILABLE');
    return;
  }

  const sample = { ...ir, children: [{ type: 'node', text: 'PNG', style: { fill: '#ff0000' } }] };
  const prepared = prepareDiagram(sample);
  const { width, height } = prepared.scene.layout;
  const receipt = await cli([...args, '--dpr', '2', '--bg', '#123456'], 0, JSON.stringify(sample));
  const bytes = await readFile(output);
  expect(receipt.artifacts).toEqual([{ path: output, format: 'png', bytes: bytes.length }]);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const image = await canvas.loadImage(bytes);
  expect([image.width, image.height]).toEqual([Math.ceil(2 * width), Math.ceil(2 * height)]);
  const ctx = canvas.createCanvas(image.width, image.height).getContext('2d');
  ctx.drawImage(image, 0, 0);
  expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([18, 52, 86, 255]);
  expect(
    ctx
      .getImageData(0, 0, image.width, image.height)
      .data.some((v, i, pixels) => i % 4 === 0 && v === 255 && pixels[i + 1] === 0 && pixels[i + 2] === 0),
  ).toBe(true);

  const transparent = await renderPng(prepared);
  const base = await canvas.loadImage(transparent.content);
  expect([base.width, base.height]).toEqual([Math.ceil(width), Math.ceil(height)]);
  ctx.clearRect(0, 0, image.width, image.height);
  ctx.drawImage(base, 0, 0);
  expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(0);
  await cli([...args, '--dpr', '0'], 2, json);
  await cli([...args, '--dpr', '1000000'], 2, json);
  expect(await readFile(output)).toEqual(bytes);
});

test('real render command mounts once; rendering a prepared Scene does not mount again', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'retikz-compile-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const mount = vi.spyOn(SceneReconciler.prototype, 'mount');
  const dispose = vi.spyOn(SceneReconciler.prototype, 'dispose');
  let stdout = '';
  const io: Parameters<typeof run>[1] = {
    stdin: Readable.from([json]),
    stdout: text => {
      stdout += text;
    },
    stderr: assert.fail,
  };
  assert.strictEqual(await run(['render', '-', '-o', join(directory, 'out.svg'), '--theme', 'dark', '--json'], io), 0);
  assert.strictEqual(JSON.parse(stdout).data.theme, 'dark');
  expect(mount).toHaveBeenCalledTimes(1);
  const prepared = prepareDiagram(ir);
  assert.ok(renderPrepared(prepared).content.includes(ir.children[0].text));
  expect(mount).toHaveBeenCalledTimes(2);
  expect(dispose).toHaveBeenCalledTimes(2);
  mount.mockImplementation(() => {
    throw new Error('internal failure');
  });
  stdout = '';
  assert.strictEqual(await run(['validate', fixture, '--json'], io), 1);
  assert.strictEqual(JSON.parse(stdout).errors[0].code, 'INTERNAL');
  expect(dispose).toHaveBeenCalledTimes(3);
});

test('help option prints usage with exit code 0 and core skill examples validate and render cleanly', async () => {
  let stdout = '';
  let stderr = '';
  const plainHelp = await run(['--help'], {
    stdin: Readable.from([]),
    stdout: text => {
      stdout += text;
    },
    stderr: text => {
      stderr += text;
    },
  });
  expect(plainHelp).toBe(0);
  expect(stderr).toBe('');
  expect(stdout).toContain('Usage: retikz');

  const jsonHelp = await cli(['-h'], 0);
  expect(jsonHelp.command).toBe('help');
  expect(jsonHelp.data.usage).toContain('Usage: retikz');

  const examplesDir = fileURLToPath(new URL('../../../kernel/core/skills/retikz-core/examples', import.meta.url));
  const exampleFiles = (await readdir(examplesDir)).filter(file => file.endsWith('.json')).sort();
  expect(exampleFiles).toEqual(['labels-and-marks.json', 'paint-and-clip.json', 'path-steps.json', 'showcase.json']);

  const directory = await mkdtemp(join(tmpdir(), 'retikz-core-examples-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const generator = join(examplesDir, '..', 'scripts', 'generate-scene.js');
  execFileSync(process.execPath, [generator], { cwd: directory });
  const generated = join(directory, 'scene.json');
  const source = await readFile(generated, 'utf8');
  expect(source).toBe(JSON.stringify(JSON.parse(source)));
  expect((await cli(['validate', generated], 0)).warnings).toEqual([]);
  const generatedSvg = join(directory, 'scene.svg');
  await cli(['render', generated, '-o', generatedSvg], 0);
  const diagram = await readFile(generatedSvg, 'utf8');
  expect(diagram).toContain('Router');
  expect(diagram).toContain('Archive');

  for (const file of exampleFiles) {
    const examplePath = join(examplesDir, file);
    const validated = await cli(['validate', examplePath], 0);
    expect(validated.warnings, file).toEqual([]);

    const output = join(directory, file.replace(/\.json$/, '.svg'));
    const rendered = await cli(['render', examplePath, '-o', output], 0);
    expect(rendered.warnings, file).toEqual([]);
    const svg = await readFile(output, 'utf8');
    expect(svg, file).toContain('<svg');
    if (file === 'paint-and-clip.json') {
      for (const resource of ['linearGradient', 'radialGradient', 'pattern', 'clipPath', 'feDropShadow']) {
        expect(svg).toContain(`<${resource}`);
      }
    } else if (file === 'labels-and-marks.json') {
      expect(svg).toContain('Start');
      expect(svg).toContain('End');
      expect(svg.match(/rotate\(/g)).toHaveLength(2);
    } else if (file === 'path-steps.json') {
      expect(svg).toMatch(/<path d="[^"]* C [^"]* A /);
    } else if (file === 'showcase.json') {
      expect(svg).toContain('Client');
      expect(svg).toContain('Gateway');
      expect(svg).toContain('Service');
    }
  }
});

test('renderPng maps missing-peer to CanvasUnavailable and wraps unexpected render errors with cause', async () => {
  vi.resetModules();
  const { RetikzError } = await import('@retikz/foundation');
  const missingPeerCause = new RetikzError({
    code: 'RENDER_CANVAS_NODE_ERROR',
    message: 'missing @napi-rs/canvas',
    details: { reason: 'missing-peer', peer: '@napi-rs/canvas' },
  });
  const unexpectedCause = new RetikzError({
    code: 'RENDER_CANVAS_NODE_ERROR',
    message: 'encode failed',
    details: { reason: 'encode-failed' },
  });
  const renderSceneToImageMock = vi.fn().mockRejectedValueOnce(missingPeerCause).mockRejectedValueOnce(unexpectedCause);

  vi.doMock('@retikz/render/canvas-node', () => ({
    renderSceneToImage: renderSceneToImageMock,
  }));
  onTestFinished(() => {
    vi.doUnmock('@retikz/render/canvas-node');
    vi.resetModules();
  });

  const isolated = await import('../src/core/render-png.js');
  const isolatedError = await import('../src/core/error.js');
  const prepared = prepareDiagram(ir);

  try {
    await isolated.renderPng(prepared);
    assert.fail('Expected renderPng to reject with CanvasUnavailable');
  } catch (error) {
    expect(isolatedError.isRetikzCliError(error)).toBe(true);
    if (isolatedError.isRetikzCliError(error)) {
      expect(error.code).toBe(isolatedError.RetikzCliErrorCode.CanvasUnavailable);
      expect(error.details).toMatchObject({ exitCode: 4, receiptCode: 'CANVAS_UNAVAILABLE' });
      expect(error.cause).toBe(missingPeerCause);
    }
  }

  try {
    await isolated.renderPng(prepared);
    assert.fail('Expected renderPng to wrap unexpected render error');
  } catch (error) {
    expect(isolatedError.isRetikzCliError(error)).toBe(true);
    if (isolatedError.isRetikzCliError(error)) {
      expect(error.code).toBe(isolatedError.RetikzCliErrorCode.Default);
      expect(error.details).toMatchObject({ exitCode: 1, receiptCode: 'INTERNAL' });
      expect(error.cause).toBe(unexpectedCause);
    }
  }
});

test('describeSchema reports INTERNAL for malformed catalog entries or missing schema exports and preserves cause', async () => {
  const actualFs = await import('node:fs');
  let manifestPayload = '';

  vi.resetModules();
  vi.doMock('node:fs', () => ({
    ...actualFs,
    readFileSync: (filePath: Parameters<typeof actualFs.readFileSync>[0], options?: unknown) => {
      if (typeof filePath === 'string' && filePath.endsWith('manifest.json')) {
        return manifestPayload;
      }
      return actualFs.readFileSync(filePath, options as Parameters<typeof actualFs.readFileSync>[1]);
    },
  }));
  onTestFinished(() => {
    vi.doUnmock('node:fs');
    vi.resetModules();
  });

  const isolatedRegistry = await import('../src/core/registry.js');
  const isolatedError = await import('../src/core/error.js');

  manifestPayload = JSON.stringify({ components: { broken: { schema: 'NodeSchema' } } });
  await expect(isolatedRegistry.describeSchema('core')).rejects.toMatchObject({
    code: isolatedError.RetikzCliErrorCode.Metadata,
    details: { exitCode: 1, receiptCode: 'INTERNAL' },
  });

  manifestPayload = JSON.stringify({
    components: { missing: { description: 'Missing export', schema: 'NoSuchSchemaExport' } },
  });
  await expect(isolatedRegistry.describeSchema('core', 'missing')).rejects.toMatchObject({
    code: isolatedError.RetikzCliErrorCode.Metadata,
    details: { exitCode: 1, receiptCode: 'INTERNAL' },
  });

  manifestPayload = '{invalid-json';
  try {
    await isolatedRegistry.describeSchema('core');
    assert.fail('Expected malformed JSON manifest to reject');
  } catch (error) {
    expect(isolatedError.isRetikzCliError(error)).toBe(true);
    if (isolatedError.isRetikzCliError(error)) {
      expect(error.details).toMatchObject({ exitCode: 1, receiptCode: 'INTERNAL' });
      expect(error.cause).toBeInstanceOf(SyntaxError);
    }
  }
});

test('explicit TeX validates and exports glyphs, rejecting invalid math without replacing output', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'retikz-tex-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, 'formula.svg');
  const formula = (text: string) =>
    JSON.stringify({ type: 'scene', version: 1, children: [{ type: 'node', position: [0, 0], text }] });
  const source = formula('Area $\\frac{a}{b}$');
  expect((await cli(['doctor'])).data.tex).toBe(true);
  expect((await cli(['validate', '-'], 0, source)).warnings).toEqual([]); // Without a lowerer, dollar-delimited strings are literal text.
  expect((await cli(['validate', '-', '--tex'], 0, source)).warnings).toEqual([]);
  await cli(['render', '-', '-o', output, '--tex'], 0, source);
  const svg = await readFile(output, 'utf8');
  expect(svg).toContain('<path');
  expect(svg).not.toContain('frac');
  for (const [invalid, code] of [
    ['$\\notARealMacro$', 'TEX_INVALID'],
    ['Area $x', 'TEXT_TEX_PARSE_ERROR'],
  ]) {
    expect((await cli(['render', '-', '-o', output, '--tex'], 3, formula(invalid))).errors[0].code).toBe(code);
    expect(await readFile(output, 'utf8')).toBe(svg);
  }
  await cli(['doctor', '--tex'], 2);
  await cli(['schema', '--tex'], 2);
});

test('describeSchema supports explicit undefined catalog overloads and rejects options without package and name', async () => {
  const packages = await describeSchema(undefined);
  expect(packages.packages.some(entry => entry.name === 'core')).toBe(true);

  const catalog = await describeSchema('core', undefined);
  expect(catalog.packageName).toBe('@retikz/core');

  const untypedDescribeSchema = describeSchema as (...args: Array<unknown>) => Promise<unknown>;
  await expect(untypedDescribeSchema(undefined, undefined, { depth: 0 })).rejects.toMatchObject({
    code: RetikzCliErrorCode.Argument,
    details: { exitCode: 2, receiptCode: 'ARGUMENT' },
  });
});

test('render supports multiple -o targets in one compile pass and never writes partial outputs on render failure', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'retikz-multi-out-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  const svgA = join(directory, 'a.svg');
  const svgB = join(directory, 'b.svg');
  const { SceneReconciler: ActiveReconciler } = await import('@retikz/reconciler');
  const mount = vi.spyOn(ActiveReconciler.prototype, 'mount');

  const twoSvgs = await cli(['render', '-', '-o', svgA, '-o', svgB], 0, json);
  expect(mount).toHaveBeenCalledTimes(1);
  const contentA = await readFile(svgA, 'utf8');
  const contentB = await readFile(svgB, 'utf8');
  expect(contentA).toBe(renderSvg(ir));
  expect(contentB).toBe(contentA);
  expect(twoSvgs.artifacts).toEqual([
    { path: svgA, format: 'svg', bytes: Buffer.byteLength(contentA) },
    { path: svgB, format: 'svg', bytes: Buffer.byteLength(contentB) },
  ]);

  // SVG animation fallback warning is emitted once even when writing multiple SVG outputs.
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const animatedIr = JSON.stringify({
    type: 'scene',
    version: 1,
    children: [
      {
        type: 'path',
        id: 'p1',
        style: { stroke: 'none', fill: '#000000' },
        animations: [
          {
            property: 'pathDraw',
            duration: 300,
            keyframes: [
              { at: 0, value: 0 },
              { at: 1, value: 1 },
            ],
          },
        ],
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: [20, 0] },
        ],
      },
    ],
  });
  const animTwo = await cli(
    ['render', '-', '-o', join(directory, 'anim1.svg'), '-o', join(directory, 'anim2.svg')],
    0,
    animatedIr,
  );
  expect(warnSpy).not.toHaveBeenCalled();
  expect(animTwo.warnings.filter((w: { code: string }) => w.code === 'SVG_ANIMATION_WARN')).toHaveLength(1);

  // Duplicate output path and PNG-only options without any PNG target fail with exit code 2.
  await cli(['render', '-', '-o', svgA, '-o', join(directory, '.', 'a.svg')], 2, json);
  await cli(['render', '-', '-o', svgA, '-o', svgB, '--bg', '#ffffff'], 2, json);
  await cli(['render', '-', '-o', svgA, '-o', svgB, '--dpr', '2'], 2, json);

  let stdout = '';
  let stderr = '';
  const trailingJsonAsValue = await run(['render', fixture, '-o', svgA, '-o', '--json'], {
    stdin: Readable.from([]),
    stdout: text => {
      stdout += text;
    },
    stderr: text => {
      stderr += text;
    },
  });
  expect(trailingJsonAsValue).toBe(2);
  expect(stdout).toBe('');
  expect(stderr).toContain('ARGUMENT');

  const canvas = await import('@napi-rs/canvas').catch(() => undefined);
  if (!canvas) return;

  const comboSvg = join(directory, 'combo.svg');
  const comboPng = join(directory, 'combo.png');
  mount.mockClear();
  const combo = await cli(['render', '-', '-o', comboSvg, '-o', comboPng, '--dpr', '2', '--bg', '#ffffff'], 0, json);
  expect(mount).toHaveBeenCalledTimes(1);
  const comboSvgText = await readFile(comboSvg, 'utf8');
  const comboPngBytes = await readFile(comboPng);
  expect(comboSvgText).toBe(contentA);
  expect(comboPngBytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(combo.artifacts).toEqual([
    { path: comboSvg, format: 'svg', bytes: Buffer.byteLength(comboSvgText) },
    { path: comboPng, format: 'png', bytes: comboPngBytes.length },
  ]);

  // If PNG rendering fails, an existing SVG target must remain untouched.
  const modifiedIr = JSON.stringify({ ...ir, children: [{ type: 'node', position: [10, 10], text: 'Changed' }] });
  await cli(['render', '-', '-o', comboSvg, '-o', comboPng, '--dpr', '1000000'], 2, modifiedIr);
  expect(await readFile(comboSvg, 'utf8')).toBe(comboSvgText);
  expect(await readFile(comboPng)).toEqual(comboPngBytes);
});

test('schema supports batch property paths and batch component queries via CLI and Node API', async () => {
  const singleFont = (await cli(['schema', 'core', 'node', '--path', 'style.font'])).data;
  const singleLayout = (await cli(['schema', 'core', 'node', '--path', 'layout'])).data;

  const commaPaths = (await cli(['schema', 'core', 'node', '--path', 'style.font,layout'])).data;
  const repeatedPaths = (await cli(['schema', 'core', 'node', '--path', 'style.font', '--path', 'layout'])).data;
  expect(commaPaths).toEqual(repeatedPaths);
  expect(commaPaths).toEqual({
    packageName: singleFont.packageName,
    version: singleFont.version,
    name: 'node',
    description: singleFont.description,
    paths: {
      'style.font': singleFont.schema,
      layout: singleLayout.schema,
    },
  });

  const apiPaths = await describeSchema('core', 'node', { paths: ['style.font', 'layout'], depth: 1 });
  expect(apiPaths).toEqual(commaPaths);

  const singleNode = (await cli(['schema', 'core', 'node'])).data;
  const singlePath = (await cli(['schema', 'core', 'path'])).data;
  const batchComponents = (await cli(['schema', 'core', 'node', 'path'])).data;
  expect(batchComponents).toEqual({
    packageName: singleNode.packageName,
    version: singleNode.version,
    schemas: [
      { name: 'node', description: singleNode.description, schema: singleNode.schema },
      { name: 'path', description: singlePath.description, schema: singlePath.schema },
    ],
  });

  const apiBatch = await describeSchema('core', ['node', 'path'], { depth: 1 });
  expect(apiBatch).toEqual(batchComponents);

  // Oversized batch query at --depth 2 is blocked by the 32,000-char CLI ceiling; Node API still returns it.
  await cli(['schema', 'core', 'node', 'path', '--depth', '2'], 2);
  const fullApiBatch = await describeSchema('core', ['node', 'path'], { depth: 2 });
  expect(fullApiBatch.schemas.map(item => item.name)).toEqual(['node', 'path']);

  // Invalid batch path / component usages return exit code 2.
  for (const args of [
    ['schema', 'core', 'node', '--path', 'style.font,style.font'],
    ['schema', 'core', 'node', '--path', 'style.font', '--path', 'style.font'],
    ['schema', 'core', 'node', '--path', 'style.font,'],
    ['schema', 'core', 'node', '--path', ',style.font'],
    ['schema', 'core', 'node', '--path', 'style.font,,layout'],
    ['schema', 'core', 'node', '--path', 'style.font,style.missing'],
    ['schema', 'core', 'node', 'path', '--path', 'style'],
    ['schema', 'core', 'node', 'node'],
    ['schema', 'core', 'node', 'missing'],
  ]) {
    await cli(args, 2);
  }

  const untypedDescribeSchema = describeSchema as (...args: Array<unknown>) => Promise<unknown>;
  await expect(describeSchema('core', 'node', { paths: [] })).rejects.toMatchObject({
    code: RetikzCliErrorCode.Argument,
    details: { exitCode: 2, receiptCode: 'ARGUMENT' },
  });
  await expect(describeSchema('core', [])).rejects.toMatchObject({
    code: RetikzCliErrorCode.Argument,
    details: { exitCode: 2, receiptCode: 'ARGUMENT' },
  });
  await expect(untypedDescribeSchema('core', 'node', { path: 'style', paths: ['layout'] })).rejects.toMatchObject({
    code: RetikzCliErrorCode.Argument,
    details: { exitCode: 2, receiptCode: 'ARGUMENT' },
  });
});

test('second-stage composite ZodError preserves JSON Pointer path & schema hint, non-JSON stderr prints hints, and TeX warnings advise --tex', async () => {
  // 1. Second-stage layout composite validation returns exact JSON Pointer + retikz schema hint.
  const badFlex = JSON.stringify({
    type: 'scene',
    version: 1,
    children: [{ namespace: 'layout', type: 'flex', direction: 'diagonal', children: [] }],
  });
  const receipt = await cli(['validate', '-'], 3, badFlex);
  expect(receipt.errors[0]).toMatchObject({
    code: 'IR_SCHEMA',
    path: '/children/0/direction',
    hint: expect.stringContaining('retikz schema layout flex --path direction'),
  });

  // 2. Non-JSON stderr prints the actionable hint.
  const { run: runCommand } = await import('../src/run.js');
  let stderr = '';
  const code = await runCommand(['validate', '-'], {
    stdin: Readable.from([badFlex]),
    stdout: () => {},
    stderr: chunk => {
      stderr += chunk;
    },
  });
  expect(code).toBe(3);
  expect(stderr).toContain('/children/0/direction');
  expect(stderr).toContain('retikz schema layout flex --path direction');

  // 3. Explicit TeX segment without --tex attaches a --tex CLI hint on TEX_LOWERER_MISSING.
  const texScene = JSON.stringify({
    type: 'scene',
    version: 1,
    children: [{ type: 'node', position: [0, 0], text: [{ segments: [{ tex: 'x^2' }] }] }],
  });
  const texReceipt = await cli(['validate', '-'], 0, texScene);
  expect(texReceipt.warnings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: 'TEX_LOWERER_MISSING',
        hint: expect.stringContaining('--tex'),
      }),
    ]),
  );

  // 4. renderPng collects canvas unsupported warnings without leaking to console.warn.
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const imgScene = prepareDiagram({
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'node',
          position: [0, 0],
          style: { fill: { kind: 'image', href: 'https://example.com/demo.png' } },
        },
      ],
    });
    const png = await renderPng(imgScene);
    expect(png.warnings.length).toBeGreaterThan(0);
    expect(png.warnings[0]?.code).toBe('CANVAS_PAINT_WARN');
    expect(warnSpy).not.toHaveBeenCalled();
  } finally {
    warnSpy.mockRestore();
  }
});

test('validate/render receipts include layout bounds, Node API accepts custom definitions, and reconciler depth overflow exits 3', async () => {
  const { defineMark } = await import('@retikz/core');

  // 1. validate receipt includes compiled scene layout bounds.
  const simple = JSON.stringify({
    type: 'scene',
    version: 1,
    children: [{ type: 'node', position: [10, 20], text: 'Box' }],
  });
  const receipt = await cli(['validate', '-'], 0, simple);
  expect(receipt.data.layout).toMatchObject({
    x: expect.any(Number),
    y: expect.any(Number),
    width: expect.any(Number),
    height: expect.any(Number),
  });
  expect(receipt.data.layout.width).toBeGreaterThan(0);

  // 2. Node API prepareDiagram / renderSvg accept custom definitions on top of built-ins.
  const customMark = defineMark({
    name: 'customBadge',
    emit: () => [{ type: 'ellipse', cx: 5, cy: 5, rx: 3, ry: 3, fill: '#22c55e' }],
  });
  const svg = renderSvg(
    {
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [60, 0] },
          ],
          marks: [{ position: 0.5, shape: 'customBadge' }],
        },
      ],
    },
    { definitions: { marks: [customMark] } },
  );
  expect(svg).toContain('#22c55e');

  // 3. Reconciler composite nesting overflow (RetikzReconcilerError) classifies as exit 3 input error.
  let nested: Record<string, unknown> = { type: 'node', position: [0, 0], text: 'leaf' };
  for (let i = 0; i < 40; i++) {
    nested = { namespace: 'layout', type: 'flex', children: [{ kind: 'flex', child: nested }] };
  }
  const deepReceipt = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({ type: 'scene', version: 1, children: [nested] }),
  );
  expect(deepReceipt.errors[0]?.code).toBe('RECONCILER_COMPILE_ERROR');
  expect(deepReceipt.errors[0]?.message).toContain('COMPOSITE_NEST_TOO_DEEP');
});

test('CLI 静态 SVG 导出走 Static 模式：含唯一 xmlns、无 data-retikz-id、正净收益重复箭头复用且交互轨道产出 SVG_ANIMATION_WARN', () => {
  const longArrow = {
    shape: 'customLongArrow',
    baseSize: 10,
    refX: 8,
    markerWidth: 6,
    markerHeight: 6,
    marker: [
      {
        type: 'path' as const,
        commands: [
          { kind: 'move' as const, to: [0, 0] as [number, number] },
          ...Array.from({ length: 18 }, (_, i) => ({
            kind: 'line' as const,
            to: [i + 1, (i % 3) + 1] as [number, number],
          })),
          { kind: 'close' as const },
        ],
        fill: { kind: 'contextStroke' as const },
        stroke: { kind: 'contextStroke' as const },
        strokeWidth: 1,
      },
    ],
  };
  const prepared = prepareDiagram({
    type: 'scene',
    version: 1,
    children: [
      {
        type: 'node',
        id: 'named-box',
        position: [40, 40],
        text: 'Hello',
        animations: [
          {
            property: 'opacity',
            duration: 200,
            trigger: { onEvent: 'click' },
            keyframes: [
              { at: 0, value: 0.2 },
              { at: 1, value: 1 },
            ],
          },
        ],
      },
    ],
  });
  prepared.scene.primitives.push(
    {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [40, 0] },
      ],
      stroke: '#111',
      arrowEnd: longArrow,
    },
    {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 20] },
        { kind: 'line', to: [40, 20] },
      ],
      stroke: '#00f',
      arrowEnd: longArrow,
    },
  );

  const rendered = renderPrepared(prepared);
  expect(rendered.mediaType).toBe('image/svg+xml');
  expect(rendered.content).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect((rendered.content.match(/xmlns=/g) ?? []).length).toBe(1);
  expect(rendered.content).not.toContain('data-retikz-id=');
  expect(rendered.content).not.toContain('data-retikz-anim=');
  expect(rendered.content.match(/<use /g)).toHaveLength(2);
  expect(rendered.warnings).toEqual([
    expect.objectContaining({ code: 'SVG_ANIMATION_WARN', message: expect.any(String) }),
  ]);
});

test('schema core scene --path theme fits budget; validate/render support scene.theme tokens and self-healing diagnostics', async () => {
  const themeQuery = await cli(['schema', 'core', 'scene', '--path', 'theme']);
  expect(JSON.stringify(themeQuery.data).length).toBeLessThan(8000);
  expect(themeQuery.data.schema).toBeDefined();

  const themedScene = {
    type: 'scene',
    version: 1,
    theme: {
      mode: 'dark',
      tokens: {
        color: { custom: { brand: '#ff5500' } },
        spacing: 6,
      },
    },
    children: [
      {
        type: 'node',
        id: 'themed',
        position: [60, 60],
        text: 'Themed',
        style: {
          fill: '$color.custom.brand',
          stroke: '$palette.categorical.0',
          strokeWidth: '$stroke.normal',
          shadow: '$shadow.sm',
        },
        layout: { padding: '$spacing.md' },
      },
    ],
  };

  const validated = await cli(['validate', '-'], 0, JSON.stringify(themedScene));
  expect(validated.ok).toBe(true);
  const prepared = prepareDiagram(themedScene);
  const rendered = renderPrepared(prepared);
  expect(rendered.content).toContain('#ff5500');

  // Invalid $shadow.xxl suggests closest preset ($shadow.xl)
  const invalidShadow = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      children: [{ type: 'node', position: [0, 0], text: 'A', style: { shadow: '$shadow.xxl' } }],
    }),
  );
  expect(invalidShadow.errors[0].message).toContain("Did you mean '$shadow.xl'");

  // Legacy bare shadow preset 'md' suggests '$shadow.md'
  const legacyShadow = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      children: [{ type: 'node', position: [0, 0], text: 'A', style: { shadow: 'md' } }],
    }),
  );
  expect(legacyShadow.errors[0].message).toContain("Did you mean '$shadow.md'");

  // Missing custom color token & out-of-bounds palette index fail at compile/validate with actionable messages
  const missingCustom = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      theme: { tokens: { color: { custom: { brand: '#112233' } } } },
      children: [{ type: 'node', position: [0, 0], text: 'A', style: { fill: '$color.custom.missing' } }],
    }),
  );
  expect(missingCustom.errors[0].message).toContain('$color.custom.missing');
  expect(missingCustom.errors[0].message).toContain('brand');

  const invalidPalette = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      children: [{ type: 'node', position: [0, 0], text: 'A', style: { fill: '$palette.categorical.99' } }],
    }),
  );
  expect(invalidPalette.errors[0].message).toContain('$palette.categorical.99');
});

test('T07-12: CLI schema / validate / render cover theme.defaults, path.mark, label spacing tokens, and reset boundary', async () => {
  const defaultsPath = (await cli(['schema', 'core', 'scene', '--path', 'theme.defaults'])).data;
  expect(defaultsPath.schema).toBeDefined();
  expect(JSON.stringify(defaultsPath.schema)).toContain('node');
  expect(JSON.stringify(defaultsPath.schema)).toContain('path');
  expect(JSON.stringify(defaultsPath.schema)).not.toContain('"reset"');

  const markPath = (await cli(['schema', 'core', 'scene', '--path', 'theme.defaults.path.mark'])).data;
  expect(markPath.schema).toBeDefined();
  expect(JSON.stringify(markPath.schema)).toContain('positionMode');

  const validScene = JSON.stringify({
    type: 'scene',
    version: 1,
    theme: {
      tokens: { spacing: 5 },
      defaults: {
        node: {
          style: { fill: '$color.background.surface', stroke: '$color.emphasis.primary' },
          label: { distance: '$spacing.xl' },
        },
        path: {
          label: { distance: '$spacing.md', gap: '$spacing.sm' },
          mark: { shape: 'circle', color: '$color.emphasis.primary', scale: 1.5 },
        },
      },
    },
    children: [
      { type: 'node', id: 'a', position: [0, 0], text: 'A', label: { text: 'Cap', position: 'top' } },
      {
        type: 'path',
        marks: [{ position: 0.5 }],
        label: { text: 'Edge' },
        children: [
          { type: 'step', kind: 'move', to: [0, 40] },
          { type: 'step', kind: 'line', to: [80, 40] },
        ],
      },
    ],
  });

  await cli(['validate', '-'], 0, validScene);
  const svgOut = await renderSvg(JSON.parse(validScene));
  expect(svgOut).toContain('<svg');
  expect(svgOut).not.toContain('$color.');
  expect(svgOut).not.toContain('$spacing.');

  // theme.defaults.reset must be rejected at schema validation
  const invalidReset = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      theme: { defaults: { reset: true } },
      children: [],
    }),
  );
  expect(invalidReset.errors.length).toBeGreaterThan(0);

  // Invalid $spacing.xxl in node.label.distance fails with actionable suggestion
  const invalidSpacing = await cli(
    ['validate', '-'],
    3,
    JSON.stringify({
      type: 'scene',
      version: 1,
      children: [{ type: 'node', position: [0, 0], label: { text: 'Bad', distance: '$spacing.xxl' } }],
    }),
  );
  expect(invalidSpacing.errors[0].message).toContain('$spacing.xxl');
});
