import { Tx } from './prisma.service';
import { Principal } from './common';
export async function audit(tx: Tx, p: Principal, action: string, detail: Record<string, unknown> = {}) {
  await tx.auditLog.create({ data: { tenantId: p.tid!, actorId: p.kind === 'emp' ? p.sub : null, actorName: p.name, action, detail: detail as object } });
}
/** So sánh trước/sau, chỉ giữ trường thay đổi */
export function diff(before: Record<string, any>, after: Record<string, any>) {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of Object.keys(after)) {
    const a = JSON.stringify(before[k] ?? null), b = JSON.stringify(after[k] ?? null);
    if (a !== b) out[k] = { from: before[k] ?? null, to: after[k] ?? null };
  }
  return out;
}
