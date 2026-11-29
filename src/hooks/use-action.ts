import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { friendlyError } from "@/lib/admin";

/**
 * Runs an online-only management action: toast on success/failure, then refreshes
 * every query whose key starts with one of `refresh`.
 */
export function useAction() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function run(
    success: string,
    fn: () => Promise<unknown>,
    refresh: string[],
  ): Promise<boolean> {
    setBusy(true);
    try {
      await fn();
      if (success) toast.success(success);
      await Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: [k] })));
      return true;
    } catch (e) {
      toast.error(friendlyError(e instanceof Error ? e.message : String(e)));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { run, busy };
}

/** Awaits a Supabase call and throws its error, so useAction can report it. */
export async function must<T extends { error: { message: string } | null }>(
  p: PromiseLike<T>,
): Promise<T> {
  const r = await p;
  if (r.error) throw new Error(r.error.message);
  return r;
}
