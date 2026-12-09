import { Tx } from './prisma.service';
import { Principal } from './common';
/** Danh sách phòng ban người dùng được xem: admin = null (tất cả); manager = phòng mình + phòng con; staff = [] */
export async function deptScope(tx: Tx, p: Principal): Promise<string[] | null> {
  if (p.role === 'admin') return null;
  const me = await tx.employee.findUnique({ where: { id: p.sub }, select: { departmentId: true } });
  if (!me || p.role !== 'manager') return [];
  const all = await tx.department.findMany({ select: { id: true, parentId: true } });
  const ids = new Set([me.departmentId]); let grow = true;
  while (grow) { grow = false; for (const d of all) if (d.parentId && ids.has(d.parentId) && !ids.has(d.id)) { ids.add(d.id); grow = true; } }
  return [...ids];
}
export const empWhere = (scope: string[] | null) => (scope ? { departmentId: { in: scope } } : {});
