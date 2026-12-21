import { InstanceBlockSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const instanceBlockSuite = subject(InstanceBlockSchema, cases);
