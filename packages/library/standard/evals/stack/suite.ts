import { StackSchema } from '@retikz/standard/collection';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const stackSuite = subject(StackSchema, cases);
