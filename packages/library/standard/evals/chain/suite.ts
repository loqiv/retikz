import { ChainSchema } from '@retikz/standard/collection';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const chainSuite = subject(ChainSchema, cases);
