import type { TypeRepr } from './types';

/** Schema 类型默认展开的字符上限 */
export const MAX_SCHEMA_TYPE_CHARACTERS = 300;

/** 判断数组或可变长元组的元素类型是否需要加括号以保留运算符优先级 */
const needsArrayElementParens = (repr: TypeRepr): boolean => {
  let inner = repr;
  while (inner.kind === 'default') inner = inner.inner;
  return inner.kind === 'union' || inner.kind === 'enum' || inner.kind === 'intersection' || inner.kind === 'nullable';
};

/** 用紧凑签名衡量类型展开规模，包含匿名字段与嵌套分支 */
export const schemaTypeText = (repr: TypeRepr): string => {
  switch (repr.kind) {
    case 'primitive':
    case 'ref':
      return repr.name;
    case 'literal':
      return JSON.stringify(repr.value);
    case 'enum':
      return repr.values.map(value => JSON.stringify(value)).join(' | ');
    case 'array': {
      const elementText = schemaTypeText(repr.element);
      const wrapped = needsArrayElementParens(repr.element) ? `(${elementText})` : elementText;
      return `${wrapped}[]${repr.constraints.length ? ` (${repr.constraints.join(', ')})` : ''}`;
    }
    case 'tuple': {
      const parts = repr.elements.map(schemaTypeText);
      if (repr.rest !== undefined) {
        const restText = schemaTypeText(repr.rest);
        const wrapped = needsArrayElementParens(repr.rest) ? `(${restText})` : restText;
        parts.push(`...${wrapped}[]`);
      }

      return `[${parts.join(', ')}]`;
    }
    case 'default':
      return schemaTypeText(repr.inner);
    case 'nullable':
      return `${schemaTypeText(repr.inner)} | null`;
    case 'record':
      return `Record<${schemaTypeText(repr.key)}, ${schemaTypeText(repr.value)}>`;
    case 'union':
    case 'intersection':
      return repr.members.map(schemaTypeText).join(repr.kind === 'union' ? ' | ' : ' & ');
    case 'object':
      return `{ ${repr.fields.map(field => `${field.name}${field.optional ? '?' : ''}: ${schemaTypeText(field.type)}${field.constraints.length ? ` (${field.constraints.join(', ')})` : ''};`).join(' ')}${repr.additionalProperties ? ' [key: string]: unknown;' : ''} }`;
    case 'unknown':
      return 'unknown';
  }
};
