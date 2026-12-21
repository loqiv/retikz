import { CodePropertySchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const codePropertySuite = subject(CodePropertySchema, cases);
