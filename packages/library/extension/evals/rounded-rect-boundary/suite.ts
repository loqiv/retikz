import { RoundedRectBoundaryParamsSchema } from '@retikz/extension';

import { subject } from '../subject';
import { cases } from './cases/parameters.eval';

export const suite = subject(RoundedRectBoundaryParamsSchema, cases);
