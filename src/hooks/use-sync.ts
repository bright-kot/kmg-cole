import { useEffect, useState } from "react";
import { subscribeSync, type SyncState } from "@/lib/offline";

export function useSync() {
  const [s, setS] = useState<SyncState>({ pending: [], syncing: false, lastError: null, online: true });
  useEffect(() => subscribeSync(setS), []);
  return s;
}
