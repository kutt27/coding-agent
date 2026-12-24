import { describe, expect, it } from "vitest";
import { healthRoutes } from "../../src/routes/health.js";

describe("health route", () => {
  it("returns ok", async () => {
    const res = await healthRoutes.request("/");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});
