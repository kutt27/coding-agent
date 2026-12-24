import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  listAgentInstructions,
  getAgentInstructions,
  createAgentInstructions,
  updateAgentInstructions,
  deleteAgentInstructions,
} = vi.hoisted(() => ({
  listAgentInstructions: vi.fn(),
  getAgentInstructions: vi.fn(),
  createAgentInstructions: vi.fn(),
  updateAgentInstructions: vi.fn(),
  deleteAgentInstructions: vi.fn(),
}));

vi.mock("../../src/config/env.js", () => ({
  env: { DASHBOARD_JWT_SECRET: "test-jwt-secret" },
}));
vi.mock("../../src/db/queries/instructions.js", () => ({
  listAgentInstructions,
  getAgentInstructions,
  createAgentInstructions,
  updateAgentInstructions,
  deleteAgentInstructions,
}));

import { agentInstructionRoutes } from "../../src/routes/dashboard/agent-instructions.js";
import { SESSION_COOKIE, signSession } from "../../src/services/session.js";

async function cookieFor(login: string) {
  const token = await signSession({ sub: login, email: null, avatar_url: null });
  return `${SESSION_COOKIE}=${token}`;
}

const sample = {
  fullName: "acme/widgets",
  instructions: "Always run the linter.",
  createdBy: "alice",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("agent instructions CRUD", () => {
  it("requires a session", async () => {
    const res = await agentInstructionRoutes.request("/agent-instructions");
    expect(res.status).toBe(401);
  });

  it("lists instructions", async () => {
    listAgentInstructions.mockResolvedValue([sample]);
    const res = await agentInstructionRoutes.request("/agent-instructions", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([sample]);
  });

  it("creates instructions with the session user as creator", async () => {
    createAgentInstructions.mockResolvedValue(sample);
    const res = await agentInstructionRoutes.request("/agent-instructions/acme/widgets", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ instructions: "Always run the linter." }),
    });
    expect(res.status).toBe(201);
    expect(createAgentInstructions).toHaveBeenCalledWith(
      "acme/widgets",
      "Always run the linter.",
      "alice",
    );
  });

  it("reports conflicts and invalid payloads", async () => {
    createAgentInstructions.mockResolvedValue(null);
    const conflict = await agentInstructionRoutes.request("/agent-instructions/acme/widgets", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ instructions: "x" }),
    });
    expect(conflict.status).toBe(409);

    const invalid = await agentInstructionRoutes.request("/agent-instructions/acme/widgets", {
      method: "POST",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ instructions: "" }),
    });
    expect(invalid.status).toBe(400);
  });

  it("gets instructions or 404", async () => {
    getAgentInstructions.mockResolvedValue(sample);
    const ok = await agentInstructionRoutes.request("/agent-instructions/acme/widgets", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(ok.status).toBe(200);
    expect(getAgentInstructions).toHaveBeenCalledWith("acme/widgets");

    getAgentInstructions.mockResolvedValue(null);
    const missing = await agentInstructionRoutes.request("/agent-instructions/acme/nope", {
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });

  it("updates instructions", async () => {
    updateAgentInstructions.mockResolvedValue({ ...sample, instructions: "New rules" });
    const res = await agentInstructionRoutes.request("/agent-instructions/acme/widgets", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ instructions: "New rules" }),
    });
    expect(res.status).toBe(200);
    expect(updateAgentInstructions).toHaveBeenCalledWith("acme/widgets", "New rules");

    updateAgentInstructions.mockResolvedValue(null);
    const missing = await agentInstructionRoutes.request("/agent-instructions/acme/nope", {
      method: "PUT",
      headers: { Cookie: await cookieFor("alice"), "Content-Type": "application/json" },
      body: JSON.stringify({ instructions: "New rules" }),
    });
    expect(missing.status).toBe(404);
  });

  it("deletes instructions", async () => {
    deleteAgentInstructions.mockResolvedValue(true);
    const res = await agentInstructionRoutes.request("/agent-instructions/acme/widgets", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    deleteAgentInstructions.mockResolvedValue(false);
    const missing = await agentInstructionRoutes.request("/agent-instructions/acme/nope", {
      method: "DELETE",
      headers: { Cookie: await cookieFor("alice") },
    });
    expect(missing.status).toBe(404);
  });
});
