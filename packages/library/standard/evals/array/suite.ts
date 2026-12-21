import { ArraySchema } from '@retikz/standard/collection';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const arraySuite = subject(ArraySchema, cases);
