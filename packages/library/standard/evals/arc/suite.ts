import { ArcSchema } from '@retikz/standard/shape';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const arcSuite = subject(ArcSchema, cases);
