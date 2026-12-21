import { GridSchema } from '@retikz/standard/presentation';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const gridSuite = subject(GridSchema, cases);
