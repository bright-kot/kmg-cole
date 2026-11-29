import { QueryClient } from "@tanstack/react-query";
import { createRouter, isRedirect } from "@tanstack/react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const loadSchoolContext = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession } } }));
vi.mock("@/lib/school-context", () => ({ loadSchoolContext }));

const { requireRole } = await import("@/lib/session");

function redirectSearch(e: unknown) {
  expect(isRedirect(e)).toBe(true);
  return (e as { options: { to: string; search: unknown } }).options;
}

describe("requireRole", () => {
  beforeEach(() => {
    getSession.mockReset();
    loadSchoolContext.mockReset();
  });

  it("redirects to the login page with the role when signed out", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    const err = await requireRole("parent").catch((e: unknown) => e);
    expect(redirectSearch(err)).toMatchObject({ to: "/", search: { role: "parent" } });
    expect(loadSchoolContext).not.toHaveBeenCalled();
  });

  it("refuses a user who lacks the role (e.g. a parent opening the direction area)", async () => {
    getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } } });
    loadSchoolContext.mockResolvedValue(null);
    const err = await requireRole("direction").catch((e: unknown) => e);
    expect(redirectSearch(err)).toMatchObject({
      to: "/",
      search: { role: "direction", error: "role" },
    });
    expect(loadSchoolContext).toHaveBeenCalledWith("u1", "direction");
  });

  it("returns the school context for the role", async () => {
    const school = { userId: "u1", role: "enseignant", schoolId: "s1" };
    getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } } });
    loadSchoolContext.mockResolvedValue(school);
    await expect(requireRole("enseignant")).resolves.toEqual({ school });
  });
});

describe("role areas", () => {
  // Importing every page is slow on a small machine: load the tree once.
  let routeTree: typeof import("@/routeTree.gen").routeTree;
  beforeAll(async () => {
    ({ routeTree } = await import("@/routeTree.gen"));
  }, 60_000);

  it.each(["/direction", "/enseignant", "/parent"])("%s has its own page", (path) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes(path).at(-1)?.routeId).toBe(`${path}/`);
  });
});
