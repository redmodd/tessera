import { Parser } from 'acorn';
import { tsPlugin } from '@sveltejs/acorn-typescript';
import { parse, type CompileError } from 'svelte/compiler';
import { errorMessage } from '../runtime/errors.js';

/**
 * Shared parsing layer for the build-time validator and manifest generator.
 *
 * `.svelte` files go through `svelte/compiler`'s `parse`; plain JS files
 * (`course.config.js`, `_meta.js`) and the module-script fallback go through
 * acorn (with `acorn-typescript` for `as const` / `satisfies T`). Static
 * *values* are still recovered with JSON5 by the callers — only structure
 * parsing lives here.
 */

export type PropValue =
  | { kind: 'string'; value: string }
  | { kind: 'template'; raw: string }
  | { kind: 'expr'; raw: string }
  | { kind: 'bool' };

export function isLiteralTrue(prop: PropValue | undefined): boolean {
  return (
    prop?.kind === 'bool' || (prop?.kind === 'expr' && prop.raw === 'true')
  );
}

export interface ComponentMatch {
  name: string;
  props: Map<string, PropValue>;
  hasSpread: boolean;
  /** The branch it sits in of each enclosing `{#if}`, `{#each}`, `{#await}` or `{#snippet}`, keyed by that block's offset. */
  branches: ReadonlyMap<number, string>;
}

const BRANCH_KEYS: Record<string, ReadonlySet<string>> = {
  IfBlock: new Set(['consequent', 'alternate']),
  EachBlock: new Set(['body', 'fallback']),
  AwaitBlock: new Set(['pending', 'then', 'catch']),
  SnippetBlock: new Set(['body']),
};

type NamedObjectLiteral =
  { kind: 'none' } | { kind: 'invalid' } | { kind: 'literal'; text: string };

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

type ParseResult = { root: Node; error: null } | { root: null; error: string };

/**
 * Parse results keyed by source text. A run that finishes drops the entries
 * nothing has read since the last one finished, so the next run parses only
 * the sources that changed.
 */
class ParseCache {
  #entries = new Map<string, ParseResult>();
  #read = new Set<string>();

  get(
    source: string,
    parseSource: (source: string) => ParseResult,
  ): ParseResult {
    this.#read.add(source);
    let entry = this.#entries.get(source);
    if (entry === undefined) {
      entry = parseSource(source);
      this.#entries.set(source, entry);
    }
    return entry;
  }

  dropUnread(): void {
    for (const source of this.#entries.keys()) {
      if (!this.#read.has(source)) this.#entries.delete(source);
    }
    this.#read.clear();
  }
}

const rootCache = new ParseCache();
const jsModuleCache = new ParseCache();

/** Call at the end of a run that read every source, so one cut short drops nothing. */
export function dropUnreadParses(): void {
  rootCache.dropUnread();
  jsModuleCache.dropUnread();
}

function tryParse(parseSource: () => unknown): ParseResult {
  try {
    return { root: parseSource() as Node, error: null };
  } catch (error) {
    return { root: null, error: `could not parse, ${describeError(error)}` };
  }
}

/**
 * Acorn ends its message with `(line:column)`; Svelte has it only in `start`
 * and ends with a docs link. Either can quote a line break from the source.
 */
function describeError(error: unknown): string {
  const message = errorMessage(error)
    .replace(/\nhttps:\/\/svelte\.dev\/e\/\w+$/, '')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  const { start } = error as Partial<CompileError>;
  return start ? `${message} (${start.line}:${start.column})` : message;
}

function parseRoot(source: string): ParseResult {
  // Svelte drops a byte order mark, which would put every offset one off.
  return rootCache.get(source, () =>
    tryParse(() => parse(source.replace(/^\uFEFF/, ' '), { modern: true })),
  );
}

function walkNodes(
  root: Node,
  visit: (node: Node, path: readonly [Node, string][]) => void,
): void {
  const seen = new Set<object>();
  const path: [Node, string][] = [];
  const walk = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    const node = value as Node;
    visit(node, path);
    for (const key of Object.keys(node)) {
      if (key === 'type') continue;
      path.push([node, key]);
      walk(node[key]);
      path.pop();
    }
  };
  walk(root);
}

function collectComponents(
  source: string,
  root: Node,
  names: ReadonlySet<string>,
): ComponentMatch[] {
  const found: { node: Node; branches: Map<number, string> }[] = [];
  walkNodes(root, (node, path) => {
    if (node.type !== 'Component' || !names.has(node.name as string)) return;
    const branches = new Map<number, string>();
    for (const [ancestor, key] of path) {
      if (BRANCH_KEYS[ancestor.type]?.has(key))
        branches.set(ancestor.start, key);
    }
    found.push({ node, branches });
  });
  return found
    .sort((a, b) => a.node.start - b.node.start)
    .map(({ node, branches }) => readProps(source, node, branches));
}

function readProps(
  source: string,
  node: Node,
  branches: ReadonlyMap<number, string>,
): ComponentMatch {
  const props = new Map<string, PropValue>();
  let hasSpread = false;
  const attributes = (node.attributes as Node[]) ?? [];
  for (const attr of attributes) {
    if (attr.type === 'SpreadAttribute') {
      // A later attribute wins, so the spread may override every prop before it.
      props.clear();
      hasSpread = true;
      continue;
    }
    if (attr.type === 'BindDirective') {
      const expr = (attr as { expression?: Node }).expression;
      if (expr) {
        props.set(attr.name as string, {
          kind: 'expr',
          raw: source.slice(expr.start, expr.end).trim(),
        });
      }
      continue;
    }
    if (attr.type !== 'Attribute') continue;
    const name = attr.name as string;
    const value = attr.value;
    const parts = Array.isArray(value) ? (value as Node[]) : null;
    if (value === true) {
      props.set(name, { kind: 'bool' });
    } else if (parts?.every((part) => part.type === 'Text')) {
      props.set(name, {
        kind: 'string',
        value: parts.map((part) => part.data as string).join(''),
      });
    } else if (parts && parts.length > 1) {
      props.set(name, {
        kind: 'template',
        raw: source.slice(parts[0].start, parts[parts.length - 1].end),
      });
    } else {
      const tag = (parts ? parts[0] : value) as Node | null;
      if (tag?.type !== 'ExpressionTag') continue;
      const expr = tag.expression as Node;
      props.set(name, {
        kind: 'expr',
        raw: source.slice(expr.start, expr.end).trim(),
      });
    }
  }
  return { name: node.name as string, props, hasSpread, branches };
}

/**
 * Return a one-line message if `source` is not valid Svelte, else null. Lets
 * the validator surface a real syntax error itself rather than only failing
 * later in the compiler (and the compile-less CLI would otherwise miss it).
 */
export function getParseError(source: string): string | null {
  return parseRoot(source).error;
}

/**
 * Find every question/media component in a `.svelte` source, anywhere in the
 * markup, with its props. Returns null if the source can't be parsed — callers
 * then skip component validation, matching the old "skip when unsure" stance.
 */
export function findComponents(
  source: string,
  names: ReadonlySet<string>,
): ComponentMatch[] | null {
  const { root } = parseRoot(source);
  if (!root) return null;
  const local = locallyImportedNames(root);
  const builtIns = new Set([...names].filter((name) => !local.has(name)));
  return collectComponents(source, root, builtIns);
}

/**
 * The levels of a parsed `.svelte` source's `<h1>` to `<h6>` elements, in
 * source order, including those a `{@html}` tag writes out as text.
 */
export function headingLevels(source: string): number[] {
  const { root } = parseRoot(source);
  if (!root) return [];
  const levels: number[] = [];
  walkNodes(root.fragment as Node, (node) => {
    if (node.type === 'RegularElement' && /^h[1-6]$/.test(node.name as string))
      levels.push(Number((node.name as string)[1]));
    else if (node.type === 'HtmlTag')
      levels.push(...htmlHeadingLevels(node.expression as Node));
  });
  return levels;
}

// A comment, script or style runs to its end, or to the end of the string
// when unclosed; a heading tag matched inside one is consumed with it.
const HTML_HEADING_RE =
  /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)|<h([1-6])(?=[\s/>])/gi;

// Scans text, not parsed markup: the Svelte parser rejects HTML a browser
// renders, such as an unclosed tag or a stray brace.
function htmlHeadingLevels(expression: Node): number[] {
  return renderedStrings(expression).flatMap((text) =>
    [...text.matchAll(HTML_HEADING_RE)]
      .filter((m) => m[2] !== undefined)
      .map((m) => Number(m[2])),
  );
}

/**
 * The string literals an expression's value is built from, in source order.
 * A string a call or member access consumes is not part of the value.
 */
function renderedStrings(node: Node): string[] {
  switch (node.type) {
    case 'Literal':
      return typeof node.value === 'string' ? [node.value] : [];
    case 'TemplateLiteral': {
      const quasis = node.quasis as Node[];
      const expressions = node.expressions as Node[];
      return quasis.flatMap((quasi, i) => [
        (quasi.value as { cooked: string | null }).cooked ?? '',
        ...(i < expressions.length ? renderedStrings(expressions[i]) : []),
      ]);
    }
    case 'BinaryExpression':
      return node.operator === '+'
        ? [node.left, node.right].flatMap((n) => renderedStrings(n as Node))
        : [];
    case 'LogicalExpression':
      return (
        node.operator === '&&' ? [node.right] : [node.left, node.right]
      ).flatMap((n) => renderedStrings(n as Node));
    case 'ConditionalExpression':
      return [node.consequent, node.alternate].flatMap((n) =>
        renderedStrings(n as Node),
      );
    default:
      return [];
  }
}

/** Names a page binds from its own modules, which shadow the built-in components. */
function locallyImportedNames(root: Node): Set<string> {
  return new Set(
    importsOf(root)
      .filter(
        ({ from }) =>
          from !== 'tessera-learn' && !from.startsWith('tessera-learn/'),
      )
      .flatMap(({ locals }) => locals),
  );
}

/** Whether the markup renders a component by a name no import binds: a variable, a prop or `<svelte:component>`. */
export function rendersUnimportedComponent(source: string): boolean {
  const { root } = parseRoot(source);
  if (!root) return false;
  const imported = new Set(importsOf(root).flatMap(({ locals }) => locals));
  let found = false;
  walkNodes(root, (node) => {
    if (
      node.type === 'SvelteComponent' ||
      (node.type === 'Component' &&
        !imported.has((node.name as string).split('.')[0]))
    )
      found = true;
  });
  return found;
}

interface ScriptImport {
  from: string;
  locals: string[];
  /** Binds an export under another name: `x as y`, `* as ns` or a default. */
  renames: boolean;
}

/** Every `import` in a component's instance and module scripts, or none if it doesn't parse. */
export function scriptImports(source: string): ScriptImport[] {
  const { root } = parseRoot(source);
  return root ? importsOf(root) : [];
}

function importsOf(root: Node): ScriptImport[] {
  const imports: ScriptImport[] = [];
  for (const script of [root.instance, root.module]) {
    const body = (script as { content?: Node } | null)?.content?.body;
    for (const node of (body as Node[] | undefined) ?? []) {
      const from = (node.source as Node | undefined)?.value;
      if (node.type !== 'ImportDeclaration' || typeof from !== 'string')
        continue;
      const specifiers = (node.specifiers as Node[]) ?? [];
      imports.push({
        from,
        locals: specifiers.map(
          (specifier) => (specifier.local as Node).name as string,
        ),
        renames: specifiers.some(
          (specifier) =>
            specifier.type !== 'ImportSpecifier' ||
            (specifier.imported as Node).name !==
              (specifier.local as Node).name,
        ),
      });
    }
  }
  return imports;
}

/**
 * TypeScript that loads the modules a component does, and nothing else. Leaves
 * out a type-only import, and is empty if the component doesn't parse.
 */
export function moduleRequests(source: string): string {
  const { root } = parseRoot(source);
  if (!root) return '';
  const imports: string[] = [];
  const expressions: string[] = [];
  walkNodes(root, (node) => {
    if (node.type === 'ImportExpression') {
      const request = node.source as Node;
      // Any other request can't be resolved, and may not parse out of context.
      if (isFixedString(request)) {
        expressions.push(`import(${source.slice(request.start, request.end)})`);
      }
    } else if (
      node.type === 'CallExpression' &&
      isImportMetaGlob(node.callee as Node)
    ) {
      expressions.push(source.slice(node.start, node.end));
    } else if (
      MODULE_DECLARATIONS.has(node.type) &&
      node.source &&
      !isTypeOnly(node)
    ) {
      imports.push(`import ${(node.source as Node).raw as string};\n`);
    }
  });
  // Exported, so the bundler doesn't drop them as unused.
  return `${imports.join('')}export default [${expressions.join(', ')}];`;
}

const MODULE_DECLARATIONS: ReadonlySet<string> = new Set([
  'ImportDeclaration',
  'ExportNamedDeclaration',
  'ExportAllDeclaration',
]);

function isFixedString(node: Node): boolean {
  return (
    node.type === 'Literal' ||
    (node.type === 'TemplateLiteral' &&
      (node.expressions as Node[]).length === 0)
  );
}

function isImportMetaGlob(callee: Node): boolean {
  return (
    callee.type === 'MemberExpression' &&
    (callee.object as Node).type === 'MetaProperty' &&
    (callee.property as Node).name === 'glob'
  );
}

function isTypeOnly(node: Node): boolean {
  const isType = ({ importKind, exportKind }: Node) =>
    importKind === 'type' || exportKind === 'type';
  const specifiers = (node.specifiers as Node[] | undefined) ?? [];
  return isType(node) || (specifiers.length > 0 && specifiers.every(isType));
}

const TsParser = Parser.extend(
  tsPlugin() as unknown as Parameters<typeof Parser.extend>[0],
);

function parseJs(source: string, preserveParens = false): ParseResult {
  return tryParse(() =>
    TsParser.parse(source, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      preserveParens,
    }),
  );
}

function parseJsModule(source: string): ParseResult {
  return jsModuleCache.get(source, parseJs);
}

function unwrapExpression(node: Node | null): Node | null {
  let current = node;
  while (
    current &&
    (current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'ParenthesizedExpression')
  ) {
    current = (current as { expression?: Node }).expression ?? null;
  }
  return current;
}

function findPageConfigInProgram(
  program: Node,
  source: string,
): NamedObjectLiteral {
  const body = (program.body as Node[]) ?? [];
  for (const node of body) {
    if (node.type !== 'ExportNamedDeclaration') continue;
    const declaration = node.declaration as Node | null;
    if (!declaration || declaration.type !== 'VariableDeclaration') continue;
    for (const decl of declaration.declarations as Node[]) {
      const id = decl.id as Node;
      if (id.type !== 'Identifier' || id.name !== 'pageConfig') continue;
      const init = unwrapExpression(decl.init as Node | null);
      if (init && init.type === 'ObjectExpression') {
        return { kind: 'literal', text: source.slice(init.start, init.end) };
      }
      return { kind: 'invalid' };
    }
  }
  return { kind: 'none' };
}

/**
 * Locate the `export default { ... }` object literal in a plain JS source.
 * Returns a discriminated result so callers can tell parse failure from a
 * missing or non-literal default export.
 */
export function defaultExportObjectLiteral(
  jsSource: string,
): NamedObjectLiteral | { kind: 'parse-error'; error: string } {
  const { root: program, error } = parseJsModule(jsSource);
  if (!program) return { kind: 'parse-error', error };
  const value = defaultExportValue(program);
  if (value === undefined) return { kind: 'none' };
  return value?.type === 'ObjectExpression'
    ? { kind: 'literal', text: jsSource.slice(value.start, value.end) }
    : { kind: 'invalid' };
}

/** The `export default` value, or undefined when the module has none. */
function defaultExportValue(program: Node): Node | null | undefined {
  const exported = ((program.body as Node[]) ?? []).find(
    (node) => node.type === 'ExportDefaultDeclaration',
  );
  return (
    exported &&
    unwrapExpression((exported.declaration as Node | undefined) ?? null)
  );
}

/**
 * Paths (e.g. `xapi[0].auth`) of function values inside the `export default`
 * object literal, plus the literal's text with each function replaced by
 * `null` (null when the default export is not an object literal). JSON5 can't
 * parse functions, so the validator names them and checks the rest separately.
 */
export function defaultExportFunctions(jsSource: string): {
  paths: string[];
  rest: string | null;
} {
  const { root: program } = parseJs(jsSource, true);
  const root = program && defaultExportValue(program);
  if (root?.type !== 'ObjectExpression') return { paths: [], rest: null };
  const paths: string[] = [];
  const replaced: { start: number; end: number; text: string }[] = [];
  const visit = (node: Node | null, path: string): void => {
    const value = unwrapExpression(node);
    if (!node || !value) return;
    if (
      value.type === 'ArrowFunctionExpression' ||
      value.type === 'FunctionExpression'
    ) {
      paths.push(path);
      replaced.push({ start: node.start, end: node.end, text: 'null' });
    } else if (value.type === 'ObjectExpression') {
      for (const property of value.properties as Node[]) {
        const key = propertyKey(property);
        if (key === null) continue;
        const keyPath = path ? `${path}.${key}` : key;
        if (property.method || property.kind !== 'init') {
          paths.push(keyPath);
          replaced.push({
            start: property.start,
            end: property.end,
            text: `${JSON.stringify(key)}: null`,
          });
        } else {
          visit(property.value as Node, keyPath);
        }
      }
    } else if (value.type === 'ArrayExpression') {
      (value.elements as (Node | null)[]).forEach((element, i) =>
        visit(element, `${path}[${i}]`),
      );
    }
  };
  visit(root, '');
  let rest = '';
  let from = root.start;
  for (const { start, end, text } of replaced) {
    rest += jsSource.slice(from, start) + text;
    from = end;
  }
  rest += jsSource.slice(from, root.end);
  return { paths, rest };
}

/** Keys of each `xapi` export entry: `'unknown'` where not statically readable. */
export type RuntimeXAPIHooks = Map<string, ReadonlySet<string> | 'unknown'>;

interface CourseRuntimeExports {
  xapi: RuntimeXAPIHooks | 'none' | 'unknown';
  hasDefaultExport: boolean;
}

/**
 * Statically read the exports of `course.runtime.js`, or say why it doesn't
 * parse. `xapi` is read only from an `export const xapi = { ... }` literal that
 * nothing else in the module references; any other form is `'unknown'`.
 */
export function readCourseRuntimeExports(
  jsSource: string,
): CourseRuntimeExports | { parseError: string } {
  const { root: program, error } = parseJsModule(jsSource);
  if (!program) return { parseError: error };
  let hasDefaultExport = false;
  let xapiInit: Node | null | undefined;
  let xapiBinding: Node | null = null;
  for (const node of (program.body as Node[]) ?? []) {
    if (node.type === 'ExportDefaultDeclaration') hasDefaultExport = true;
    if (node.type === 'ExportAllDeclaration') xapiInit ??= null;
    if (node.type !== 'ExportNamedDeclaration') continue;
    for (const specifier of (node.specifiers as Node[]) ?? []) {
      const exported = specifier.exported as Node;
      const name = exported.name ?? exported.value;
      if (name === 'default') hasDefaultExport = true;
      if (name === 'xapi') xapiInit = null;
    }
    const declaration = node.declaration as Node | null;
    if (
      declaration?.type === 'FunctionDeclaration' &&
      (declaration.id as Node).name === 'xapi'
    ) {
      xapiInit = null;
    }
    if (declaration?.type !== 'VariableDeclaration') continue;
    for (const decl of declaration.declarations as Node[]) {
      const id = decl.id as Node;
      if (id.type === 'Identifier') {
        if (id.name === 'xapi') {
          xapiInit = (decl.init as Node | null) ?? null;
          xapiBinding = id;
        }
      } else if (bindsName(id, 'xapi')) {
        xapiInit = null;
      }
    }
  }
  if (xapiInit === undefined) return { xapi: 'none', hasDefaultExport };

  const entries = objectLiteralEntries(xapiInit);
  if (
    entries === 'unknown' ||
    !xapiBinding ||
    isReferenced(program, 'xapi', xapiBinding)
  ) {
    return { xapi: 'unknown', hasDefaultExport };
  }
  const hooks: RuntimeXAPIHooks = new Map();
  for (const [id, entry] of entries) {
    const keys = objectLiteralEntries(entry);
    hooks.set(id, keys === 'unknown' ? 'unknown' : new Set(keys.keys()));
  }
  return { xapi: hooks, hasDefaultExport };
}

function bindsName(pattern: Node | null, name: string): boolean {
  switch (pattern?.type) {
    case 'Identifier':
      return pattern.name === name;
    case 'ObjectPattern':
      return (pattern.properties as Node[]).some((p) =>
        bindsName((p.type === 'RestElement' ? p : p.value) as Node, name),
      );
    case 'ArrayPattern':
      return (pattern.elements as (Node | null)[]).some((e) =>
        bindsName(e, name),
      );
    case 'AssignmentPattern':
      return bindsName(pattern.left as Node, name);
    case 'RestElement':
      return bindsName(pattern.argument as Node, name);
    default:
      return false;
  }
}

function isReferenced(program: Node, name: string, binding: Node): boolean {
  const nonReferences = new Set<Node>([binding]);
  const namespaces = new Set<unknown>();
  for (const node of (program.body as Node[]) ?? []) {
    if (node.type !== 'ImportDeclaration') continue;
    for (const specifier of (node.specifiers as Node[]) ?? []) {
      if (specifier.type !== 'ImportNamespaceSpecifier') continue;
      const local = specifier.local as Node;
      namespaces.add(local.name);
      nonReferences.add(local);
    }
  }
  let referenced = false;
  walkNodes(program, (node) => {
    if (node.type === 'MemberExpression' && !node.computed) {
      const object = node.object as Node;
      const property = node.property as Node;
      nonReferences.add(property);
      if (
        object.type === 'Identifier' &&
        namespaces.has(object.name) &&
        property.name !== name
      ) {
        nonReferences.add(object);
      }
    } else if (node.type === 'Property' && !node.computed && !node.shorthand) {
      nonReferences.add(node.key as Node);
    } else if (
      node.type === 'Identifier' &&
      (node.name === name || namespaces.has(node.name)) &&
      !nonReferences.has(node)
    ) {
      referenced = true;
    }
  });
  return referenced;
}

function objectLiteralEntries(
  node: Node | null,
): Map<string, Node> | 'unknown' {
  const value = unwrapExpression(node);
  if (value?.type !== 'ObjectExpression') return 'unknown';
  const entries = new Map<string, Node>();
  for (const property of value.properties as Node[]) {
    const key = propertyKey(property);
    if (key === null) return 'unknown';
    entries.set(key, property.value as Node);
  }
  return entries;
}

function propertyKey(property: Node): string | null {
  if (property.type !== 'Property' || property.computed) return null;
  const key = property.key as Node;
  return key.type === 'Identifier' ? (key.name as string) : String(key.value);
}

const MODULE_SCRIPT_OPEN_RE = /<script\s+module[^>]*>/;
const SCRIPT_CLOSE = '</script>';

function pageConfigFromModuleScriptFallback(
  svelteSource: string,
): NamedObjectLiteral {
  const open = svelteSource.match(MODULE_SCRIPT_OPEN_RE);
  if (!open || open.index === undefined) return { kind: 'none' };
  const bodyStart = open.index + open[0].length;
  // Try every `</script>` candidate from earliest; the first one whose body
  // parses as JS is the real close (an earlier hit is inside a string literal).
  let from = bodyStart;
  while (true) {
    const closeIdx = svelteSource.indexOf(SCRIPT_CLOSE, from);
    if (closeIdx < 0) return { kind: 'none' };
    const body = svelteSource.slice(bodyStart, closeIdx);
    const { root: program } = parseJsModule(body);
    if (program) return findPageConfigInProgram(program, body);
    from = closeIdx + SCRIPT_CLOSE.length;
  }
}

/**
 * Locate `export const pageConfig = { ... }` in a Svelte page's module script
 * and return the object-literal text. Walks the page-level AST so TypeScript
 * (`lang="ts"`) module scripts are handled by Svelte's own parser.
 */
export function pageConfigLiteral(svelteSource: string): NamedObjectLiteral {
  const { root } = parseRoot(svelteSource);
  if (root) {
    const program = (root.module as { content?: Node } | null)?.content;
    if (!program) return { kind: 'none' };
    return findPageConfigInProgram(program, svelteSource);
  }
  return pageConfigFromModuleScriptFallback(svelteSource);
}

const LEGACY_MODULE_SCRIPT_RE =
  /<script\s(?:[^>]*\s)?context\s*=\s*["']module["']/;

export function usesLegacyModuleContext(svelteSource: string): boolean {
  const { root } = parseRoot(svelteSource);
  if (!root) return LEGACY_MODULE_SCRIPT_RE.test(svelteSource);
  const attributes =
    (root.module as { attributes?: Node[] } | null)?.attributes ?? [];
  return attributes.some(
    (attr) =>
      attr.type === 'Attribute' &&
      attr.name === 'context' &&
      Array.isArray(attr.value) &&
      (attr.value as { data?: string }[])[0]?.data === 'module',
  );
}

/** 'unknown' when a call's options can't be read statically (spread, variable, computed). */
export function useQuestionGrading(
  source: string,
): 'absent' | 'graded' | 'none' | 'unknown' {
  const { root } = parseRoot(source);
  if (!root) return 'unknown';
  const calls = collectUseQuestionCalls(root);
  if (calls.length === 0) return 'absent';
  let unknown = false;
  for (const call of calls) {
    const state = callGradedState(call);
    if (state === 'graded') return 'graded';
    if (state === 'unknown') unknown = true;
  }
  return unknown ? 'unknown' : 'none';
}

function collectUseQuestionCalls(root: Node): Node[] {
  const calls: Node[] = [];
  const names = new Set<string>();
  walkNodes(root, (node) => {
    if (node.type === 'CallExpression') calls.push(node);
    if (node.type === 'ImportDeclaration') {
      for (const name of useQuestionLocalNames(node)) names.add(name);
    }
  });
  if (names.size === 0) names.add('useQuestion');
  return calls.filter((call) => {
    const callee = call.callee as Node | undefined;
    if (callee?.type === 'Identifier') return names.has(callee.name as string);
    const property = callee?.property as Node | undefined;
    return (
      callee?.type === 'MemberExpression' &&
      !callee.computed &&
      property?.name === 'useQuestion'
    );
  });
}

function useQuestionLocalNames(node: Node): string[] {
  const source = node.source as Node | undefined;
  if (source?.value !== 'tessera-learn') return [];
  const specifiers = (node.specifiers as Node[]) ?? [];
  return specifiers
    .filter((specifier) => {
      const imported = specifier.imported as Node | undefined;
      return (
        specifier.type === 'ImportSpecifier' && imported?.name === 'useQuestion'
      );
    })
    .map((specifier) => (specifier.local as Node).name as string);
}

function callGradedState(call: Node): 'graded' | 'none' | 'unknown' {
  const options = unwrapExpression((call.arguments as Node[])?.[0] ?? null);
  if (options?.type !== 'ObjectExpression') return 'unknown';
  let unknown = false;
  for (const property of options.properties as Node[]) {
    const key = propertyKey(property);
    if (key === null) unknown = true;
    if (key !== 'graded') continue;
    const value = unwrapExpression(property.value as Node);
    if (value?.type !== 'Literal') return 'unknown';
    if (value.value === true) return 'graded';
    if (value.value !== false) return 'unknown';
  }
  return unknown ? 'unknown' : 'none';
}
