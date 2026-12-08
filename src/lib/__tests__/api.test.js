import { describe, it, expect } from "vitest";
import { request, ApiError } from "../api/httpClient";

// The HTTP client is inert in DEMO_MODE: every call rejects with an ApiError
// before touching the network, so the UI can never silently treat demo data
// as a real server response. These tests pin that contract.

describe("httpClient (demo mode)", () => {
  it("rejects every request while in demo mode", async () => {
    await expect(request("/products/")).rejects.toThrow();
  });

  it("rejects with an ApiError carrying status 0", async () => {
    try {
      await request("/products/");
      throw new Error("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect(e.status).toBe(0);
    }
  });

  it("does not attempt a network call in demo mode", async () => {
    // No fetch mock is installed: if the client tried to fetch, this test
    // environment has no network and would throw a different error shape.
    // Reaching the ApiError means it short-circuited on demoMode instead.
    const err = await request("/orders/").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toContain("DEMO_MODE");
  });
});