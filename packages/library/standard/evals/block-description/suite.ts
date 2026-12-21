import { BlockDescriptionSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const blockDescriptionSuite = subject(BlockDescriptionSchema, cases);
