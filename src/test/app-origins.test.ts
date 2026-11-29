import { describe, expect, it } from "vitest";
import { allowServerFnRequest, corsHeaders, isAppOrigin, toApiUrl } from "@/lib/app-origins";

const site = "https://kmg-ecole.vercel.app";

describe("app-origins", () => {
  it("reconnaît seulement l'application mobile", () => {
    expect(isAppOrigin("https://localhost")).toBe(true);
    expect(isAppOrigin("https://localhost.evil.com")).toBe(false);
    expect(isAppOrigin("https://pirate.example")).toBe(false);
    expect(isAppOrigin(null)).toBe(false);
  });

  it("accepte le site lui-même et l'application, refuse les autres sites", () => {
    const ok = (secFetchSite: string | null, origin: string | null) =>
      allowServerFnRequest({ secFetchSite, origin, requestOrigin: site });
    expect(ok("same-origin", site)).toBe(true);
    expect(ok("cross-site", "https://localhost")).toBe(true);
    expect(ok("cross-site", "https://pirate.example")).toBe(false);
    expect(ok("same-site", "https://autre.vercel.app")).toBe(false);
    expect(ok(null, site)).toBe(true);
    expect(ok(null, "https://localhost")).toBe(true);
    expect(ok(null, "https://pirate.example")).toBe(false);
    expect(ok(null, null)).toBe(false);
  });

  it("donne les en-têtes CORS pour l'origine de l'application", () => {
    expect(corsHeaders("https://localhost")["Access-Control-Allow-Origin"]).toBe(
      "https://localhost",
    );
    expect(corsHeaders("https://localhost")["Access-Control-Allow-Headers"]).toContain(
      "authorization",
    );
  });

  it("envoie les appels serveur vers le site en ligne, seulement dans l'application", () => {
    expect(toApiUrl("/_serverFn/abc", site + "/")).toBe(`${site}/_serverFn/abc`);
    expect(toApiUrl("/_serverFn/abc", undefined)).toBe("/_serverFn/abc");
    expect(toApiUrl("https://x.supabase.co/rest/v1/a", site)).toBe(
      "https://x.supabase.co/rest/v1/a",
    );
  });
});
