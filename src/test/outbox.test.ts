import { describe, expect, it } from "vitest";
import { enqueueOp, flushOps, type OutboxOp } from "@/lib/outbox-core";
import { toAuthEmail } from "@/lib/auth-ids";

const op = (id: string): OutboxOp => ({ id, table: "grades", payload: {}, onConflict: "id", label: id, createdAt: 0 });

describe("flushOps", () => {
  it("stops at the first network failure and keeps the rest in order", async () => {
    const res = await flushOps([op("a"), op("b"), op("c")], async (o) => (o.id === "b" ? "retry" : "ok"));
    expect(res.sent.map((o) => o.id)).toEqual(["a"]);
    expect(res.remaining.map((o) => o.id)).toEqual(["b", "c"]);
  });
  it("drops rejected ops and continues", async () => {
    const res = await flushOps([op("a"), op("b")], async (o) => (o.id === "a" ? { reject: "invalide" } : "ok"));
    expect(res.rejected[0]?.reason).toBe("invalide");
    expect(res.sent.map((o) => o.id)).toEqual(["b"]);
    expect(res.remaining).toEqual([]);
  });
  it("treats a thrown error as retry", async () => {
    const res = await flushOps([op("a")], async () => {
      throw new Error("Failed to fetch");
    });
    expect(res.remaining).toHaveLength(1);
  });
});

describe("enqueueOp", () => {
  it("replaces an op with the same id", () => {
    const q = enqueueOp(enqueueOp([], { ...op("a"), label: "old" }), { ...op("a"), label: "new" });
    expect(q).toHaveLength(1);
    expect(q[0]?.label).toBe("new");
  });
});

describe("toAuthEmail", () => {
  it("maps local and international phone numbers to the same login", () => {
    expect(toAuthEmail("0812 345 678")).toBe(toAuthEmail("+243812345678"));
    expect(toAuthEmail("Papa@Mail.cd ")).toBe("papa@mail.cd");
  });
});
