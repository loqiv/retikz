import { ClassBlockSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const classBlockSuite = subject(ClassBlockSchema, cases);
