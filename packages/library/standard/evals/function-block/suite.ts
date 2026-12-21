import { FunctionBlockSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const functionBlockSuite = subject(FunctionBlockSchema, cases);
