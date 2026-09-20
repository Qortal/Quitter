import { access, rm } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const zipPath = join(root, 'Torq.zip');

try {
  await access(join(dist, 'index.html'));
} catch {
  console.error('dist/index.html is missing. Run npm run build first.');
  process.exit(1);
}

await rm(zipPath, { force: true });

await new Promise((resolve, reject) => {
  const child = spawn('zip', ['-r', '-q', zipPath, '.'], {
    cwd: dist,
    stdio: 'inherit',
  });
  child.on('error', reject);
  child.on('exit', (code) => {
    if (code === 0) resolve();
    else reject(new Error(`zip exited with ${code}`));
  });
});

console.log(`Qortal publish zip ready: ${zipPath}`);
