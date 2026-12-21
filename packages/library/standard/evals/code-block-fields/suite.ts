import { CodeBlockFieldsSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const codeBlockFieldsSuite = subject(CodeBlockFieldsSchema, cases);
