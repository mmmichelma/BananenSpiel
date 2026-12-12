/*
 * Erzeugt eine Kopie von src/render/models.ts, in der jedes Objekt, das einer Variablen zugewiesen
 * wird, deren Namen bekommt (für den Export nach Godot: bewegliche Teile sind dort auffindbar).
 * Das Original bleibt unverändert.
 */
import ts from 'typescript';
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const src = readFileSync(path.join(root, 'src/render/models.ts'), 'utf8');
const sf = ts.createSourceFile('models.ts', src, ts.ScriptTarget.Latest, true);
const edits = []; // [pos, text]

function visit(node) {
  // const x = expr;  /  let x = expr;
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
    const init = node.initializer;
    if (ts.isCallExpression(init) || ts.isNewExpression(init) || ts.isIdentifier(init)) {
      edits.push([init.getStart(sf), `__nm(`]);
      edits.push([init.getEnd(), `, ${JSON.stringify(node.name.text)}, ${ts.isIdentifier(init) ? 0 : 1})`]);
    }
    // const xs = [a, b, …]  →  xs_0, xs_1 …
    if (ts.isArrayLiteralExpression(init)) init.elements.forEach((el, i) => {
      if (!ts.isCallExpression(el) && !ts.isNewExpression(el)) return;
      edits.push([el.getStart(sf), `__nm(`]);
      edits.push([el.getEnd(), `, ${JSON.stringify(node.name.text + '_' + i)}, 1)`]);
    });
  }
  // liste.push(expr)
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'push'
    && ts.isIdentifier(node.expression.expression) && node.arguments.length === 1) {
    const list = node.expression.expression.text;
    const a = node.arguments[0];
    edits.push([a.getStart(sf), `__nm(`]);
    edits.push([a.getEnd(), `, ${JSON.stringify(list)} + '_' + ${list}.length, 1)`]);
  }
  ts.forEachChild(node, visit);
}
visit(sf);
edits.sort((a, b) => b[0] - a[0]);
let out = src;
for (const [pos, text] of edits) out = out.slice(0, pos) + text + out.slice(pos);
out = out.replace(/from '\.\.\/(i18n|sim\/defs|sim\/recipes|sim\/sim)'/g, "from '../../../src/$1'").replace(/from '\.\/assets'/g, "from './assets.named'");
// Beim Export nichts verschmelzen (macht Godot selbst) – die Teile bleiben einzeln und behalten ihre Bauform
out = out.replace(/(function flatten\(root: THREE\.Object3D, keep: Iterable<THREE\.Object3D> = \[\]\): FlatResult \{)/, "$1\n  if ((globalThis as unknown as { __NOFLAT?: boolean }).__NOFLAT) return { removed: [], added: [] };");
if (!out.includes('__NOFLAT')) throw new Error('flatten nicht gefunden');
// assets.ts: abgerundete Kästen merken sich ihre Maße
let as = readFileSync(path.join(root, 'src/render/assets.ts'), 'utf8');
as = as.replace(/from '\.\.\/i18n'/g, "from '../../../src/i18n'");
const rb = "if (!g) { g = new RoundedBoxGeometry(w, h, d, 2, Math.max(0.001, r)); RBOX.set(k, g); }";
if (!as.includes(rb)) throw new Error('rbox nicht gefunden');
as = as.replace(rb, "if (!g) { g = new RoundedBoxGeometry(w, h, d, 2, Math.max(0.001, r)); g.userData.rbox = [w, h, d, 2, Math.max(0.001, r)]; RBOX.set(k, g); }");
as = `// AUTOMATISCH ERZEUGT aus src/render/assets.ts – nicht bearbeiten\n` + as;
writeFileSync(path.join(here, 'assets.named.ts'), as);
out = `// AUTOMATISCH ERZEUGT aus src/render/models.ts (godot/tools/models/transform.mjs) – nicht bearbeiten\n` +
  `function __nm<T>(o: T, n: string, force = 0): T { const x = o as unknown as { isObject3D?: boolean; isMaterial?: boolean; name: string }; if (x && (x.isObject3D || x.isMaterial) && (!x.name || (force && x.isObject3D))) x.name = n; return o; }\n` + out +
  `\nexport { mats as __mats, BUILDERS as __builders, createModelRaw as __raw, PROBES as __probes };\n`;
writeFileSync(path.join(here, 'models.named.ts'), out);
console.log('ok', edits.length / 2, 'Stellen');
