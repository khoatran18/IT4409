// [CodeFlow · test]
// Công cụ test: sinh app thật, ghi ra thư mục tạm, dựng DB bằng Docker để chạy test với app sinh
// ra.

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import { generateZip } from '../../src/generator/pipeline';
import { generateSecrets } from '../../src/generator/secrets';

export const TEST_ADMIN = {
  email: 'admin@test.local',
  password: 'Passw0rd-test',
};

/** Sinh zip như endpoint, giải nén vào thư mục tạm, trả về thư mục gốc của app (chứa docker-compose.yml) */
export async function writeGenerated(schema: unknown): Promise<string> {
  const tmp = mkdtempSync(join(tmpdir(), 'cf-generated-'));
  const { name, data } = await generateZip(schema, {
    deploy: { secrets: generateSecrets(), admin: TEST_ADMIN },
  });
  for (const [path, content] of Object.entries(unzipSync(data))) {
    const target = join(tmp, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, {
      mode: path.endsWith('.sh') ? 0o755 : 0o644,
    });
  }
  return join(tmp, name);
}

/** `dir` là thư mục gốc app trong thư mục tạm; xóa cả thư mục tạm cha */
export function removeDir(dir: string) {
  rmSync(dirname(dir), { recursive: true, force: true });
}

export function run(
  cwd: string,
  command: string,
  args: string[],
  env: Record<string, string> = {},
) {
  return execFileSync(command, args, {
    cwd,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 540_000,
  });
}

const handedOut = new Set<number>();

/**
 * Cổng trống ngẫu nhiên nằm dưới dải cổng tạm của hệ điều hành (từ 32768) để docker và kết nối đi ra
 * không chiếm mất trước khi dùng, và không bao giờ trả cùng một cổng hai lần trong một lần chạy test.
 */
export async function freePort(): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const port = 20000 + Math.floor(Math.random() * 12000);
    if (handedOut.has(port) || !(await isFree(port))) continue;
    handedOut.add(port);
    return port;
  }
  throw new Error('Không tìm được cổng trống');
}

function isFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '0.0.0.0', () => server.close(() => resolve(true)));
  });
}

export function dockerAvailable(): boolean {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore', timeout: 20_000 });
    return true;
  } catch {
    return false;
  }
}

export interface TempPostgres {
  port: number;
  url: (database: string) => string;
  createDatabase: (name: string) => void;
  stop: () => void;
}

const PASSWORD = 'cf-test';

/** Postgres tạm trên cổng ngẫu nhiên, chỉ lắng nghe 127.0.0.1; luôn gọi stop() khi xong */
export async function startPostgres(): Promise<TempPostgres> {
  const port = await freePort();
  const name = `cf-generated-pg-${process.pid}-${port}`;
  execFileSync('docker', [
    'run',
    '-d',
    '--rm',
    '--name',
    name,
    '-e',
    `POSTGRES_PASSWORD=${PASSWORD}`,
    '-p',
    `127.0.0.1:${port}:5432`,
    'postgres:16-alpine',
  ]);
  const stop = () => {
    try {
      execFileSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
    } catch {
      // đã dừng
    }
  };
  try {
    const deadline = Date.now() + 60_000;
    for (;;) {
      try {
        execFileSync(
          'docker',
          ['exec', name, 'psql', '-U', 'postgres', '-tAc', 'SELECT 1'],
          { stdio: 'ignore' },
        );
        break;
      } catch {
        if (Date.now() > deadline)
          throw new Error('Postgres tạm không khởi động được');
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  } catch (err) {
    stop();
    throw err;
  }
  return {
    port,
    url: (database) =>
      `postgresql://postgres:${PASSWORD}@127.0.0.1:${port}/${database}`,
    createDatabase: (db) =>
      void execFileSync(
        'docker',
        [
          'exec',
          name,
          'psql',
          '-U',
          'postgres',
          '-c',
          `CREATE DATABASE "${db}"`,
        ],
        { stdio: 'ignore' },
      ),
    stop,
  };
}

export interface TempMysql {
  port: number;
  url: (database: string) => string;
  createDatabase: (name: string) => void;
  stop: () => void;
}

/** MySQL tạm, cùng cách dùng với startPostgres; đăng nhập bằng root để `prisma db push` có đủ quyền */
export async function startMysql(): Promise<TempMysql> {
  const port = await freePort();
  const name = `cf-generated-mysql-${process.pid}-${port}`;
  execFileSync('docker', [
    'run',
    '-d',
    '--rm',
    '--name',
    name,
    '-e',
    `MYSQL_ROOT_PASSWORD=${PASSWORD}`,
    '-p',
    `127.0.0.1:${port}:3306`,
    'mysql:8',
  ]);
  const stop = () => {
    try {
      execFileSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
    } catch {
      // đã dừng
    }
  };
  const mysql = (sql: string) =>
    execFileSync(
      'docker',
      [
        'exec',
        name,
        'mysql',
        '-h127.0.0.1',
        '-uroot',
        `-p${PASSWORD}`,
        '-e',
        sql,
      ],
      { stdio: 'ignore' },
    );
  try {
    // server tạm lúc khởi tạo không mở TCP nên -h127.0.0.1 chỉ thành công khi server thật đã lên
    const deadline = Date.now() + 120_000;
    for (;;) {
      try {
        mysql('SELECT 1');
        break;
      } catch {
        if (Date.now() > deadline)
          throw new Error('MySQL tạm không khởi động được');
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  } catch (err) {
    stop();
    throw err;
  }
  return {
    port,
    url: (database) => `mysql://root:${PASSWORD}@127.0.0.1:${port}/${database}`,
    createDatabase: (db) => void mysql(`CREATE DATABASE \`${db}\``),
    stop,
  };
}

export interface RunningServer {
  base: string;
  stop: () => Promise<void>;
}

export async function startServer(
  cwd: string,
  env: Record<string, string>,
): Promise<RunningServer> {
  const port = await freePort();
  const child: ChildProcess = spawn('node', ['dist/server.js'], {
    cwd,
    env: { ...process.env, ...env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout?.on('data', (d) => (output += d));
  child.stderr?.on('data', (d) => (output += d));
  const base = `http://127.0.0.1:${port}/api`;
  const deadline = Date.now() + 30_000;
  for (;;) {
    if (child.exitCode !== null)
      throw new Error(`Server thoát sớm:\n${output}`);
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) break;
    } catch {
      // chưa lắng nghe
    }
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`Server không lên:\n${output}`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return {
    base,
    stop: () =>
      new Promise((resolve) => {
        child.once('exit', () => resolve());
        child.kill('SIGTERM');
      }),
  };
}
