import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ThreadsPage } from "./ThreadsPage";

afterEach(() => {
  vi.unstubAllGlobals();
});

const thread = {
  id: "thread-1",
  title: "Fix login bug",
  repo: "widgets",
  repoFullName: "acme/widgets",
  branch: "fix/login",
  model: "claude-sonnet-4-5",
  effort: "medium",
  planMode: false,
  planStatus: null,
  source: "slack",
  status: "idle",
  viewed: false,
  resolved: false,
  createdAt: 1,
  updatedAt: 2,
  isOwner: true,
  traceUrl: null,
  sandboxId: null,
};

describe("ThreadsPage", () => {
  it("loads and renders threads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify([thread]), { status: 200 })),
    );

    render(<ThreadsPage />);
    expect(screen.getByText("Loading threads…")).toBeInTheDocument();

    expect(await screen.findByText("Fix login bug")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Fix login bug" });
    expect(link).toHaveAttribute("href", "/threads/thread-1");
    expect(screen.getByText(/acme\/widgets · idle · slack/)).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("[]", { status: 200 })));

    render(<ThreadsPage />);
    expect(await screen.findByText("No threads yet.")).toBeInTheDocument();
  });

  it("shows an error message when loading fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
      ),
    );

    render(<ThreadsPage />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Unauthorized"));
  });
});
