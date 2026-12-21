import { AxesSchema } from '@retikz/standard/presentation';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const axesSuite = subject(AxesSchema, cases);
