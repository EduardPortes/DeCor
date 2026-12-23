// Sai com código 1 se algum arquivo de src/app importar uma camada que não pode.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '../src/app');
const contracts = ['data/verse-store', 'data/bible-source'];

/** `target` é `name` ou está dentro dele (pacote ou pasta). */
const isIn = (target, name) => target === name || target.startsWith(`${name}/`);

/**
 * Diz se `file` (relativo a src/app) pode importar `target`: um caminho relativo
 * a src/app quando `local`, senão o nome de um pacote.
 */
function isAllowed(file, target, local) {
  if (file === 'app.config.ts') return true;
  const layer = file.split('/')[0];

  if (contracts.includes(file.replace(/\.ts$/, ''))) return local && isIn(target, 'core');

  if (layer === 'core') {
    if (local) return isIn(target, 'core');
    return !['@angular', 'idb', 'rxjs'].some((name) => isIn(target, name));
  }
  if (layer === 'screens' || layer === 'ui') {
    return local ? !isIn(target, 'data') : !isIn(target, 'idb');
  }
  if (layer === 'use-cases') {
    if (!local) return !isIn(target, 'idb');
    if (isIn(target, 'data')) return contracts.includes(target);
    return !isIn(target, 'screens') && !isIn(target, 'ui');
  }
  return true;
}

/** Todos os módulos citados: import, export ... from, import() e tipos import(). */
function importsOf(path) {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest);
  const found = [];
  const visit = (node) => {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      specifier = node.arguments[0];
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      specifier = node.argument.literal;
    }
    if (specifier && ts.isStringLiteralLike(specifier)) found.push(specifier.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const toPosix = (path) => path.replaceAll('\\', '/');
const violations = [];

for (const name of readdirSync(appDir, { recursive: true })) {
  const file = toPosix(name);
  if (!file.endsWith('.ts') || file.endsWith('.spec.ts')) continue;
  const path = join(appDir, file);
  for (const specifier of importsOf(path)) {
    const local = specifier.startsWith('.');
    const target = local
      ? toPosix(relative(appDir, resolve(dirname(path), specifier))).replace(/\.(ts|js)$/, '')
      : specifier;
    if (!isAllowed(file, target, local)) violations.push(`${file} → ${specifier}`);
  }
}

if (violations.length > 0) {
  console.error(`Violações de camadas:\n${violations.join('\n')}`);
  process.exit(1);
}
