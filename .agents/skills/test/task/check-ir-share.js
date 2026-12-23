import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { SceneSchema } from '../../../../packages/kernel/core/src/index.ts';
import { parseInlineSegments } from '../../../../packages/kernel/core/src/resolve/text/inline.ts';
import {
  extensionArrowDefinitions,
  extensionBoundaryDefinitions,
  extensionClipDefinitions,
  extensionMarkDefinitions,
  extensionPatternDefinitions,
  extensionShapeDefinitions,
  ribbonPathDefinition,
} from '../../../../packages/library/extension/src/index.ts';

/** @param {string} file */
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
/** @param {unknown} value */
const bytes = value => Buffer.byteLength(JSON.stringify(value));
const primitives = new Set(['node', 'coordinate', 'scope', 'path']);
/** @param {readonly {name: string}[]} definitions @param {unknown} name */
const named = (definitions, name) => definitions.some(definition => definition.name === name);
/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** @param {Record<string, unknown>} value @param {string[]} keys */
const only = (value, keys) => Object.keys(value).every(key => keys.includes(key));

/** 只扣除单个目标组件的平移外壳，绝不扣除子树。
 * @param {Record<string, unknown>} scope
 * @param {string} target
 */
function placementBytes(scope, target) {
  const { children, position, transforms } = scope;
  if (scope.type !== 'scope' || !Array.isArray(children) || children.length !== 1 || children[0]?.namespace !== target)
    return 0;
  const offset =
    only(scope, ['type', 'children', 'position']) &&
    Array.isArray(position) &&
    position.length === 2 &&
    position.every(Number.isFinite);
  const translation =
    only(scope, ['type', 'children', 'transforms']) &&
    Array.isArray(transforms) &&
    transforms.length === 1 &&
    transforms[0]?.kind === 'translate';
  return offset || translation ? bytes(scope) - bytes(children[0]) : 0;
}

/** @param {Record<string, unknown>} node */
function plainBox(node) {
  return (
    node.type === 'node' &&
    (!node.shape || node.shape === 'rectangle') &&
    only(node, ['type', 'position', 'layout', 'style', 'shape', 'id', 'text', 'cornerRadius']) &&
    (node.text === undefined || (typeof node.text === 'string' && !node.text.includes('$')))
  );
}

/** 只认连续的开放路线，不能把手绘轮廓或拼进第二条线的装饰算作载体。
 * @param {Record<string, unknown>} path
 */
function openRoute(path) {
  const { children } = path;
  return (
    path.type === 'path' &&
    Array.isArray(children) &&
    children.length > 1 &&
    children.every(
      (s, i) => s.type === 'step' && (i === 0 ? s.kind === 'move' : ['line', 'curve', 'cubic', 'arc'].includes(s.kind)),
    )
  );
}

/** 扩展值仍按注册表单独计量。仅识别直接承载它的无文字节点、开放路径与裁剪外壳。
 * @param {Record<string, unknown>} item
 */
function providerHost(item) {
  if (item.type === 'node')
    return !item.text && only(item, ['type', 'position', 'layout', 'style', 'shape', 'boundary', 'id', 'cornerRadius']);
  if (item.type === 'scope') return !!item.clip && only(item, ['type', 'clip', 'children', 'position', 'id']);
  if (!openRoute(item) || !only(item, ['type', 'children', 'style', 'arrow', 'marks', 'kind', 'kindOptions', 'id']))
    return false;
  if (
    isRecord(item.arrow) &&
    Object.entries(item.arrow).some(([k, v]) => fieldOwner(item, k, v, 'core') !== 'extension')
  )
    return false;
  return !Array.isArray(item.marks) || item.marks.every(m => fieldOwner(item, 'marks', m, 'core') === 'extension');
}

/** Legend 的 label 必须是绘图子项。只排除由图例定位的纯文本载体，不豁免自由文本或装饰。
 * @param {Record<string, unknown>} label
 */
function isLegendText(label) {
  const { position, style = {}, layout = {} } = label;
  return (
    label.type === 'node' &&
    typeof label.text === 'string' &&
    !label.text.includes('$') &&
    only(label, ['type', 'text', 'position', 'style', 'layout']) &&
    Array.isArray(position) &&
    position.length === 2 &&
    position.every(n => n === 0) &&
    isRecord(layout) &&
    only(layout, ['padding']) &&
    isRecord(style) &&
    only(style, ['textColor', 'font', 'fill', 'stroke']) &&
    (style.fill === undefined || style.fill === 'none') &&
    (style.stroke === undefined || style.stroke === 'none')
  );
}

/**
 * 提供者没有独立 namespace。只转移它实现的值，不把整条路径或整个节点算给扩展。
 * @param {Record<string, unknown>} parent
 * @param {string} key
 * @param {unknown} value
 * @param {string} owner
 */
function fieldOwner(parent, key, value, owner) {
  const props = isRecord(value) ? value : {};
  if (key === 'tex' && typeof value === 'string') return 'tex';
  if (key === 'clip' && extensionClipDefinitions.some(d => d.kind === props.kind)) return 'extension';
  if (key === 'boundary' && named(extensionBoundaryDefinitions, props.type ?? value)) return 'extension';
  if (key === 'shape' && named(extensionShapeDefinitions, props.type ?? value)) return 'extension';
  if (props.kind === 'pattern' && named(extensionPatternDefinitions, props.shape)) return 'extension';
  if (key === 'marks' && named(extensionMarkDefinitions, props.shape)) return 'extension';
  if ((key === 'start' || key === 'end') && named(extensionArrowDefinitions, props.shape)) return 'extension';
  if (parent.type === 'path' && parent.kind === ribbonPathDefinition.name && (key === 'kind' || key === 'kindOptions'))
    return 'extension';
  if (typeof props.type === 'string') {
    if (typeof props.namespace === 'string') return props.namespace;
    if (primitives.has(props.type)) return 'core';
  }
  return owner;
}

/** @param {import('../../../../packages/kernel/core/src/index.ts').IRScene} scene @param {string} target */
export function measure(scene, target) {
  if (!SceneSchema.safeParse(scene).success || !scene.children.length) {
    throw new Error('需要已通过 CLI 校验的非空终版 Scene');
  }
  const totalBytes = bytes(scene.children) + (scene.animations ? bytes(scene.animations) : 0);
  const byOwner = new Map([['core', totalBytes]]);
  const excludedBytes = {
    placement: 0,
    legendText: 0,
    layoutContent: 0,
    providerHost: 0,
    clipContent: 0,
    portLines: 0,
  };
  const ports = new Set(
    scene.children
      .filter(n => n.type === 'node' && n.id && fieldOwner(n, 'boundary', n.boundary, 'core') === 'extension')
      .map(n => n.id),
  );

  /** 仅在归属改变时从父级扣除整棵子树，再递归分摊其内部的跨包内容。
   * @param {string} from @param {string} to @param {number} size
   */
  function transfer(from, to, size) {
    byOwner.set(from, (byOwner.get(from) ?? 0) - size);
    byOwner.set(to, (byOwner.get(to) ?? 0) + size);
  }

  /** @param {unknown} value @param {string} owner @param {string} key @param {Record<string, unknown>} parent */
  function visit(value, owner, key, parent, inLegend = false) {
    if (key === 'data' || value == null) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, owner, key, parent, inLegend);
      return;
    }
    if (key === 'text' && typeof value === 'string' && value.includes('$')) {
      for (const segment of parseInlineSegments(value, true).segments) {
        if ('tex' in segment) transfer(owner, 'tex', bytes(segment.tex) - 2);
      }
      return;
    }
    const next = fieldOwner(parent, key, value, owner);
    if (next !== owner) transfer(owner, next, bytes(value));
    if (isRecord(value)) {
      const before = byOwner.get('extension') ?? 0;
      const legend = value.type ? value.namespace === 'standard' && value.type === 'legend' : inLegend;
      for (const [field, child] of Object.entries(value)) visit(child, next, field, value, legend);
      if (next !== 'core' || !primitives.has(String(value.type))) return;
      if (target === 'standard' || target === 'layout') excludedBytes.placement += placementBytes(value, target);
      if (target === 'standard' && inLegend && key === 'label' && isLegendText(value))
        excludedBytes.legendText += bytes(value);
      const provided = (byOwner.get('extension') ?? 0) - before;
      if (
        target === 'layout' &&
        owner === 'layout' &&
        (key === 'child' || key === 'slots') &&
        !provided &&
        plainBox(value) &&
        Array.isArray(value.position) &&
        value.position.every(n => n === 0)
      ) {
        excludedBytes.layoutContent += bytes(value);
      }
      if (target !== 'extension' || owner !== 'core') return;
      if (
        value.type === 'scope' &&
        Array.isArray(value.children) &&
        providerHost(value) &&
        fieldOwner(value, 'clip', value.clip, 'core') === 'extension'
      ) {
        excludedBytes.providerHost += bytes(value) - bytes(value.clip) - bytes(value.children);
      } else if (value.type !== 'scope' && provided && providerHost(value)) {
        excludedBytes.providerHost += bytes(value) - provided;
      } else if (
        !provided &&
        !value.text &&
        plainBox(value) &&
        parent.type === 'scope' &&
        fieldOwner(parent, 'clip', parent.clip, 'core') === 'extension'
      ) {
        excludedBytes.clipContent += bytes(value);
      } else if (
        !provided &&
        openRoute(value) &&
        only(value, ['type', 'children', 'style', 'id']) &&
        Array.isArray(value.children) &&
        value.children.length === 2 &&
        value.children[1].kind === 'line' &&
        value.children.some(s => isRecord(s.to) && only(s.to, ['id']) && ports.has(s.to.id))
      ) {
        excludedBytes.portLines += bytes(value);
      }
    }
  }

  visit(scene.children, 'core', 'children', scene);
  const targetBytes = byOwner.get(target) ?? 0;
  const effectiveBytes = totalBytes - Object.values(excludedBytes).reduce((sum, n) => sum + n, 0);
  if (effectiveBytes < targetBytes || effectiveBytes <= 0) throw new Error('必要载体字节与目标包字节重叠');
  return {
    totalBytes,
    targetBytes,
    bytesByOwner: Object.fromEntries(byOwner),
    rawShare: targetBytes / totalBytes,
    excludedBytes,
    effectiveBytes,
    share: targetBytes / effectiveBytes,
    design: targetBytes * 10 >= effectiveBytes * 9 ? 'pass' : 'design_failed',
  };
}

/** @param {string} taskFile @param {string[]} files */
function check(taskFile, files) {
  if (!taskFile || !files.length) throw new Error('用法：check-ir-share.js <包目录/tasks/题目.json> <终版.json> ...');
  const directory = dirname(resolve(taskFile));
  const { name } = readJson(resolve(directory, '../package.json'));
  const { id, packages } = readJson(taskFile);
  if (basename(directory) !== 'tasks' || !name.startsWith('@retikz/') || !packages.includes(name) || !id) {
    throw new Error('题目必须位于出题包的 tasks 目录，并声明该包');
  }
  const target = name.slice('@retikz/'.length);
  const results = files.map(file => {
    try {
      return { file, ...measure(readJson(file), target) };
    } catch (error) {
      return { file, design: 'unknown', error: String(error) };
    }
  });
  const failed = results.some(result => result.design === 'design_failed');
  const unknown = results.some(result => result.design === 'unknown');
  const taskAndPrompt = failed ? 'design_failed' : unknown ? 'unknown' : 'pass';
  console.log(JSON.stringify({ id, package: name, taskAndPrompt, results }));
  return failed ? 1 : unknown ? 2 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = check(process.argv[2], process.argv.slice(3));
  } catch (error) {
    console.error(String(error));
    process.exitCode = 2;
  }
}
