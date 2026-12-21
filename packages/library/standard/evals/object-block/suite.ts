import { ObjectBlockSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const objectBlockSuite = subject(ObjectBlockSchema, cases);
