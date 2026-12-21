import { StarSchema } from '@retikz/standard/shape';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const starSuite = subject(StarSchema, cases);
