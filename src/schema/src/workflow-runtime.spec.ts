import { describe, expect, it } from 'vitest';
import {
  assignVariable,
  buildPayload,
  createStepGuard,
  delayMs,
  getPath,
  interpolate,
  listOf,
  matches,
  MAX_DELAY_MS,
  MAX_LOOP,
  MAX_STEPS,
  parseMapping,
  placeholders,
  resolveValue,
  type WorkflowScope,
} from './workflow-runtime';

const scope = (over: Partial<WorkflowScope> = {}): WorkflowScope => ({
  values: { name: 'An', age: 20 },
  vars: {},
  ...over,
});

describe('getPath', () => {
  it('đọc đường dẫn lồng nhau', () => {
    expect(getPath({ a: { b: [1, { c: 'x' }] } }, 'a.b.1.c')).toBe('x');
  });

  it('không có thì undefined, không ném lỗi', () => {
    expect(getPath({ a: 1 }, 'a.b.c')).toBeUndefined();
    expect(getPath(null, 'a')).toBeUndefined();
  });

  it('không lộ thuộc tính kế thừa (constructor, __proto__)', () => {
    expect(getPath({}, 'constructor')).toBeUndefined();
    expect(getPath({}, '__proto__')).toBeUndefined();
    expect(getPath('abc', 'length')).toBeUndefined();
  });
});

describe('interpolate / resolveValue', () => {
  it('thay các placeholder từ mọi gốc', () => {
    const s = scope({ result: { id: 7 }, vars: { total: 3 }, params: { id: 'p1' }, item: { name: 'Bình' }, index: 2 });
    expect(interpolate('Đã tạo {{values.name}} #{{result.id}} ({{vars.total}}) {{params.id}} {{item.name}}@{{index}}', s)).toBe(
      'Đã tạo An #7 (3) p1 Bình@2',
    );
  });

  it('cho phép khoảng trắng trong ngoặc và để trống khi thiếu giá trị', () => {
    expect(interpolate('[{{ values.name }}] [{{values.none}}]', scope())).toBe('[An] []');
  });

  it('đối tượng được ghi dạng JSON, chuỗi không khớp cú pháp được giữ nguyên', () => {
    expect(interpolate('{{result}} {{ 1abc }} {x}', scope({ result: { a: 1 } }))).toBe('{"a":1} {{ 1abc }} {x}');
  });

  it('resolveValue giữ kiểu khi cả chuỗi là một placeholder', () => {
    const s = scope({ result: { price: 12.5, ok: true } });
    expect(resolveValue('{{result.price}}', s)).toBe(12.5);
    expect(resolveValue('{{ result.ok }}', s)).toBe(true);
    expect(resolveValue('Giá {{result.price}}', s)).toBe('Giá 12.5');
    expect(resolveValue(5, s)).toBe(5);
  });

  it('placeholders liệt kê đường dẫn', () => {
    expect(placeholders('a {{values.x}} b {{ vars.y.z }}')).toEqual(['values.x', 'vars.y.z']);
  });
});

describe('mapping và payload', () => {
  it('parseMapping bỏ dòng sai cú pháp', () => {
    expect(parseMapping(['name={{values.n}}', 'bad', '=x', '1a=2', 'note = hi = there'])).toEqual([
      ['name', '{{values.n}}'],
      ['note', 'hi = there'],
    ]);
    expect(parseMapping(undefined)).toEqual([]);
  });

  it('không có ánh xạ thì gửi nguyên values', () => {
    expect(buildPayload(undefined, scope())).toEqual({ name: 'An', age: 20 });
    expect(buildPayload([], scope())).toEqual({ name: 'An', age: 20 });
  });

  it('ép kiểu theo kiểu field đích: number, boolean; giá trị không ép được thì giữ nguyên', () => {
    const types = { qty: 'number', ok: 'boolean', name: 'string' };
    const s = scope({ values: { q: '42' } });
    expect(buildPayload(['qty={{values.q}}', 'ok=true', 'name=007', 'qty2=5'], s, types)).toEqual({
      qty: 42,
      ok: true,
      name: '007',
      qty2: '5',
    });
    expect(buildPayload(['qty=abc', 'ok=maybe'], s, types)).toEqual({ qty: 'abc', ok: 'maybe' });
    expect(buildPayload(['qty='], s, types)).toEqual({ qty: '' });
  });

  it('có ánh xạ thì chỉ gửi field được ánh xạ, giữ kiểu số', () => {
    const s = scope({ item: { qty: 3 } });
    expect(buildPayload(['title=Mua {{values.name}}', 'qty={{item.qty}}'], s)).toEqual({ title: 'Mua An', qty: 3 });
  });
});

describe('matches', () => {
  it('mặc định đọc từ values, hỗ trợ đường dẫn lồng', () => {
    expect(matches({ field: 'name', operator: 'eq', value: 'An' }, scope())).toBe(true);
    expect(matches({ field: 'a.b', operator: 'eq', value: '1' }, scope({ values: { a: { b: 1 } } }))).toBe(true);
  });

  it('chọn gốc result, vars, item, params', () => {
    const s = scope({ result: { stock: 2 }, vars: { n: 5 }, item: { done: true }, params: { id: 'x' } });
    expect(matches({ source: 'result', field: 'stock', operator: 'lt', value: '3' }, s)).toBe(true);
    expect(matches({ source: 'vars', field: 'n', operator: 'gt', value: '4' }, s)).toBe(true);
    expect(matches({ source: 'item', field: 'done', operator: 'eq', value: 'true' }, s)).toBe(true);
    expect(matches({ source: 'params', field: 'id', operator: 'neq', value: 'y' }, s)).toBe(true);
  });

  it('field trống thì so sánh chính gốc (ví dụ phần tử là số)', () => {
    expect(matches({ source: 'item', operator: 'gt', value: '1' }, scope({ item: 5 }))).toBe(true);
  });

  it('value có thể là placeholder so với biến khác', () => {
    const s = scope({ vars: { limit: 18 } });
    expect(matches({ field: 'age', operator: 'gt', value: '{{vars.limit}}' }, s)).toBe(true);
  });

  it('empty và contains', () => {
    expect(matches({ field: 'missing', operator: 'empty' }, scope())).toBe(true);
    expect(matches({ field: 'name', operator: 'contains', value: 'n' }, scope())).toBe(true);
  });

  it('source không hợp lệ rơi về values', () => {
    expect(matches({ source: 'constructor', field: 'name', operator: 'eq', value: 'An' }, scope())).toBe(true);
  });
});

describe('assignVariable', () => {
  it('set, add, append', () => {
    const vars: Record<string, unknown> = {};
    const s = scope({ item: { price: 4 } });
    assignVariable(vars, { name: 'label', value: 'x{{values.name}}' }, s);
    assignVariable(vars, { name: 'sum', mode: 'add', value: '{{item.price}}' }, s);
    assignVariable(vars, { name: 'sum', mode: 'add', value: '{{item.price}}' }, s);
    assignVariable(vars, { name: 'names', mode: 'append', value: '{{values.name}}' }, s);
    assignVariable(vars, { name: 'names', mode: 'append', value: 'B' }, s);
    expect(vars).toEqual({ label: 'xAn', sum: 8, names: ['An', 'B'] });
  });

  it('từ chối tên biến sai và cộng giá trị không phải số', () => {
    expect(() => assignVariable({}, { name: '1x', value: 'a' }, scope())).toThrow('không hợp lệ');
    expect(() => assignVariable({}, { name: '__proto__', value: 'a' }, scope())).toThrow('không hợp lệ');
    expect(() => assignVariable({}, { name: 'n', mode: 'add', value: 'abc' }, scope())).toThrow('không phải số');
  });
});

describe('listOf và delayMs', () => {
  it('lấy mảng theo đường dẫn, mặc định result; không phải mảng thì rỗng', () => {
    expect(listOf(undefined, scope({ result: [1, 2] }))).toEqual([1, 2]);
    expect(listOf('vars.items', scope({ vars: { items: ['a'] } }))).toEqual(['a']);
    expect(listOf('result', scope({ result: { a: 1 } }))).toEqual([]);
  });

  it('cắt ở MAX_LOOP', () => {
    expect(listOf('result', scope({ result: new Array(MAX_LOOP + 50).fill(0) }))).toHaveLength(MAX_LOOP);
  });

  it('delayMs chặn giá trị xấu và quá lớn', () => {
    expect(delayMs('abc')).toBe(0);
    expect(delayMs(-5)).toBe(0);
    expect(delayMs(250)).toBe(250);
    expect(delayMs(10 ** 9)).toBe(MAX_DELAY_MS);
  });
});

describe('createStepGuard', () => {
  it('cho phép tới đúng số bước tối đa rồi ném lỗi', () => {
    const step = createStepGuard(3);
    step();
    step();
    step();
    expect(() => step()).toThrow('quá nhiều bước');
  });

  it('mỗi guard đếm riêng và mặc định là MAX_STEPS', () => {
    const a = createStepGuard();
    const b = createStepGuard(1);
    b();
    expect(() => b()).toThrow();
    for (let i = 0; i < MAX_STEPS; i++) a();
    expect(() => a()).toThrow();
  });
});
