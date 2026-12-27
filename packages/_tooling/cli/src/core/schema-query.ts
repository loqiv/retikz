/** JSON Schema 节点对象 */
export type JsonSchemaObject = {
  $ref?: string;
  $defs?: Record<string, JsonSchemaObject>;
  properties?: Record<string, boolean | JsonSchemaObject>;
  required?: Array<string>;
  additionalProperties?: boolean | JsonSchemaObject;
  propertyNames?: boolean | JsonSchemaObject;
  items?: boolean | JsonSchemaObject | Array<boolean | JsonSchemaObject>;
  prefixItems?: Array<boolean | JsonSchemaObject>;
  anyOf?: Array<JsonSchemaObject>;
  oneOf?: Array<JsonSchemaObject>;
  allOf?: Array<JsonSchemaObject>;
  not?: boolean | JsonSchemaObject;
  [key: string]: unknown;
};

type SchemaBranch = {
  node: JsonSchemaObject;
  replace: (reference: JsonSchemaObject) => void;
  reference?: JsonSchemaObject;
};

type SchemaRecursion = {
  pointers: WeakMap<JsonSchemaObject, string>;
  edges: Set<{ $ref: string }>;
};

const UNION_KEYWORDS = ['anyOf', 'oneOf', 'allOf'] as const;

const ARRAY_KEYWORDS = [...UNION_KEYWORDS, 'prefixItems', 'items'] as const;

/** 为两处引用、定义名和包装留出空间，短标量直接内联 */
const MIN_SHARED_SCHEMA_LENGTH = 80;

const asObject = (schema: boolean | JsonSchemaObject): JsonSchemaObject =>
  typeof schema === 'boolean' ? (schema ? {} : { not: {} }) : schema;

/** 只遍历视图中的子 Schema，不处理 default、enum 等关键字里的作者数据 */
const visitSchemaChildren = (
  node: JsonSchemaObject,
  visit: (child: JsonSchemaObject, replace: SchemaBranch['replace']) => void,
) => {
  for (const key of ARRAY_KEYWORDS) {
    const children = node[key];
    if (Array.isArray(children)) {
      children.forEach((child, index) => {
        if (typeof child === 'object')
          visit(child, reference => {
            children[index] = reference;
          });
      });
    }
  }
  const fields = node.properties;
  if (fields) {
    for (const [key, child] of Object.entries(fields)) {
      if (typeof child === 'object')
        visit(child, reference => {
          fields[key] = reference;
        });
    }
  }
  for (const key of ['items', 'additionalProperties', 'propertyNames'] as const) {
    const child = node[key];
    if (typeof child === 'object' && !Array.isArray(child))
      visit(child, reference => {
        node[key] = reference;
      });
  }
};

/** 仅把投影生成的递归回边转成相对位置比较，不改写示例、默认值中的同名键 */
const getBranchKey = (node: JsonSchemaObject, recursion: SchemaRecursion) => {
  const pointer = recursion.pointers.get(node);
  if (!pointer) return JSON.stringify(node);
  // 只有指向本子树的回边能随定义移动，不能把外部祖先或相邻下标误当成本地目标
  return JSON.stringify(node, (_, value) =>
    value?.$ref && recursion.edges.has(value) && (value.$ref === pointer || value.$ref.startsWith(pointer + '/'))
      ? { $ref: '@' + value.$ref.slice(pointer.length) }
      : value,
  );
};

/** 等嵌套定义全部确定后，从原目标向上找最近的迁移点，避免父定义先移动使子定义的回边失效 */
const relocateSchemaEdges = (recursion: SchemaRecursion, locations: Map<string, string>) => {
  if (!locations.size) return;
  for (const edge of recursion.edges) {
    let pointer = edge.$ref;
    while (pointer !== '#') {
      const location = locations.get(pointer);
      if (location) {
        edge.$ref = location + edge.$ref.slice(pointer.length);
        break;
      }
      pointer = pointer.slice(0, pointer.lastIndexOf('/'));
    }
  }
};

/** 在相同分支已合并后再提取公共对象，保留各使用处的描述和原有引用 */
const shareDescribedObjects = (
  branches: Iterable<SchemaBranch>,
  definitions: Record<string, JsonSchemaObject>,
  recursion: SchemaRecursion,
) => {
  const objectMap = new Map<string, SchemaBranch>();
  let count = 0;
  for (const branch of branches) {
    if (!branch.node.properties || typeof branch.node.description !== 'string' || recursion.pointers.has(branch.node))
      continue;
    const { description, ...structure } = branch.node;
    const key = JSON.stringify(structure);
    // 两个带说明的 allOf 包装比直接引用占用更多字符。
    if (key.length < 2 * MIN_SHARED_SCHEMA_LENGTH) continue;
    const first = objectMap.get(key);
    if (!first) {
      objectMap.set(key, { node: branch.node, replace: branch.replace });
      continue;
    }
    if (!first.reference) {
      const name = 'obj' + count++;
      definitions[name] = structure;
      first.reference = { $ref: '#/$defs/' + name };
      first.replace({ description: first.node.description, allOf: [first.reference] });
    }
    branch.replace({ description, allOf: [first.reference] });
  }
};

/** 共享投影后完全相同的子树。先比较父节点，避免把重复父节点内的每个字段再拆成定义 */
const shareSchemaBranches = (view: JsonSchemaObject, recursion: SchemaRecursion): JsonSchemaObject => {
  const branchMap = new Map<string, SchemaBranch>();
  const locations = new Map<string, string>();
  const definitions: Record<string, JsonSchemaObject> = {};
  let definitionCount = 0;
  const visit = (node: JsonSchemaObject, replace: SchemaBranch['replace']) => {
    const key = getBranchKey(node, recursion);
    if (key.length < MIN_SHARED_SCHEMA_LENGTH) return;
    const first = branchMap.get(key);
    if (!first) {
      branchMap.set(key, { node, replace });
      visitSchemaChildren(node, visit);
      return;
    }
    if (!first.reference) {
      const name = String(definitionCount++);
      definitions[name] = first.node;
      const location = '#/$defs/' + name;
      first.reference = { $ref: location };
      const pointer = recursion.pointers.get(first.node);
      if (pointer) locations.set(pointer, location);
      first.replace(first.reference);
      first.replace = replacement => {
        definitions[name] = replacement;
      };
    }
    replace(first.reference);
  };
  visitSchemaChildren(view, visit);
  relocateSchemaEdges(recursion, locations);
  shareDescribedObjects(branchMap.values(), definitions, recursion);
  if (Object.keys(definitions).length) view.$defs = definitions;
  return view;
};

/** Select an author property, following local references without charging a property level. */
export function selectSchema(
  root: JsonSchemaObject,
  path: string | undefined,
  depth: number,
): JsonSchemaObject | undefined {
  if (depth === 0 && path === undefined) return root;
  const { $defs: definitions = {}, ...body } = root;
  function requireSchemaDefinition(reference: string): JsonSchemaObject {
    if (reference === '#') return body;
    const key = reference.slice('#/$defs/'.length);
    if (!reference.startsWith('#/$defs/') || !Object.hasOwn(definitions, key))
      throw new Error(`Unresolved schema reference: ${reference}`);
    return definitions[key];
  }

  function resolveSchemaRef(schema: JsonSchemaObject): JsonSchemaObject {
    const visitedSet = new Set<string>();
    while (schema.$ref) {
      const { $ref, ...annotations } = schema;
      if (visitedSet.has($ref)) throw new Error(`Circular schema alias: ${$ref}`);
      visitedSet.add($ref);
      schema = { ...requireSchemaDefinition($ref), ...annotations };
    }
    return schema;
  }

  function findPropertySchemas(
    schema: JsonSchemaObject,
    key: string,
    seenSet: Set<JsonSchemaObject>,
  ): Array<JsonSchemaObject> {
    if (seenSet.has(schema)) return [];
    seenSet.add(schema);
    const node = resolveSchemaRef(schema);
    if (node.properties && Object.hasOwn(node.properties, key)) return [asObject(node.properties[key])];
    const branches = UNION_KEYWORDS.flatMap(kind => node[kind] ?? []);
    if (Array.isArray(node.items)) branches.push(...node.items.map(asObject));
    else if (typeof node.items === 'object') branches.push(node.items);
    branches.push(...(node.prefixItems ?? []).map(asObject));
    return branches.flatMap(branch => findPropertySchemas(branch, key, seenSet));
  }

  let selected: JsonSchemaObject = body;
  if (path !== undefined) {
    for (const key of path.split('.')) {
      if (!key) return undefined;
      const matches = findPropertySchemas(selected, key, new Set());
      const seenMatches = new Set<string>();
      const uniqueMatches = matches.filter(match => {
        const signature = JSON.stringify(match);
        if (seenMatches.has(signature)) return false;
        seenMatches.add(signature);
        return true;
      });
      if (!uniqueMatches.length) return undefined;
      selected = uniqueMatches.length === 1 ? uniqueMatches[0] : { anyOf: uniqueMatches };
    }
  }

  if (depth === 0) {
    // Keep only reachable definitions. In a subtree, '#' still denotes the original component.
    const reachable: Record<string, JsonSchemaObject> = Object.create(null);
    function rewriteReachableSchema(value: unknown): unknown {
      if (Array.isArray(value)) return value.map(rewriteReachableSchema);
      if (!value || typeof value !== 'object') return value;
      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => {
          if (key !== '$ref' || typeof child !== 'string') return [key, rewriteReachableSchema(child)];
          const name = child === '#' ? '__root' : child.slice('#/$defs/'.length);
          if (!Object.hasOwn(reachable, name)) {
            reachable[name] = {};
            reachable[name] = rewriteReachableSchema(requireSchemaDefinition(child)) as JsonSchemaObject;
          }
          return [key, '#/$defs/' + name];
        }),
      );
    }
    const result = rewriteReachableSchema(resolveSchemaRef(selected)) as JsonSchemaObject;
    if (Object.keys(reachable).length) result.$defs = reachable;
    return result;
  }

  // Back edges refer to the corresponding ancestor in the view, not the original $defs.
  const ancestorMap = new Map<string, string>();
  const recursion: SchemaRecursion = { edges: new Set(), pointers: new WeakMap() };
  function buildSchemaView(schema: JsonSchemaObject, levels: number, pointer: string): JsonSchemaObject {
    const reference = schema.$ref;
    const ancestor = reference && ancestorMap.get(reference);
    if (ancestor) {
      const edge = { $ref: ancestor };
      recursion.edges.add(edge);
      return edge;
    }
    const edgeStart = recursion.edges.size;
    if (reference) ancestorMap.set(reference, pointer);
    const node = resolveSchemaRef(schema);
    const { properties, required, additionalProperties, propertyNames, items, prefixItems, ...result } = node;
    for (const kind of UNION_KEYWORDS) {
      if (node[kind])
        result[kind] = node[kind].map((part, i) => buildSchemaView(part, levels, pointer + '/' + kind + '/' + i));
    }
    if (levels > 0) {
      if (properties)
        result.properties = Object.fromEntries(
          Object.entries(properties).map(([key, field]) => [
            key,
            buildSchemaView(
              asObject(field),
              levels - 1,
              pointer + '/properties/' + key.replaceAll('~', '~0').replaceAll('/', '~1'),
            ),
          ]),
        );
      if (required) result.required = required;
      if (propertyNames !== undefined)
        result.propertyNames = buildSchemaView(asObject(propertyNames), levels - 1, pointer + '/propertyNames');
      if (additionalProperties !== undefined)
        result.additionalProperties =
          typeof additionalProperties === 'boolean'
            ? additionalProperties
            : buildSchemaView(additionalProperties, levels - 1, pointer + '/additionalProperties');
      if (items !== undefined)
        result.items = Array.isArray(items)
          ? items.map((part, i) => buildSchemaView(asObject(part), levels, pointer + '/items/' + i))
          : buildSchemaView(asObject(items), levels, pointer + '/items');
      if (prefixItems)
        result.prefixItems = prefixItems.map((part, i) =>
          buildSchemaView(asObject(part), levels, pointer + '/prefixItems/' + i),
        );
    }
    if (reference) ancestorMap.delete(reference);
    if (edgeStart < recursion.edges.size) recursion.pointers.set(result, pointer);
    return result;
  }
  return shareSchemaBranches(buildSchemaView(selected, depth, '#'), recursion);
}
