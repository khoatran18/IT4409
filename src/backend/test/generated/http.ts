// [CodeFlow · test]
// Hàm gọi HTTP vào app sinh ra trong test (đăng nhập, gọi với token).

export type Json = Record<string, any>;

/** Token admin theo base URL; call() tự gắn trừ khi truyền token riêng (null = không gửi token) */
export const adminTokens = new Map<string, string>();

export async function call(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  raw?: string,
  token?: string | null,
) {
  const bearer = token === undefined ? adminTokens.get(base) : token;
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined || raw !== undefined
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    body: (text ? JSON.parse(text) : undefined) as Json,
  };
}

export const callAs =
  (base: string, token: string | null) =>
  (method: string, path: string, body?: unknown) =>
    call(base, method, path, body, undefined, token);

export async function login(base: string, email: string, password: string) {
  const res = await call(
    base,
    'POST',
    '/auth/login',
    { email, password },
    undefined,
    null,
  );
  return res;
}

/** Admin tạo user rồi đăng nhập, trả về access token */
export async function createUserToken(
  base: string,
  email: string,
  role: string,
) {
  const password = 'Passw0rd-user';
  const created = await call(base, 'POST', '/users', { email, password, role });
  expect(created.status).toBe(201);
  const res = await login(base, email, password);
  expect(res.status).toBe(200);
  return {
    id: created.body.data.id as string,
    token: res.body.data.accessToken as string,
    password,
  };
}
