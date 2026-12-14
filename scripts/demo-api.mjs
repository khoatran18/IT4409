#!/usr/bin/env node
// Chạy thử toàn bộ chức năng API của Studio và in bảng kết quả (dùng để chụp ảnh cho báo cáo).
//
// Cách dùng (Studio chạy local, có tài khoản dev: SEED_ON_START=true docker compose up -d):
//   node scripts/demo-api.mjs
// Biến tùy chọn: API_URL (mặc định http://localhost:3100/api/v1), ADMIN_EMAIL, ADMIN_PASSWORD.
// Script chỉ tạo dữ liệu thử rồi xóa project/thành viên đã tạo; không đụng dữ liệu có sẵn.

const API = process.env.API_URL ?? 'http://localhost:3100/api/v1';
const ADMIN = {
  email: process.env.ADMIN_EMAIL ?? 'admin@codeflow.local',
  password: process.env.ADMIN_PASSWORD ?? 'Admin@12345',
};
const run = Date.now().toString(36);
const PASSWORD = 'Demo@12345';

// Project mẫu nhỏ nhưng hợp lệ đầy đủ, để bước Generate chạy được
const SCHEMA = {
  meta: { name: `demo-${run}`, version: 1, database: 'postgres' },
  entities: [
    {
      name: 'Student',
      ownerOnly: false,
      fields: [
        { name: 'name', type: 'string', required: true },
        { name: 'email', type: 'string', unique: true },
        { name: 'age', type: 'number' },
      ],
    },
  ],
  roles: ['admin', 'user'],
  auth: { allowSelfRegister: false },
  permissions: { Student: { admin: 'CRUD', user: 'R' } },
  pages: [
    {
      id: 'p1',
      route: '/students',
      title: 'Sinh viên',
      requireRole: ['admin', 'user'],
      components: [
        { id: 'c1', type: 'Table', props: { entity: 'Student', columns: ['name', 'email', 'age'], pageSize: 10 } },
      ],
    },
  ],
  workflows: [],
};

const rows = [];
let section = '';

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(API + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* không phải JSON */ }
  return { status: res.status, data: json?.data, error: json?.error };
}

/** Ghi một dòng kết quả: đạt khi mã trạng thái đúng như mong đợi */
function check(title, method, path, res, expected, note = '') {
  const ok = res.status === expected;
  rows.push({ section, ok, title, endpoint: `${method} ${path}`, status: res.status, note });
  return ok;
}

function print() {
  const w = (key, min) => Math.max(min, ...rows.map((r) => String(r[key]).length));
  const wTitle = w('title', 10);
  const wEp = w('endpoint', 10);
  let last = '';
  for (const r of rows) {
    if (r.section !== last) {
      console.log(`\n== ${r.section}`);
      last = r.section;
    }
    console.log(`${r.ok ? '✔' : '✘'} ${r.title.padEnd(wTitle)}  ${r.endpoint.padEnd(wEp)}  ${r.status}${r.note ? `  ${r.note}` : ''}`);
  }
  const passed = rows.filter((r) => r.ok).length;
  console.log(`\nKết quả: ${passed}/${rows.length} chức năng đúng như mong đợi`);
  if (passed !== rows.length) process.exitCode = 1;
}

const cleanup = [];
try {
  // ---------- Xác thực ----------
  section = 'Xác thực (auth)';
  const email = `demo-${run}@example.com`;
  let r = await call('POST', '/auth/register', { body: { email, password: PASSWORD } });
  check('Đăng ký tài khoản mới', 'POST', '/auth/register', r, 201, 'role user');
  const user = { token: r.data?.accessToken, refresh: r.data?.refreshToken, id: r.data?.user?.id, email };

  r = await call('POST', '/auth/login', { body: ADMIN });
  check('Đăng nhập admin', 'POST', '/auth/login', r, 200);
  const admin = { token: r.data?.accessToken, refresh: r.data?.refreshToken, id: r.data?.user?.id };
  if (!admin.token) throw new Error('Không đăng nhập được admin. Hãy chạy Studio với SEED_ON_START=true.');

  r = await call('POST', '/auth/login', { body: { email: ADMIN.email, password: 'sai-mat-khau' } });
  check('Sai mật khẩu bị từ chối', 'POST', '/auth/login', r, 401);

  r = await call('GET', '/auth/me', { token: admin.token });
  check('Xem thông tin tài khoản', 'GET', '/auth/me', r, 200, r.data?.role);

  r = await call('GET', '/auth/me');
  check('Không có token bị từ chối', 'GET', '/auth/me', r, 401);

  r = await call('POST', '/auth/refresh', { body: { refreshToken: admin.refresh } });
  check('Làm mới phiên đăng nhập', 'POST', '/auth/refresh', r, 200);
  const admin2 = { token: r.data?.accessToken, refresh: r.data?.refreshToken };

  r = await call('POST', '/auth/refresh', { body: { refreshToken: admin.refresh } });
  check('Refresh token cũ không dùng lại được', 'POST', '/auth/refresh', r, 401);

  // ---------- Người dùng ----------
  section = 'Quản lý tài khoản (users, chỉ admin)';
  r = await call('GET', '/users', { token: admin2.token });
  check('Danh sách tài khoản', 'GET', '/users', r, 200);

  r = await call('POST', '/users', { token: admin2.token, body: { email: `staff-${run}@example.com`, password: PASSWORD, role: 'staff' } });
  check('Admin tạo tài khoản staff', 'POST', '/users', r, 201);
  const staffId = r.data?.id;

  r = await call('PATCH', `/users/${staffId}`, { token: admin2.token, body: { role: 'user' } });
  check('Đổi vai trò tài khoản', 'PATCH', '/users/:id', r, 200);

  r = await call('GET', '/users', { token: user.token });
  check('User thường không xem được danh sách', 'GET', '/users', r, 403);

  // ---------- Workspace ----------
  section = 'Workspace';
  r = await call('POST', '/workspaces', { token: admin2.token, body: { name: `Nhóm demo ${run}` } });
  check('Tạo workspace', 'POST', '/workspaces', r, 201);
  const wsId = r.data?.id;

  r = await call('GET', '/workspaces', { token: admin2.token });
  check('Danh sách workspace', 'GET', '/workspaces', r, 200);

  r = await call('POST', `/workspaces/${wsId}/members`, { token: admin2.token, body: { email: user.email } });
  check('Thêm thành viên', 'POST', '/workspaces/:id/members', r, 201);

  r = await call('GET', `/workspaces/${wsId}/members`, { token: admin2.token });
  check('Danh sách thành viên', 'GET', '/workspaces/:id/members', r, 200);

  r = await call('DELETE', `/workspaces/${wsId}/members/${user.id}`, { token: admin2.token });
  check('Xóa thành viên', 'DELETE', '/workspaces/:id/members/:userId', r, 204);

  // ---------- Project ----------
  section = 'Project';
  r = await call('POST', '/projects', { token: admin2.token, body: { name: `demo-${run}` } });
  check('Tạo project', 'POST', '/projects', r, 201);
  const projectId = r.data?.id;
  if (projectId) cleanup.push(() => call('DELETE', `/projects/${projectId}`, { token: admin2.token }));

  r = await call('POST', '/projects', { token: user.token, body: { name: 'khong-duoc-tao' } });
  check('User thường không tạo được project', 'POST', '/projects', r, 403);

  r = await call('GET', '/projects?page=1&pageSize=5', { token: admin2.token });
  check('Danh sách project (phân trang)', 'GET', '/projects', r, 200);

  r = await call('GET', `/projects/${projectId}`, { token: admin2.token });
  check('Xem một project', 'GET', '/projects/:id', r, 200);
  const version = r.data?.version;

  r = await call('PUT', `/projects/${projectId}`, { token: admin2.token, body: { schema: SCHEMA, version } });
  check('Lưu Project Schema', 'PUT', '/projects/:id', r, 200, `version ${version} -> ${r.data?.version}`);

  r = await call('PUT', `/projects/${projectId}`, { token: admin2.token, body: { schema: SCHEMA, version } });
  check('Lưu bằng bản cũ bị báo xung đột', 'PUT', '/projects/:id', r, 409);

  r = await call('GET', '/projects?page=abc', { token: admin2.token });
  check('Tham số sai bị từ chối', 'GET', '/projects?page=abc', r, 422);

  r = await call('GET', '/projects/khong-phai-uuid', { token: admin2.token });
  check('ID sai định dạng bị từ chối', 'GET', '/projects/:id', r, 422);

  // ---------- Kiểm tra và sinh code ----------
  section = 'Kiểm tra và sinh code (generate)';
  r = await call('POST', `/projects/${projectId}/validate`, { token: admin2.token });
  check('Kiểm tra đầy đủ Project Schema', 'POST', '/projects/:id/validate', r, 200, `valid: ${r.data?.valid}`);

  r = await call('GET', `/projects/${projectId}/code`, { token: admin2.token });
  check('Xem trước code sẽ sinh ra', 'GET', '/projects/:id/code', r, 200, `${Array.isArray(r.data) ? r.data.length : '?'} file`);

  const gen = await fetch(`${API}/projects/${projectId}/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${admin2.token}` },
    body: JSON.stringify({ adminEmail: 'admin@demo.local', adminPassword: 'Demo@12345' }),
  });
  const zip = await gen.arrayBuffer();
  check('Sinh code và tải file ZIP', 'POST', '/projects/:id/generate', { status: gen.status }, 200, `${gen.headers.get('content-type')}, ${Math.round(zip.byteLength / 1024)} KB`);

  r = await call('POST', `/projects/${projectId}/generate`, { token: admin2.token, body: { adminEmail: 'khong-phai-email', adminPassword: '123' } });
  check('Thông tin admin sai bị từ chối', 'POST', '/projects/:id/generate', r, 422);

  // ---------- Chia sẻ ----------
  section = 'Chia sẻ project (grants)';
  r = await call('GET', `/projects/${projectId}`, { token: user.token });
  check('Chưa được chia sẻ thì không thấy project', 'GET', '/projects/:id', r, 404);

  r = await call('POST', `/projects/${projectId}/grants`, { token: admin2.token, body: { email: user.email, level: 'view' } });
  check('Cấp quyền xem cho người khác', 'POST', '/projects/:id/grants', r, 201);

  r = await call('GET', `/projects/${projectId}`, { token: user.token });
  check('Người được chia sẻ xem được', 'GET', '/projects/:id', r, 200);

  r = await call('PUT', `/projects/${projectId}`, { token: user.token, body: { schema: SCHEMA, version: version + 1 } });
  check('Quyền xem thì không sửa được', 'PUT', '/projects/:id', r, 403);

  r = await call('GET', `/projects/${projectId}/grants`, { token: admin2.token });
  check('Danh sách người được chia sẻ', 'GET', '/projects/:id/grants', r, 200);

  r = await call('DELETE', `/projects/${projectId}/grants/${user.id}`, { token: admin2.token });
  check('Thu hồi quyền', 'DELETE', '/projects/:id/grants/:userId', r, 204);

  r = await call('GET', `/projects/${projectId}/audit`, { token: admin2.token });
  check('Lịch sử cấp và thu hồi quyền', 'GET', '/projects/:id/audit', r, 200, `${Array.isArray(r.data) ? r.data.length : '?'} bản ghi`);

  // ---------- Dọn dẹp và đăng xuất ----------
  section = 'Xóa dữ liệu thử và đăng xuất';
  r = await call('DELETE', `/projects/${projectId}`, { token: admin2.token });
  check('Admin xóa project', 'DELETE', '/projects/:id', r, 204);
  cleanup.length = 0;

  r = await call('POST', '/auth/logout', { token: admin2.token, body: { refreshToken: admin2.refresh } });
  check('Đăng xuất', 'POST', '/auth/logout', r, 204);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message === 'fetch failed') {
    console.error(`Không kết nối được tới ${API}. Hãy bật Studio trước: docker compose up -d (đợi vài giây cho backend khởi động).`);
  } else {
    console.error('Lỗi khi chạy:', message);
  }
  process.exitCode = 1;
} finally {
  for (const fn of cleanup) await fn().catch(() => undefined);
  if (rows.length > 0) print();
}
