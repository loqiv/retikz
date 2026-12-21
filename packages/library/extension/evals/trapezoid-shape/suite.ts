import { trapezoidShapeDefinition } from '@retikz/extension';

import { subject } from '../subject';
import { cases } from './cases/parameters.eval';

export const suite = subject(trapezoidShapeDefinition.paramsSchema, cases);
