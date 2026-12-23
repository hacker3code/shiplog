const { spawn } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');

const envPath = 'server/.env';
const envText = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
const hasMongoUri = /^\s*MONGODB_URI\s*=\s*(?!YOUR_|$).+/mi.test(envText);
const children = [];
let stopping = false;

function stop(signal = 'SIGINT') {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill(signal);
}

function start(folder) {
  if (!process.env.npm_execpath) throw new Error('Run this script with `npm run dev`.');
  const child = spawn(process.execPath, [process.env.npm_execpath, 'run', 'dev', '--prefix', folder], { stdio: 'inherit' });
  children.push(child);
  child.on('exit', (code) => {
    if (stopping) return;
    if (code !== 0) console.error(`Shiplog ${folder} process exited with code ${code}.`);
    stop();
    process.exitCode = code || 0;
  });
}

async function main() {
  let clientAlreadyRunning = false;
  try {
    const response = await fetch('http://localhost:5173', { signal: AbortSignal.timeout(700) });
    clientAlreadyRunning = response.ok;
  } catch {
    // No Vite server is listening; start one below.
  }

  if (clientAlreadyRunning) console.log('Shiplog UI is already running at http://localhost:5173; skipping duplicate Vite start.');
  else start('client');

  let serverAlreadyRunning = false;
  try {
    const response = await fetch('http://localhost:5000/api/health', { signal: AbortSignal.timeout(700) });
    serverAlreadyRunning = response.ok;
  } catch {
    // No API server is listening; start one only when configured below.
  }

  if (hasMongoUri && serverAlreadyRunning) console.log('Shiplog API is already running at http://localhost:5000; skipping duplicate server start.');
  else if (hasMongoUri) start('server');
  else console.log('No configured server/.env MongoDB URI found; the UI can open, but API-backed records need MongoDB.');
}

process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
