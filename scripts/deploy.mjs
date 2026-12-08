import { execFileSync } from 'node:child_process';

function run(command, args, options = {}) {
  return execFileSync(command, args, { stdio: 'inherit', ...options });
}

function hasStagedChanges() {
  try {
    execFileSync('git', ['diff', '--cached', '--quiet']);
    return false;
  } catch {
    return true;
  }
}

const customMessage = process.argv.slice(2).join(' ').trim();
const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 16);
const message = customMessage || `Update ${timestamp}`;

run('git', ['add', '.']);

if (hasStagedChanges()) {
  run('git', ['commit', '-m', message]);
} else {
  console.log('No new file changes to commit; pushing any pending commits...');
}

run('git', ['push']);
