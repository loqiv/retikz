import { LegendSchema } from '@retikz/standard/presentation';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const legendSuite = subject(LegendSchema, cases);
