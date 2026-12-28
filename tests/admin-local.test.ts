import { it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// PATH holds only the stub directory in the tests below: the real ssh client must stay unreachable, or
// admin-connect reads the production environment file from the VPS during a unit test.
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready));
  const { port } = server.address() as AddressInfo;
  await new Promise(closed => server.close(closed));
  return port;
}

it.skipIf(process.platform === 'win32')('keeps malformed local connection secrets out of startup errors', () => {
  const root = mkdtempSync(join(tmpdir(), 'survey-local-secret-'));
  try {
    for (const dir of ['scripts', '.venv/bin', '.local']) mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, 'scripts/admin-local.mjs'), readFileSync('scripts/admin-local.mjs'));
    writeFileSync(join(root, '.venv/bin/python'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    writeFileSync(join(root, '.local/admin-production.json'), '{"S3_SECRET_KEY":fixture_secret}');
    const result = spawnSync(process.execPath, [join(root, 'scripts/admin-local.mjs')], { encoding: 'utf8', env: { PATH: process.env.PATH } });
    expect(result.status).not.toBe(0);
    expect(result.stderr).not.toContain('fixture_sec');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

it.skipIf(process.platform === 'win32').each([
  { fault: 'a failed read', exit: 1, output: 'S3_SECRET_KEY=fixture_secret', message: 'Output withheld' },
  { fault: 'a malformed connection', exit: 0, output: 'DATABASE_URL=fixture_secret', message: 'Invalid URL' },
  { fault: 'an unexpected login', exit: 0, output: 'DATABASE_URL=postgresql://owner:fixture_secret@127.0.0.1:5432/survey', message: 'restricted production admin' },
])('keeps VPS environment secrets out of setup errors after $fault', ({ exit, output, message }) => {
  const root = mkdtempSync(join(tmpdir(), 'survey-setup-secret-'));
  try {
    for (const dir of ['scripts', 'bin']) mkdirSync(join(root, dir));
    writeFileSync(join(root, 'scripts/admin-connect.mjs'), readFileSync('scripts/admin-connect.mjs'));
    writeFileSync(join(root, 'bin/ssh'), `#!/bin/sh\necho '${output}'\necho '${output}' >&2\nexit ${exit}\n`, { mode: 0o755 });
    const result = spawnSync(process.execPath, [join(root, 'scripts/admin-connect.mjs')], {
      encoding: 'utf8', env: { PATH: join(root, 'bin'), SURVEY_VPS_SSH: 'fixture@vps.invalid' },
    });
    expect(result.status).not.toBe(0);
    // The expected message proves the stub was read and this fault, not another, stopped the setup.
    expect(result.stderr).toContain(message);
    expect(result.stdout + result.stderr).not.toContain('fixture_sec');
    expect(existsSync(join(root, '.local/admin-production.json'))).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

it.skipIf(process.platform === 'win32')('starts the local server without automatically migrating the shared production database', async () => {
  const root = mkdtempSync(join(tmpdir(), 'survey-local-launch-'));
  try {
    for (const dir of ['scripts', 'server', '.venv/bin', '.local', 'dist/admin', 'bin']) mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, 'scripts/admin-local.mjs'), readFileSync('scripts/admin-local.mjs'));
    const port = await freePort();
    writeFileSync(join(root, '.local/admin-production.json'), JSON.stringify({
      DATABASE_URL: `postgresql://survey_admin_app:fixture@127.0.0.1:${port}/survey`, DB_SSLMODE: 'require',
      VPS_SSH_HOST: 'fixture@vps.invalid', VPS_DB_PORT: '5432',
    }));
    // Stands in for the tunnel: records its arguments and opens the forwarded port on this machine only.
    writeFileSync(join(root, 'bin/ssh'), `#!${process.execPath}
      const args = process.argv.slice(2);
      require('node:fs').writeFileSync(${JSON.stringify(join(root, 'tunnel'))}, args.join(' '));
      require('node:net').createServer(socket => socket.on('error', () => {})).listen(Number(args[args.indexOf('-L') + 1].split(':')[1]), '127.0.0.1');
    `, { mode: 0o755 });
    writeFileSync(join(root, 'dist/admin/index.html'), '<div id="app"></div>');
    // The interpreter boundary is external to the launcher. Record real
    // subprocess invocations without starting a database or HTTP server.
    writeFileSync(join(root, '.venv/bin/python'), '#!/bin/sh\nprintf "%s\\n" "$@" >> "' + join(root, 'calls') + '"\nexit 0\n', { mode: 0o755 });
    const result = spawnSync(process.execPath, [join(root, 'scripts/admin-local.mjs')], {
      encoding: 'utf8', env: { PATH: join(root, 'bin') }, timeout: 20_000,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(root, 'tunnel'), 'utf8')).toContain(`127.0.0.1:${port}:127.0.0.1:5432`);
    const calls = readFileSync(join(root, 'calls'), 'utf8');
    expect(calls).toContain('waitress');
    expect(calls).not.toContain('migrate');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
