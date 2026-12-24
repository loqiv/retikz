import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BuiltinPath } from '../../../../packages/kernel/core/src/index.ts';
import {
  BuiltinRibbonWidthProfile,
  RibbonAlignment,
  RibbonLabelPlacement,
  RibbonMode,
  RibbonPathOptionsSchema,
  RibbonWidthInterpolation,
  RibbonWidthSchema,
  extensionArrowDefinitions,
  extensionBoundaryDefinitions,
  extensionClipDefinitions,
  extensionMarkDefinitions,
  extensionPatternDefinitions,
  extensionRibbonCapDefinitions,
  extensionShapeDefinitions,
} from '../../../../packages/library/extension/src/index.ts';
import { LayoutType } from '../../../../packages/library/layout/src/index.ts';
import { StandardBlockType } from '../../../../packages/library/standard/src/block/index.ts';
import { StandardCollectionType } from '../../../../packages/library/standard/src/collection/index.ts';
import { StandardPresentationType } from '../../../../packages/library/standard/src/presentation/index.ts';
import { StandardShapeType } from '../../../../packages/library/standard/src/shape/index.ts';

/** @param {string} path */
const read = path => JSON.parse(readFileSync(path, 'utf8'));
/** @param {string} group @param {readonly {name:string}[]} definitions */
const names = (group, definitions) => definitions.map(d => group + '.' + d.name);
const catalog = {
  standard: [StandardBlockType, StandardCollectionType, StandardPresentationType, StandardShapeType].flatMap(group =>
    Object.values(group),
  ),
  layout: Object.values(LayoutType),
  extension: [
    ...names('arrow', extensionArrowDefinitions),
    ...names('mark', extensionMarkDefinitions),
    ...names('boundary', extensionBoundaryDefinitions),
    ...names('shape', extensionShapeDefinitions),
    ...names('pattern', extensionPatternDefinitions),
    ...extensionClipDefinitions.map(d => 'clip.' + d.kind),
    ...names('ribbon', extensionRibbonCapDefinitions),
    ...[RibbonMode, RibbonAlignment, RibbonLabelPlacement, RibbonWidthInterpolation, BuiltinRibbonWidthProfile]
      .flatMap(group => Object.values(group))
      .map(name => 'ribbon.' + name),
    ...RibbonWidthSchema.options.map(option => 'ribbon.' + option.shape.kind.value),
  ],
};

/** 仅识别交付 IR 的公开组件与提供者，不扫描数据载荷、内部展开或生成器源码。
 * @param {Record<string, unknown>} scene @param {string} owner
 */
function adopted(scene, owner) {
  const used = new Set();
  /** @param {unknown} item */
  function visit(item) {
    if (Array.isArray(item)) {
      item.forEach(visit);
      return;
    }
    if (!item || typeof item !== 'object') return;
    const node = /** @type {Record<string, unknown>} */ (item);
    if (node.namespace === owner && typeof node.type === 'string') used.add(node.type);
    if (owner === 'extension' && !node.namespace) {
      if (node.type === 'node') {
        for (const key of ['shape', 'boundary']) {
          const value = node[key];
          if (typeof value === 'string') used.add(key + '.' + value);
          else if (value && typeof value === 'object' && 'type' in value) used.add(key + '.' + value.type);
        }
      }
      if (node.type === 'path' && node.kind === 'ribbon') {
        const opts = RibbonPathOptionsSchema.parse(node.kindOptions);
        used.add('ribbon.' + opts.mode);
        if (opts.mode === 'centerline') {
          const { width, start, end, align, label } = opts;
          const parts = [width.kind, align, start.cap.name, end.cap.name];
          for (const key of parts) used.add('ribbon.' + key);
          if ('name' in width) used.add('ribbon.' + width.name);
          if ('interpolation' in width) used.add('ribbon.' + width.interpolation);
          for (const l of [label].flat()) if (l) used.add('ribbon.' + l.placement);
        }
      }
      if (node.type === 'path' && (node.kind ?? BuiltinPath.Stroke) === BuiltinPath.Stroke) {
        if (node.arrow && typeof node.arrow === 'object')
          for (const tip of Object.values(node.arrow)) if (tip?.shape) used.add('arrow.' + tip.shape);
        if (Array.isArray(node.marks)) for (const mark of node.marks) used.add('mark.' + mark.shape);
      }
      if (node.type === 'scope' && node.clip) clip(node.clip);
      if (node.style && typeof node.style === 'object' && 'fill' in node.style) {
        const fill = node.style.fill;
        if (fill && typeof fill === 'object' && 'kind' in fill && fill.kind === 'pattern' && 'shape' in fill)
          used.add('pattern.' + fill.shape);
      }
    }
    visit(node.children);
    visit(node.child);
    visit(node.slots);
  }
  /** @param {unknown} value */
  function clip(value) {
    if (!value || typeof value !== 'object' || !('kind' in value)) return;
    used.add('clip.' + value.kind);
    if (
      value.kind === 'compound' &&
      'params' in value &&
      value.params &&
      typeof value.params === 'object' &&
      'children' in value.params &&
      Array.isArray(value.params.children)
    )
      value.params.children.forEach(clip);
  }
  assert(scene.type === 'scene' && Array.isArray(scene.children), '需要已校验的终版 Scene');
  visit(scene.children);
  return used;
}

const root = fileURLToPath(new URL('../../../../packages/library/', import.meta.url));
/** @type {Map<string, {pkg: string, coverage: string[]}>} */
const matrix = new Map();
for (const [pkg, keys] of Object.entries(catalog)) {
  const dir = join(root, pkg, 'tasks');
  const required = new Set(keys);
  const missing = new Set(required);
  for (const file of readdirSync(dir)
    .filter(name => name.endsWith('.json'))
    .sort()) {
    const task = read(join(dir, file));
    assert.equal(task.id, pkg + '.' + file.slice(0, -5));
    assert.deepEqual([...task.packages].sort(), ['@retikz/cli', '@retikz/core', '@retikz/' + pkg].sort());
    assert(task.prompt?.trim() && task.acceptance?.semantic?.length && task.variants?.length, task.id);
    for (const [i, variant] of task.variants.entries()) {
      const key = task.id + '#' + (i + 1);
      const { coverage, inputs = [] } = variant;
      assert(Array.isArray(coverage) && coverage.length > 0 && coverage.length === new Set(coverage).size, key);
      for (const name of coverage) {
        assert(required.has(name), key + ' 未知能力: ' + name);
        missing.delete(name);
      }
      assert(Array.isArray(inputs) && inputs.length === new Set(inputs).size, key + ' 原始输入须为不重复的文件列表');
      for (const fileName of inputs) {
        assert(/^inputs\/[\w.-]+$/.test(fileName) && statSync(join(dir, fileName)).isFile(), key + ' 输入文件无效');
        assert((task.prompt + ' ' + (variant.prompt ?? '')).includes(fileName.slice(7)), key + ' 题面未提及输入文件');
      }
      matrix.set(key, { pkg, coverage });
    }
  }
  assert.equal(missing.size, 0, pkg + ' 未覆盖: ' + [...missing].join(', '));
}
const results = [];
const args = process.argv.slice(2);
assert(args.length % 2 === 0, '用法：check-task-coverage.js [包名.题名#变体序号 终版IR.json] ...');
for (let i = 0; i < args.length; i += 2) {
  const key = args[i];
  const file = args[i + 1];
  const entry = matrix.get(key);
  assert(entry, '未知题目或变体：' + key);
  const used = adopted(read(file), entry.pkg);
  const expected = entry.coverage;
  results.push({
    key,
    file,
    used: expected.filter(name => used.has(name)),
    missing: expected.filter(name => !used.has(name)),
  });
}
console.log(JSON.stringify({ catalog, variants: Object.fromEntries(matrix), results }, null, 2));
if (results.some(r => r.missing.length)) process.exitCode = 1;
