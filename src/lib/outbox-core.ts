// Pure offline-queue logic. Each operation is idempotent (upsert on a stable key), so replaying is safe.
export interface OutboxOp {
  id: string;
  table: "grades" | "payments" | "reminders";
  payload: Record<string, unknown>;
  onConflict: string;
  label: string;
  createdAt: number;
}
export type SendResult = "ok" | "retry" | { reject: string };

export interface FlushOutcome {
  remaining: OutboxOp[];
  sent: OutboxOp[];
  rejected: { op: OutboxOp; reason: string }[];
}

/** Sends ops in order. Stops at the first "retry" (network down) and keeps it and every later op. */
export async function flushOps(ops: OutboxOp[], send: (op: OutboxOp) => Promise<SendResult>): Promise<FlushOutcome> {
  const sent: OutboxOp[] = [];
  const rejected: { op: OutboxOp; reason: string }[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    let res: SendResult;
    try {
      res = await send(op);
    } catch {
      res = "retry";
    }
    if (res === "retry") return { remaining: ops.slice(i), sent, rejected };
    if (res === "ok") sent.push(op);
    else rejected.push({ op, reason: res.reject });
  }
  return { remaining: [], sent, rejected };
}

/** Adds an op; a newer op with the same id replaces the older one (e.g. a corrected grade). */
export function enqueueOp(ops: OutboxOp[], op: OutboxOp): OutboxOp[] {
  return [...ops.filter((o) => o.id !== op.id), op];
}

export function isNetworkError(message: string) {
  return /fetch|network|Load failed|timeout|ECONN|Failed to/i.test(message);
}
