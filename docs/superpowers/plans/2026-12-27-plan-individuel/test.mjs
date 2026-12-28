// Teste la migration dans un Postgres embarqué, en mémoire. Aucune connexion à Supabase.
// Usage : PGLITE=<dossier contenant node_modules> node test.mjs [migration.sql]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(resolve(process.env.PGLITE ?? '.'), 'x.js'));
const { PGlite } = await import(pathToFileURL(require.resolve('@electric-sql/pglite')).href);

const sql = (p) => readFileSync(p, 'utf8');
const migration = sql(process.argv[2] ? resolve(process.argv[2]) : join(here, 'migration.sql'));
const db = new PGlite();
let passed = 0;
const onNotice = (n) => { if (n.message?.startsWith('ok  ')) { passed += 1; console.log(n.message); } };

let step = 'stubs';
try {
  await db.exec(sql(join(here, 'test-stubs.sql')));
  step = 'migration';
  await db.exec(`BEGIN;\n${migration}\nCOMMIT;`);
  step = 'migration rejouée';
  await db.exec(`BEGIN;\n${migration}\nCOMMIT;`);
  step = 'scénarios';
  await db.exec(sql(join(here, 'test.sql')), { onNotice });
  console.log(`\n${passed} vérifications passées, migration rejouable`);
} catch (e) {
  console.error(`\n[${step}] ${e.message}${e.where ? `\n${e.where}` : ''}${e.position ? `\nposition ${e.position}` : ''}`);
  process.exitCode = 1;
}
await db.close();
