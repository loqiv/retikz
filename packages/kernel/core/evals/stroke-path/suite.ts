import { StrokePathSchema } from '../../src/schemas';
import { createEvalSuite } from '../create-suite';
import { cases } from './cases/stroke-path.eval';

/** 描边作者输入契约，直接复用无 transform 的 `StrokePathSchema` */
export const strokeAuthorSchema = StrokePathSchema;

/** 描边作者输入的提示与判分入口 */
export const suite = createEvalSuite(strokeAuthorSchema, cases);
