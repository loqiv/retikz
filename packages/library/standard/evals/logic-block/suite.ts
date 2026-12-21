import { LogicBlockSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const logicBlockSuite = subject(LogicBlockSchema, cases);
