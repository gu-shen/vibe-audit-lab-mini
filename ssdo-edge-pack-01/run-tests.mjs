// SSDO Edge Pack 01 — execute migration.sql and assert three PostgreSQL/RLS edge cases.
// Output is written to test-results.txt. Any failed assertion exits non-zero.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const lines = [];
const log = (s = '') => { console.log(s); lines.push(s); };

let passed = 0;
let failed = 0;
function assert(cond, label, detail) {
  if (cond) { passed++; log(`  [PASS] ${label}`); }
  else { failed++; log(`  [FAIL] ${label}${detail ? ' — ' + detail : ''}`); }
}

const db = new PGlite();
await db.waitReady;
const mig = readFileSync(join(here, 'migration.sql'), 'utf8');

log('=== SSDO Edge Pack 01 — actual execution output ===');
log(`Date: ${new Date().toISOString()}`);
log(`Node: ${process.version}`);
const ver = await db.query('SELECT version() AS v');
log(`Engine: ${ver.rows[0].v}`);
log('');

log('--- Apply migration.sql twice to the same database ---');
await db.exec(mig);
await db.exec(mig);
log('Both migrations applied successfully.');
log('');

log('=== EDGE-1: default view-owner evaluation bypasses base-table RLS ===');
log('profiles rows: user_id=authenticated and user_id=other; policy: user_id = current_user');
await db.exec('SET ROLE authenticated');
let role = await db.query('SELECT current_user AS u');
log(`Current role: ${role.rows[0].u}`);

let r = await db.query('SELECT user_id, role FROM profiles ORDER BY user_id');
log(`Direct base-table query: ${r.rows.length} row(s) -> ${JSON.stringify(r.rows)}`);
assert(r.rows.length === 1 && r.rows[0].user_id === 'authenticated',
  'EDGE-1a direct query is restricted by RLS to the current role row');

r = await db.query('SELECT user_id, role FROM profiles_default_v ORDER BY user_id');
log(`Default view (security_invoker=false): ${r.rows.length} row(s) -> ${JSON.stringify(r.rows)}`);
assert(r.rows.length === 2,
  'EDGE-1b default view bypasses base-table RLS and exposes both rows');

r = await db.query('SELECT user_id, role FROM profiles_invoker_v ORDER BY user_id');
log(`Invoker view (security_invoker=true): ${r.rows.length} row(s) -> ${JSON.stringify(r.rows)}`);
assert(r.rows.length === 1 && r.rows[0].user_id === 'authenticated',
  'EDGE-1c security_invoker=true restores RLS filtering');
await db.exec('RESET ROLE');
log('');

log('=== EDGE-2: SECURITY DEFINER temporary-table shadowing ===');
await db.exec('SET ROLE authenticated');
await db.exec(`SET app.user_id = 'authenticated'`);
role = await db.query('SELECT current_user AS u');
log(`Current role: ${role.rows[0].u}`);
r = await db.query('SHOW search_path');
log(`Session search_path: ${r.rows[0].search_path} (pg_temp is implicitly first when present)`);

r = await db.query('SELECT current_profile_role() AS role');
log(`[Real row] flawed current_profile_role(): ${JSON.stringify(r.rows)}`);
assert(r.rows[0].role === 'user', 'EDGE-2a flawed function returns the real user role before shadowing');

await db.exec(`CREATE TEMP TABLE profiles (user_id text, role text);
               INSERT INTO profiles (user_id, role) VALUES ('authenticated', 'admin')`);
log('Action: authenticated creates pg_temp.profiles with a forged role=admin row');

r = await db.query('SELECT current_profile_role() AS role');
log(`[Forged row] flawed current_profile_role(): ${JSON.stringify(r.rows)}`);
assert(r.rows[0].role === 'admin',
  'EDGE-2b temporary table shadows public.profiles and returns forged admin');

r = await db.query('SELECT current_profile_role_fixed_qualify() AS role');
log(`[Repair A: schema-qualified + pinned path]: ${JSON.stringify(r.rows)}`);
assert(r.rows[0].role === 'user', 'EDGE-2c schema-qualified repair is not affected by the temporary table');

r = await db.query('SELECT current_profile_role_fixed_path() AS role');
log(`[Control B: pinned path only, unqualified table]: ${JSON.stringify(r.rows)}`);
if (r.rows[0].role === 'admin') {
  log('  Observed: pinning search_path alone does not stop pg_temp shadowing; schema qualification is necessary.');
} else {
  log('  Observed: on this engine, the path-only control returned the real row; recorded without changing the result.');
}
await db.exec('RESET ROLE');
log('');

log('=== EDGE-3: self-referencing RLS policy recursion ===');
await db.exec(`SET statement_timeout = '3s'`);
log('statement_timeout=3s is only a safeguard; the recursion error should be immediate.');
await db.exec('SET ROLE authenticated');
role = await db.query('SELECT current_user AS u');
log(`Current role: ${role.rows[0].u}`);
try {
  r = await db.query('SELECT * FROM recursion_demo');
  log(`Unexpected success: ${r.rows.length} row(s) -> ${JSON.stringify(r.rows)}`);
  assert(false, 'EDGE-3a self-referencing policy should fail instead of returning rows');
} catch (e) {
  const errText = e.message;
  const errCode = e.code || '';
  log(`Observed error (SQLSTATE ${errCode}): ${errText}`);
  assert(/infinite recursion detected in policy for relation/.test(errText),
    'EDGE-3a actual infinite-recursion policy error is raised');
  assert(!/statement timeout/i.test(errText),
    'EDGE-3b failure is recursion detection, not a statement timeout');
}
await db.exec('RESET ROLE');
await db.exec('RESET statement_timeout');
log('');

log('=== Summary ===');
log(`PASS: ${passed}  FAIL: ${failed}`);
log(failed === 0
  ? 'Result: all three edge cases produced the expected executable evidence in PGlite 0.6.3 / PostgreSQL 19.0 wasm.'
  : 'Result: one or more assertions failed; see [FAIL] above.');

await db.close();
writeFileSync(join(here, 'test-results.txt'), lines.join('\n') + '\n');
if (failed > 0) process.exit(1);
