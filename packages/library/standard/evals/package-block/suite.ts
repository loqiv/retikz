import { PackageBlockSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const packageBlockSuite = subject(PackageBlockSchema, cases);
