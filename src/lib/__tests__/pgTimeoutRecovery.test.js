import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPgErrorCode,
  isStatementTimeoutError,
  isTransientDbError,
  withDbRetry,
} from "@/lib/db/index.ts";
import {
  executeReadWithTimeoutRecovery,
  pgListPromotions,
  resetPostgresSchemaCacheForTests,
} from "@/lib/server/pgStore.server.ts";
import {
  listActiveProducts,
  resetStorefrontCacheForTests,
} from "@/lib/storeRepo.js";

afterEach(() => {
  vi.restoreAllMocks();
  resetStorefrontCacheForTests();
  resetPostgresSchemaCacheForTests();
});

describe("PostgreSQL 57014 statement_timeout detection & storefront recovery", () => {
  it("recognizes Drizzle-wrapped 57014 and pool/query timeout errors as recoverable transient errors", () => {
    const directTimeoutErr = Object.assign(
      new Error("canceling statement due to statement timeout"),
      { code: "57014" },
    );
    expect(getPgErrorCode(directTimeoutErr)).toBe("57014");
    expect(isStatementTimeoutError(directTimeoutErr)).toBe(true);
    expect(isTransientDbError(directTimeoutErr)).toBe(true);

    const drizzleWrappedTimeoutErr = Object.assign(
      new Error('Failed query: select "products"."id" from "products"'),
      {
        cause: Object.assign(new Error("canceling statement due to statement timeout"), {
          code: "57014",
        }),
      },
    );
    expect(getPgErrorCode(drizzleWrappedTimeoutErr)).toBe("57014");
    expect(isStatementTimeoutError(drizzleWrappedTimeoutErr)).toBe(true);
    expect(isTransientDbError(drizzleWrappedTimeoutErr)).toBe(true);

    const queryTimeoutErr = Object.assign(new Error("Query timeout"), { code: "QUERY_TIMEOUT" });
    const queueTimeoutErr = Object.assign(new Error("Queue timeout"), { code: "QUEUE_TIMEOUT" });
    expect(isTransientDbError(queryTimeoutErr)).toBe(true);
    expect(isTransientDbError(queueTimeoutErr)).toBe(true);

    const syntaxErr = Object.assign(new Error("syntax error at or near SELECT"), { code: "42601" });
    expect(isStatementTimeoutError(syntaxErr)).toBe(false);
    expect(isTransientDbError(syntaxErr)).toBe(false);
  });

  it("retries 57014 timeouts inside a transaction with SET LOCAL statement_timeout via executeReadWithTimeoutRecovery", async () => {
    const txExecutedSql = [];
    const mockTx = {
      execute: vi.fn(async (queryObj) => {
        txExecutedSql.push(queryObj);
        return [];
      }),
    };
    const mockDb = {
      transaction: vi.fn(async (fn) => fn(mockTx)),
    };

    const runQuery = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("Failed query"), {
          cause: Object.assign(new Error("canceling statement due to statement timeout"), {
            code: "57014",
          }),
        }),
      )
      .mockResolvedValueOnce([{ id: "prod-1", name: "تمر خلاص" }]);

    const result = await executeReadWithTimeoutRecovery(mockDb, runQuery, 15_000);

    expect(result).toEqual([{ id: "prod-1", name: "تمر خلاص" }]);
    expect(runQuery).toHaveBeenCalledTimes(2);
    expect(runQuery).toHaveBeenNthCalledWith(1, mockDb);
    expect(runQuery).toHaveBeenNthCalledWith(2, mockTx);
    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
    expect(mockTx.execute).toHaveBeenCalledTimes(1);
    const renderedSql = JSON.stringify(txExecutedSql[0]);
    expect(renderedSql).toContain("SET LOCAL statement_timeout");
    expect(renderedSql).toContain("15000");
  });

  it("aborts retry immediately on QUERY_TIMEOUT/QUEUE_TIMEOUT/ETIMEDOUT without stalling past the request budget", async () => {
    const mockDb = {
      transaction: vi.fn(),
    };

    const runQuery = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("Query timeout"), { code: "QUERY_TIMEOUT" }));

    await expect(executeReadWithTimeoutRecovery(mockDb, runQuery)).rejects.toMatchObject({
      code: "QUERY_TIMEOUT",
    });
    expect(runQuery).toHaveBeenCalledTimes(1);
    expect(mockDb.transaction).not.toHaveBeenCalled();
  });

  it("retries non-timeout transient errors before succeeding cleanly", async () => {
    const mockDb = {
      transaction: vi.fn(),
    };

    const runQuery = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("socket reset"), { code: "ECONNRESET" }))
      .mockResolvedValueOnce([{ id: "ok" }]);

    const result = await executeReadWithTimeoutRecovery(mockDb, runQuery);
    expect(result).toEqual([{ id: "ok" }]);
    expect(runQuery).toHaveBeenCalledTimes(2);
    expect(mockDb.transaction).not.toHaveBeenCalled();

    const retryOp = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" }))
      .mockResolvedValueOnce([{ ok: true }]);
    await expect(withDbRetry(retryOp, { baseDelayMs: 1 })).resolves.toEqual([{ ok: true }]);
    expect(retryOp).toHaveBeenCalledTimes(2);
  });

  it("skips scanning products table in pgListPromotions when no active promotions exist", async () => {
    const chain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
    };
    const mockDb = {
      select: vi.fn(() => chain),
      transaction: vi.fn(),
    };

    const promos = await pgListPromotions(true, mockDb);
    expect(promos).toEqual([]);
    expect(mockDb.select).toHaveBeenCalledTimes(1);
  });

  it("uses Stale-While-Revalidate + 30s failure backoff in storeRepo so expired cache never blocks SSR or emits timeout warnings", async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgresql://postgres:pass@127.0.0.1:5432/fresh_test";

    const pgStore = await import("@/lib/server/pgStore.server.ts");
    vi.spyOn(pgStore, "getPostgresSchemaReadiness").mockResolvedValue({
      coreReady: true,
      promotionsReady: true,
      unreachable: false,
    });

    const realProduct = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "منتج حقيقي من قاعدة البيانات",
      categoryId: "fruits",
      priceHalalas: 1900,
      stock: 12,
      active: true,
    };

    const pgListSpy = vi
      .spyOn(pgStore, "pgListProducts")
      .mockResolvedValueOnce([realProduct])
      .mockRejectedValueOnce(
        Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" }),
      );

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(1_000_000);

    try {
      const first = await listActiveProducts();
      expect(first).toEqual([realProduct]);
      expect(pgListSpy).toHaveBeenCalledTimes(1);

      // Advance past the 60s cache TTL so SWR returns cached data immediately and triggers background refresh
      nowSpy.mockReturnValue(1_065_000);
      const second = await listActiveProducts();
      expect(second).toEqual([realProduct]);

      // Let the background SWR refresh settle
      await vi.waitFor(() => {
        expect(pgListSpy).toHaveBeenCalledTimes(2);
      });

      // Within the 30s failure backoff window, subsequent reads serve cache without hitting PostgreSQL again
      nowSpy.mockReturnValue(1_080_000);
      const third = await listActiveProducts();
      expect(third).toEqual([realProduct]);
      expect(pgListSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDbUrl;
    }
  });
});
