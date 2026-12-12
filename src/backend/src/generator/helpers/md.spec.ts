import { helpers } from './index';

describe('helper md', () => {
  it('escape ký tự Markdown và HTML trong tên project', () => {
    expect(
      helpers.md('A <img src=x onerror=1> [x](javascript:alert(1)) *b*'),
    ).toBe(
      'A \\<img src=x onerror=1\\> \\[x\\]\\(javascript:alert\\(1\\)\\) \\*b\\*',
    );
  });

  it('giữ nguyên tên bình thường', () => {
    expect(helpers.md('Quản lý kho hàng')).toBe('Quản lý kho hàng');
  });
});
