import { spawn } from 'node:child_process';

const port = process.env.PORT || '3001';
const healthUrl = `http://127.0.0.1:${port}/api/health`;
const isWin = process.platform === 'win32';

const procs = [];
let shuttingDown = false;

function killTree(child) {
  if (!child || !child.pid || child.exitCode !== null) return;
  try {
    if (isWin) {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
      killer.on('error', () => {});
    } else {
      process.kill(-child.pid, 'SIGTERM');
    }
  } catch (err) {
    if (err?.code !== 'ESRCH') {
      console.error(`Failed to stop process ${child.pid}: ${err.message}`);
    }
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const p of procs) killTree(p);
  if (isWin) {
    setTimeout(() => process.exit(code), 150).unref();
  } else {
    process.exit(code);
  }
}

function trackProcess(name, child) {
  procs.push(child);
  child.on('error', (err) => {
    console.error(`[dev] Failed to start ${name}: ${err.message}`);
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    if (signal) {
      console.error(`[dev] ${name} exited from signal ${signal}`);
      shutdown(1);
    } else {
      console.log(`[dev] ${name} exited with code ${code ?? 0}`);
      shutdown(code ?? 1);
    }
  });
  return child;
}

async function waitForHealth(maxAttempts = 40, intervalMs = 250) {
  for (let i = 0; i < maxAttempts; i += 1) {
    if (shuttingDown) return false;
    try {
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(1000) });
      if (res.ok) return true;
    } catch {
      // Server not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return false;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

trackProcess(
  'server',
  spawn(process.execPath, ['--env-file-if-exists=.env', '--watch', 'server/index.js'], {
    stdio: 'inherit',
    detached: !isWin,
  }),
);

const ready = await waitForHealth();
if (!shuttingDown) {
  if (!ready) {
    console.warn(`[dev] Server health check timed out at ${healthUrl}; starting Vite anyway.`);
  }
  trackProcess(
    'client',
    spawn('npm', ['--prefix', 'client', 'run', 'dev'], {
      stdio: 'inherit',
      shell: isWin,
      detached: !isWin,
    }),
  );
}
