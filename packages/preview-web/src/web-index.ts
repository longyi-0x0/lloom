import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { files, splitAddress, type Declaration, type Diagnostic } from "@lonyi/lloom-preview";
import ts from "typescript";
import { previewDistribution, readPreviewDistribution, type PreviewBundle } from "./distribution.js";

export { previewDistribution };
const sdkNames = ["@lonyi/lloom-react", "@lonyi/lloom-vue"] as const;
type SDK = typeof sdkNames[number];
type WebDeclaration = Declaration & { sdk: SDK; bundle?: PreviewBundle };
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const pathId = (root: string, file: string) => relative(root, file).split(sep).join("/");

function propertyName(name: ts.PropertyName | ts.BindingName | undefined) {
  return name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined;
}

function unwrap(node: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node) || ts.isAsExpression(node))
    node = node.expression;
  return node;
}

function literalProperties(node: ts.Expression | undefined, label: string) {
  if (!node || !ts.isObjectLiteralExpression(node)) throw new Error(label + " must be a static object literal.");
  const fields = new Map<string, ts.ObjectLiteralElementLike>();
  for (const field of node.properties) {
    const name = propertyName(field.name);
    if (!name || fields.has(name)) throw new Error(label + " must have unique, literal property names.");
    fields.set(name, field);
  }
  return fields;
}

function valueOf(property: ts.ObjectLiteralElementLike | undefined) {
  return property && ts.isPropertyAssignment(property) ? unwrap(property.initializer) : undefined;
}

export function readPreviewModule(file: string, source: string) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const imports = new Map<string, SDK>();
  const bindings = new Map<string, ts.Expression>();
  const exports = new Map<string, string>();
  const diagnostics: Diagnostic[] = [];
  const syntax = (ast as ts.SourceFile & { parseDiagnostics: readonly ts.DiagnosticWithLocation[] }).parseDiagnostics;
  for (const issue of syntax) diagnostics.push({
    code: "preview-syntax-error", file,
    line: ast.getLineAndCharacterOfPosition(issue.start).line + 1,
    message: ts.flattenDiagnosticMessageText(issue.messageText, "\n"),
  });
  const declarations: WebDeclaration[] = [];

  for (const statement of ast.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const sdk = sdkNames.find(name => name === (statement.moduleSpecifier as ts.StringLiteral).text);
      const clause = statement.importClause;
      const named = clause?.namedBindings;
      if (sdk && !clause?.isTypeOnly && named && ts.isNamedImports(named)) {
        for (const entry of named.elements) if (!entry.isTypeOnly && (entry.propertyName ?? entry.name).text === "definePreview")
          imports.set(entry.name.text, sdk);
      }
    }
    if (ts.isVariableStatement(statement)) {
      const exported = statement.modifiers?.some(value => value.kind === ts.SyntaxKind.ExportKeyword);
      const constant = Boolean(statement.declarationList.flags & ts.NodeFlags.Const);
      for (const entry of statement.declarationList.declarations) {
        if (!constant || !entry.initializer || !ts.isIdentifier(entry.name)) continue;
        bindings.set(entry.name.text, unwrap(entry.initializer));
        if (exported) exports.set(entry.name.text, entry.name.text);
      }
    }
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && !statement.isTypeOnly &&
        statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const entry of statement.exportClause.elements) if (!entry.isTypeOnly)
        exports.set(entry.name.text, (entry.propertyName ?? entry.name).text);
    }
  }

  for (const [name, local] of exports) {
    const call = bindings.get(local);
    if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) continue;
    const sdk = imports.get(call.expression.text);
    if (!sdk) continue;
    const line = ast.getLineAndCharacterOfPosition(call.getStart(ast)).line + 1;
    let address: string | undefined;
    try {
      if (name === "default") throw new Error("Export the Preview under a name.");
      const fields = literalProperties(call.arguments[0] && unwrap(call.arguments[0]), "Preview");
      const design = valueOf(fields.get("design"));
      if (!design || !ts.isStringLiteralLike(design)) throw new Error("design must be a static string.");
      address = design.text;
      splitAddress(address);
      if (fields.has("component") === fields.has("render")) throw new Error("Provide exactly one of component and render.");
      const states = fields.has("states") ? [...literalProperties(valueOf(fields.get("states")), "states").keys()] : [];
      declarations.push({ name, file, line, sdk, design: address, states });
    } catch (error) {
      diagnostics.push({ code: "invalid-preview", file, line, export: name, design: address, message: message(error) });
    }
  }
  return { declarations, diagnostics };
}

export function discoverWeb(implementationRoot: string) {
  const diagnostics: Diagnostic[] = [];
  const declarations = new Map<string, WebDeclaration>();
  try {
    for (const entry of readPreviewDistribution(implementationRoot))
      declarations.set(entry.module + "#" + entry.name, entry);
  } catch (error) {
    diagnostics.push({ file: implementationRoot, code: "invalid-preview-index", message: message(error) });
  }
  for (const file of files(implementationRoot, name => /\.lloom\.tsx?$/.test(name) && !/^lloom\.setup\./.test(name))) {
    const result = readPreviewModule(file, readFileSync(file, "utf8"));
    diagnostics.push(...result.diagnostics);
    const module = pathId(implementationRoot, file);
    for (const [key, entry] of declarations) if (entry.file === file) declarations.delete(key);
    for (const entry of result.declarations) declarations.set(module + "#" + entry.name, entry);
  }
  return { declarations: [...declarations.values()], diagnostics };
}
