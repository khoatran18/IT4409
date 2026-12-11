import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generate } from './pipeline';
import { schoolAdminSample } from '@codeflow/schema';

const schemaSource = join(__dirname, '../../../schema/src/workflow-runtime.ts');
const templateSource = join(
  __dirname,
  '../templates/frontend/src/workflows/runtime.ts.raw',
);

describe('runtime workflow dùng chung', () => {
  it('bản chép trong template giống hệt nguồn ở @codeflow/schema', () => {
    // Studio (preview) và app sinh ra phải dùng cùng một ngữ nghĩa nội suy/điều kiện/biến.
    // Lệch nhau thì sửa `schema/src/workflow-runtime.ts` rồi chép lại sang template.
    expect(readFileSync(templateSource, 'utf8')).toBe(
      readFileSync(schemaSource, 'utf8'),
    );
  });

  it('app sinh ra chứa runtime nguyên văn và không còn file conditions', async () => {
    const files = await generate(schoolAdminSample);
    const runtime = files.find(
      (f) => f.path === 'frontend/src/workflows/runtime.ts',
    );
    expect(runtime).toBeDefined();
    // Prettier có thể đổi định dạng nhưng không đổi hàm công khai
    for (const name of [
      'interpolate',
      'resolveValue',
      'buildPayload',
      'matches',
      'assignVariable',
      'listOf',
      'recordId',
      'delayMs',
    ]) {
      expect(runtime!.content).toContain(`export function ${name}`);
    }
    expect(
      files.some((f) => f.path === 'frontend/src/workflows/conditions.ts'),
    ).toBe(false);
  });
});
