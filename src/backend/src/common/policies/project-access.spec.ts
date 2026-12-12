import { canGrant, effectiveAccess, hasProjectAccess } from './project-access';

describe('hasProjectAccess', () => {
  const project = { ownerId: 'u1' };

  it('cho phép chủ sở hữu', () => {
    expect(hasProjectAccess({ id: 'u1', role: 'staff' }, project, 'edit')).toBe(
      true,
    );
  });

  it('cho phép admin dù không sở hữu', () => {
    expect(hasProjectAccess({ id: 'u9', role: 'admin' }, project, 'view')).toBe(
      true,
    );
  });

  it('từ chối người khác khi không có grant', () => {
    expect(hasProjectAccess({ id: 'u2', role: 'staff' }, project, 'view')).toBe(
      false,
    );
  });

  it('grant view cho xem nhưng không cho sửa', () => {
    const user = { id: 'u2', role: 'user' as const };
    expect(hasProjectAccess(user, project, 'view', 'view')).toBe(true);
    expect(hasProjectAccess(user, project, 'edit', 'view')).toBe(false);
  });

  it('chỉ giữ quyền xem từ grant edit cũ khi staff bị hạ xuống user', () => {
    const user = { id: 'u2', role: 'user' as const };
    expect(hasProjectAccess(user, project, 'view', 'edit')).toBe(true);
    expect(hasProjectAccess(user, project, 'edit', 'edit')).toBe(false);
  });

  it('grant edit bao gồm view', () => {
    const user = { id: 'u2', role: 'staff' as const };
    expect(hasProjectAccess(user, project, 'view', 'edit')).toBe(true);
    expect(hasProjectAccess(user, project, 'edit', 'edit')).toBe(true);
  });
});

describe('effectiveAccess', () => {
  it('chủ và admin luôn là edit, người khác theo grant', () => {
    const project = { ownerId: 'o' };
    expect(effectiveAccess({ id: 'o', role: 'staff' }, project)).toBe('edit');
    expect(effectiveAccess({ id: 'a', role: 'admin' }, project)).toBe('edit');
    expect(effectiveAccess({ id: 's', role: 'staff' }, project, 'view')).toBe(
      'view',
    );
    expect(effectiveAccess({ id: 's', role: 'staff' }, project)).toBeNull();
  });
});

describe('canGrant', () => {
  const project = { ownerId: 'owner' };
  const admin = { id: 'a', role: 'admin' as const };
  const staff = { id: 's', role: 'staff' as const };
  const user = { id: 'u', role: 'user' as const };

  it('admin cấp edit cho staff và view cho user', () => {
    expect(canGrant(admin, 'edit', staff, 'edit', project)).toBeNull();
    expect(
      canGrant(admin, 'edit', { id: 'x', role: 'user' }, 'view', project),
    ).toBeNull();
  });

  it('user không cấp cho ai', () => {
    expect(canGrant(user, 'edit', user, 'view', project)).toBe(
      'granter-is-user',
    );
  });

  it('chỉ cấp cho role thấp hơn mình', () => {
    expect(
      canGrant(staff, 'edit', { id: 'x', role: 'staff' }, 'view', project),
    ).toBe('role-not-lower');
    expect(
      canGrant(staff, 'edit', { id: 'x', role: 'admin' }, 'view', project),
    ).toBe('role-not-lower');
  });

  it('staff chỉ có view thì không cấp edit', () => {
    expect(
      canGrant(staff, 'view', { id: 'x', role: 'user' }, 'edit', project),
    ).toBe('level-above-own');
  });

  it('staff chỉ cấp được mức mình đang có', () => {
    expect(
      canGrant(staff, 'view', { id: 'x', role: 'user' }, 'view', project),
    ).toBeNull();
  });

  it('staff không có quyền gì trên project thì không cấp được', () => {
    expect(
      canGrant(staff, null, { id: 'x', role: 'user' }, 'view', project),
    ).toBe('level-above-own');
  });

  it('edit chỉ dành cho staff trở lên', () => {
    expect(
      canGrant(admin, 'edit', { id: 'x', role: 'user' }, 'edit', project),
    ).toBe('edit-needs-staff');
  });

  it('không cấp cho chủ project', () => {
    expect(
      canGrant(admin, 'edit', { id: 'owner', role: 'staff' }, 'edit', project),
    ).toBe('target-is-owner');
  });
});
