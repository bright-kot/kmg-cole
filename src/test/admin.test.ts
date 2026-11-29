import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { beforeAll, describe, expect, it } from "vitest";
import {
  deleteBlocker,
  friendlyError,
  generatePassword,
  matchesSearch,
  normalizeStudent,
  type StudentInput,
} from "@/lib/admin";

const base: StudentInput = {
  last_name: "",
  post_name: "",
  first_name: "",
  sex: "",
  birth_date: "",
  matricule: "",
};

describe("normalizeStudent", () => {
  it("capitalises names like an RDC register and nulls empty fields", () => {
    expect(
      normalizeStudent({
        ...base,
        last_name: "  kabila ",
        post_name: "mwamba  ilunga",
        first_name: "  grâce",
      }),
    ).toEqual({
      last_name: "KABILA",
      post_name: "MWAMBA ILUNGA",
      first_name: "Grâce",
      sex: null,
      birth_date: null,
      matricule: null,
    });
  });

  it("refuses a missing name, an invalid sex or date", () => {
    expect(() => normalizeStudent({ ...base, last_name: " " })).toThrow(/nom/);
    expect(() => normalizeStudent({ ...base, last_name: "Tshala", sex: "X" })).toThrow(/Sexe/);
    expect(() =>
      normalizeStudent({ ...base, last_name: "Tshala", birth_date: "pas une date" }),
    ).toThrow(/Date/);
  });
});

describe("generatePassword", () => {
  it("has the requested length and only unambiguous characters", () => {
    for (let i = 0; i < 50; i++) {
      const pw = generatePassword();
      expect(pw).toHaveLength(8);
      expect(pw).not.toMatch(/[0o1liI]/);
    }
  });

  it("is driven by the random source (no Math.random)", () => {
    expect(generatePassword(4, (n) => new Uint32Array(n))).toBe("aaaa");
  });
});

describe("friendlyError", () => {
  it("maps common Supabase errors to French", () => {
    expect(friendlyError("TypeError: Failed to fetch")).toMatch(/connexion/);
    expect(friendlyError('duplicate key value violates unique constraint "x"')).toMatch(
      /existe déjà/,
    );
    expect(friendlyError("new row violates row-level security policy")).toMatch(/non autorisée/);
    expect(friendlyError('update or delete on table "x" violates foreign key constraint')).toMatch(
      /liées/,
    );
  });

  it("keeps the database's own French messages", () => {
    expect(friendlyError("La note dépasse le maximum (10)")).toBe(
      "La note dépasse le maximum (10)",
    );
  });
});

describe("deleteBlocker", () => {
  it("blocks deletion when payments or grades exist", () => {
    expect(deleteBlocker({ grades: 0, payments: 0 })).toBeNull();
    expect(deleteBlocker({ grades: 3, payments: 0 })).toMatch(/3 note/);
    expect(deleteBlocker({ grades: 3, payments: 1 })).toMatch(/1 paiement/);
  });
});

describe("matchesSearch", () => {
  it("ignores accents, case and word order", () => {
    expect(matchesSearch("MBUYI Kalonji Élodie", "elodie mbuyi")).toBe(true);
    expect(matchesSearch("MBUYI Kalonji Élodie", "")).toBe(true);
    expect(matchesSearch("MBUYI Kalonji Élodie", "kabasele")).toBe(false);
  });
});

describe("direction pages", () => {
  // Importing every page is slow on a small machine: load the tree once.
  let routeTree: typeof import("@/routeTree.gen").routeTree;
  beforeAll(async () => {
    ({ routeTree } = await import("@/routeTree.gen"));
  }, 60_000);

  it.each(["/direction/classes", "/direction/eleves", "/direction/comptes"])(
    "%s exists",
    (path) => {
      const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
      expect(router.matchRoutes(path).at(-1)?.routeId).toBe(path);
    },
  );
});
