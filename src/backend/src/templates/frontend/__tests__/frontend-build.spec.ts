import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { inventorySample, schoolAdminSample, shopSample, type ProjectSchema } from '@codeflow/schema';
import { generate } from '../../../generator/pipeline';
import { generateWithoutValidation, kitchenSinkSample } from './fixtures';

// Bật bằng pnpm --filter backend test:templates-fe. Có thể dùng bộ phụ thuộc cục bộ khi chạy ngoại tuyến.
const enabled = process.env.RUN_FE_BUILD === '1';

describe.each<[string, ProjectSchema, (schema: ProjectSchema) => ReturnType<typeof generate>]>([
  ['school-admin', schoolAdminSample, generate],
  ['inventory', inventorySample, generate],
  ['shop (quan hệ 1-n)', shopSample, generate],
  ['kitchen-sink (trang kéo thả đủ 11 component)', {
    ...kitchenSinkSample, auth: { allowSelfRegister: true },
  }, generateWithoutValidation],
])('app FE sinh ra từ schema %s', (name, schema, generateFiles) => {
  let dir: string;

  beforeAll(async () => {
    if (!enabled) return;
    dir = mkdtempSync(join(tmpdir(), 'codeflow-fe-'));
    for (const file of await generateFiles(schema)) {
      if (!file.path.startsWith('frontend/')) continue;
      const out = join(dir, file.path.replace(/^frontend\//, ''));
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, file.content);
    }
  });

  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  (enabled ? it : it.skip)('kiểm tra kiểu, build và chạy các ca kiểm tra giao diện', () => {
    const run = (cmd: string) => {
      try {
        return execSync(cmd, { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
      } catch (e) {
        // tsc in lỗi ra stdout; đưa vào message để thấy ngay lỗi biên dịch của file sinh ra
        const { stdout, stderr, message } = e as { stdout?: string; stderr?: string; message?: string };
        throw new Error(`${cmd} thất bại:\n${stdout ?? ''}${stderr || message || ''}`);
      }
    };
    const installed = process.env.CODEFLOW_FE_BUILD_DEPS;
    if (installed) symlinkSync(installed, join(dir, 'node_modules'), 'dir');
    else run('npm install --prefer-offline --no-audit --no-fund');
    run('node node_modules/typescript/bin/tsc --noEmit');
    run('node node_modules/vite/bin/vite.js build');

    if (name.startsWith('kitchen-sink')) {
      // Tận dụng Vitest/jsdom của Studio để kiểm tra giao diện sinh ra mà không thêm phụ thuộc cho ứng dụng.
      const modules = join(__dirname, '../../../../../frontend/node_modules');
      if (!installed) {
        for (const dependency of ['vitest', 'jsdom']) {
          symlinkSync(join(modules, dependency), join(dir, 'node_modules', dependency), 'dir');
        }
      }
      copyFileSync(join(__dirname, 'validation.test.tsx.raw'), join(dir, 'validation.test.tsx'));
      const results = run('node node_modules/vitest/vitest.mjs run validation.test.tsx --environment jsdom --pool threads');
      // vitest thoát với mã lỗi khi có test đỏ (run() đã ném), và dòng tổng kết không được có "failed"
      expect(results).toMatch(/Tests.*passed/);
      expect(results).not.toMatch(/Tests.*failed/);
    }
  }, 600_000);
});
