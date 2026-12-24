import { readFileSync } from 'node:fs';

const geometry = new Set(['position', 'to', 'from', 'control', 'control1', 'control2', 'offset', 'target']);

/** 仅记录作者输入的写法；坐标是否可替代须回查题面、引用目标和生成过程。
 * @param {unknown} value
 */
function form(value) {
  if (Array.isArray(value)) {
    if (value.length === 2 && value.every(Number.isFinite)) return value.every(n => n === 0) ? '[0,0]' : '[x,y]';
    return 'array';
  }
  if (!value || typeof value !== 'object') return value === null ? 'null' : typeof value;
  if ('kind' in value && typeof value.kind === 'string') return; // 由 visit 统一记录判别字段
  return '{' + Object.keys(value).sort().join(',') + '}';
}

/** 按组件与字段聚合，保留首例 JSON Pointer；不把业务数据解释为绘图指令。
 * @param {string} file
 */
function inspect(file) {
  const scene = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (scene?.type !== 'scene' || !Array.isArray(scene.children)) throw new Error('需要作者 Scene IR');
  /** @type {Map<string, {count: number, first: string}>} */
  const facts = new Map();
  /** @param {string} key @param {string} pointer */
  function record(key, pointer) {
    const fact = facts.get(key);
    if (fact) fact.count++;
    else facts.set(key, { count: 1, first: pointer });
  }

  /** @param {unknown} value @param {string} field @param {string} pointer */
  function visit(value, field, pointer) {
    if (Array.isArray(value)) {
      value.forEach((item, i) => visit(item, field, pointer + '/' + i));
      return;
    }
    if (!value || typeof value !== 'object') return;
    const obj = /** @type {Record<string, unknown>} */ (value);
    if (typeof obj.type === 'string') {
      field = typeof obj.namespace === 'string' ? obj.namespace + '.' + obj.type : obj.type;
      record(field, pointer);
    }
    if (typeof obj.kind === 'string') record(field + ':' + obj.kind, pointer);
    for (const [key, child] of Object.entries(obj)) {
      const path = pointer + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1');
      const name = field + '.' + key;
      if (key === 'data') {
        record(name, path);
        continue;
      }
      if (geometry.has(key) || (obj.kind === 'grid' && (key === 'row' || key === 'column'))) {
        const syntax = form(child);
        if (syntax) record(name + '=' + syntax, path);
      }
      if ((key === 'shape' || key === 'boundary') && typeof child === 'string') record(name + ':' + child, path);
      visit(child, name, path);
    }
  }
  visit(scene, '', '');
  return { file, facts: Object.fromEntries(facts) };
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('用法：node inspect-authoring.js <作者 IR 文件> ...');
  process.exitCode = 2;
} else {
  const results = files.map(file => {
    try {
      return inspect(file);
    } catch (error) {
      process.exitCode = 2;
      return { file, error: String(error) };
    }
  });
  console.log(JSON.stringify(results));
}
