import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { Prisma } from "@fena/database";
import { errorHandler } from "../src/middleware/error-handler";

function appThrowing(error: unknown) {
  const app = express();
  app.get("/boom", () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError("Transaction API error", { code, clientVersion: "test" });
}

describe("errorHandler", () => {
  it.each(["P2028", "P2034"])("turns a busy-database error (%s) into 503 TRY_AGAIN", async (code) => {
    const res = await request(appThrowing(prismaError(code))).get("/boom");

    expect(res.status).toBe(503);
    expect(res.headers["retry-after"]).toBe("1");
    expect(res.body.error.code).toBe("TRY_AGAIN");
  });

  it("keeps other database errors as 500", async () => {
    const res = await request(appThrowing(prismaError("P2002"))).get("/boom");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});
