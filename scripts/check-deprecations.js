import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { API } from 'typescript/sync';

const DeprecatedDiagnosticCodes = new Set([6385, 6387]);

const isTypeScriptPath = filePath => /\.(?:ts|tsx)$/.test(filePath);

const splitGitOutput = output => output.split(/\r?\n/).filter(Boolean);

const toDeprecatedDiagnostic = diagnostic => {
  const position = diagnostic.startPosition;

  return {
    column: position.character + 1,
    fileName: diagnostic.fileName,
    line: position.line + 1,
    message: diagnostic.text,
  };
};

export const collectDeprecatedDiagnostics = ({ rootNames, options }) => {
  const api = new API();
  try {
    const program = api.createProgram(rootNames, options);
    return program
      .getSuggestionDiagnostics(rootNames)
      .filter(diagnostic => DeprecatedDiagnosticCodes.has(diagnostic.code) && diagnostic.fileName !== undefined)
      .map(toDeprecatedDiagnostic);
  } finally {
    api.close();
  }
};

export const formatDeprecatedDiagnostic = diagnostic =>
  `${path.normalize(diagnostic.fileName)}:${diagnostic.line}:${diagnostic.column}: deprecated API: ${diagnostic.message}`;

export const filterTypeScriptPaths = paths => paths.filter(isTypeScriptPath);

const runGit = (args, cwd) => splitGitOutput(execFileSync('git', args, { cwd, encoding: 'utf8' }));

const loadTypeScriptConfiguration = cwd => {
  const api = new API();
  try {
    const parsed = api.parseConfigFile(path.join(cwd, 'tsconfig.json'));
    if (parsed.errors.length) throw new Error(parsed.errors.map(e => e.text).join('\n'));
    return parsed;
  } finally {
    api.close();
  }
};

const resolveRootNames = ({ changed, cwd, configuration }) => {
  if (!changed) {
    return configuration.fileNames;
  }

  const changedPaths = [
    ...runGit(['diff', '--name-only', '--diff-filter=ACMR', 'HEAD'], cwd),
    ...runGit(['ls-files', '--others', '--exclude-standard'], cwd),
  ];

  return [...new Set(filterTypeScriptPaths(changedPaths))]
    .map(filePath => path.resolve(cwd, filePath))
    .filter(existsSync);
};

export const runDeprecationCheck = ({ changed, cwd = process.cwd() }) => {
  const configuration = loadTypeScriptConfiguration(cwd);
  const rootNames = resolveRootNames({ changed, cwd, configuration });

  if (rootNames.length === 0) {
    console.log('No changed TypeScript files to check for deprecated APIs.');
    return 0;
  }

  const diagnostics = collectDeprecatedDiagnostics({ options: configuration.options, rootNames });
  if (diagnostics.length === 0) {
    console.log(`No deprecated APIs found in ${rootNames.length} TypeScript file(s).`);
    return 0;
  }

  for (const diagnostic of diagnostics) {
    console.error(formatDeprecatedDiagnostic(diagnostic));
  }

  console.error(`Found ${diagnostics.length} deprecated API use(s).`);

  return 1;
};

const isMainModule = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const args = new Set(process.argv.slice(2));
  if ([...args].some(arg => arg !== '--changed')) {
    console.error('Usage: node scripts/check-deprecations.js [--changed]');
    process.exitCode = 1;
  } else {
    process.exitCode = runDeprecationCheck({ changed: args.has('--changed') });
  }
}
