import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
if (args.some(arg => arg !== '--frontend')) {
  console.error('Usage: npm run check [-- --frontend]'); process.exit(1);
}
const npm = process.env.npm_execpath;
if (!npm) { console.error('Run this script with npm run check.'); process.exit(1); }
const steps = [
  ['Lint', process.execPath, [npm, 'run', 'lint']],
  ['Typecheck', process.execPath, [npm, 'run', 'typecheck']],
  ['Frontend tests', process.execPath, [npm, 'test']],
  ['Frontend build', process.execPath, [npm, 'run', 'build']],
];
if (!args.includes('--frontend')) steps.push(['Rust tests', 'cargo', ['test', '--locked', '--manifest-path', 'src-tauri/Cargo.toml']]);
for (const [label, command, parameters] of steps) {
  console.log(`\n${label}`);
  const result = spawnSync(command, parameters, { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.error || result.status !== 0) process.exit(result.status || 1);
}
