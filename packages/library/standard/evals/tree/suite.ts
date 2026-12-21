import { TreeSchema } from '@retikz/standard/collection';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const treeSuite = subject(TreeSchema, cases);
