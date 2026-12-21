import { CodeMethodSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const codeMethodSuite = subject(CodeMethodSchema, cases);
