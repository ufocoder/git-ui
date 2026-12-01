import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const files = process.argv.slice(2);
const tests = files.length ? files : readdirSync('tests').filter(name => name.endsWith('.test.mjs')).sort().map(name => `tests/${name}`);
const result = spawnSync(process.execPath, ['--experimental-strip-types', '--test', ...tests], { stdio: 'inherit' });
if (result.error) { console.error(result.error.message); process.exit(1); }
process.exit(result.status ?? 1);
