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

/** 共享投影后完全相同的子树。先比较父节点，避免把重复父节点内的每个字段再拆成定义 */
const shareSchemaBranches = (view: JsonSchemaObject): JsonSchemaObject => {
  const branchMap = new Map<string, SchemaBranch>();
  const definitions: Record<string, JsonSchemaObject> = {};
  let definitionCount = 0;
  const visit = (node: JsonSchemaObject, replace: SchemaBranch['replace']) => {
    // 在替换子节点之前取完整投影，注解和递归回边的绝对指针也必须一致。
    const key = JSON.stringify(node);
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
      first.reference = { $ref: '#/$defs/' + name };
      first.replace(first.reference);
    }
    replace(first.reference);
  };
  visitSchemaChildren(view, visit);
  if (definitionCount) view.$defs = definitions;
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
      if (!matches.length) return undefined;
      selected = matches.length === 1 ? matches[0] : { anyOf: matches };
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
  function buildSchemaView(schema: JsonSchemaObject, levels: number, pointer: string): JsonSchemaObject {
    const reference = schema.$ref;
    const ancestor = reference && ancestorMap.get(reference);
    if (ancestor) return { $ref: ancestor };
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
    return result;
  }
  return shareSchemaBranches(buildSchemaView(selected, depth, '#'));
}
