import { array, string, union } from 'zod';
import type { RefinementCtx, ZodType, infer as ZodInfer } from 'zod';

/** 单个类名的字符约束，保留键另行排除 */
export const CLASS_NAME_PATTERN = /^[^\s.$]+$/;

/** 复合默认通道由非空命名空间和类型名组成 */
export const COMPOSITE_DEFAULT_KEY_PATTERN = /^[^:\s$]+:[^:\s$]+$/;

/** 生成面向作者的非法类名诊断文案 */
export const describeClassNameError = (value: unknown): string =>
  typeof value === 'string' && /\s/.test(value)
    ? 'Class names cannot contain whitespace. Use an array such as ["a", "b"] for multiple classes.'
    : 'Expected a non-empty class name without whitespace, "." or "$"; "__proto__" is reserved.';

/** 检查类名格式及保留键 */
export const isValidClassName = (value: unknown): value is IRClassName =>
  typeof value === 'string' && value !== '__proto__' && CLASS_NAME_PATTERN.test(value);

/** 收窄符合运行时格式的复合默认键 */
export const isValidCompositeDefaultKey = (key: string): key is CompositeDefaultKey =>
  COMPOSITE_DEFAULT_KEY_PATTERN.test(key);

/** 在 Zod 丢弃原型键之前拒绝该自有属性 */
export const rejectPrototypeKey = <TValue>(value: TValue, context: RefinementCtx): TValue => {
  if (value !== null && typeof value === 'object' && Object.hasOwn(value, '__proto__')) {
    context.addIssue({ code: 'custom', path: ['__proto__'], message: 'The key "__proto__" is reserved.' });
  }
  return value;
};

/** 单个语义类名 */
export const ClassNameSchema = string()
  .regex(CLASS_NAME_PATTERN, { error: issue => describeClassNameError(issue.input) })
  .refine(name => name !== '__proto__', { error: describeClassNameError('__proto__') })
  .meta({ not: { const: '__proto__' }, description: 'A single class name. "__proto__" is reserved.' });

/** 单个类名或按优先级递增的类名列表 */
export const ClassValueSchema = union([ClassNameSchema, array(ClassNameSchema)]).describe(
  'Semantic class or ordered classes. Later entries override earlier ones. Unknown names remain tags.',
);

/** 由组件声明 defaultsSchema 后可用的默认通道键 */
export const CompositeDefaultKeySchema = string()
  .regex(COMPOSITE_DEFAULT_KEY_PATTERN, {
    error: 'Expected a composite default key in "namespace:type" form without whitespace or "$".',
  })
  .describe('Composite default channel in namespace:type form.') as ZodType<CompositeDefaultKey, CompositeDefaultKey>;

/** 区分大小写的类名 */
export type IRClassName = ZodInfer<typeof ClassNameSchema>;

/** 单个类名或保留顺序与重复项的类名列表 */
export type IRClassValue = ZodInfer<typeof ClassValueSchema>;

/** 复合组件默认通道键 */
export type CompositeDefaultKey = `${string}:${string}`;
