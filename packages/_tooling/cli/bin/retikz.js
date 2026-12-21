#!/usr/bin/env node
import { run } from '../dist/run.js';

process.exitCode = await run(process.argv.slice(2), {
  stdin: process.stdin,
  stdoutIsTTY: process.stdout.isTTY,
  stdout: text => process.stdout.write(text),
  stderr: text => process.stderr.write(text),
});
