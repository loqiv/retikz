import { starShapeDefinition } from '@retikz/extension';

import { subject } from '../subject';
import { cases } from './cases/parameters.eval';

export const suite = subject(starShapeDefinition.paramsSchema, cases);
