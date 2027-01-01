import { RibbonSchema } from '@retikz/standard/ribbon';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const ribbonSuite = subject(RibbonSchema, cases);
