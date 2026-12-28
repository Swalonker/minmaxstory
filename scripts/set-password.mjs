// Sets the guild password for the gate in gate.js (stores only a salted hash).
// Usage: node scripts/set-password.mjs "new password"     (use "" to switch the gate off)
// Changing the password logs everyone out, since saved keys no longer match.
import { readFileSync, writeFileSync } from 'node:fs';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
const pw = process.argv[2];
if (pw === undefined) { console.error('Usage: node scripts/set-password.mjs "new password"'); process.exit(1); }
const file = new URL('../gate.js', import.meta.url);
let src = readFileSync(file, 'utf8');
const iter = Number(src.match(/var ITER = (\d+);/)[1]);
const salt = pw ? randomBytes(16).toString('hex') : '';
const hash = pw ? pbkdf2Sync(pw, salt, iter, 32, 'sha256').toString('hex') : '';
src = src.replace(/var SALT = '[^']*';/, `var SALT = '${salt}';`).replace(/var HASH = '[^']*';/, `var HASH = '${hash}';`);
writeFileSync(file, src);
console.log(pw ? 'Gate on. Commit gate.js and push to main.' : 'Gate off. Commit gate.js and push to main.');
