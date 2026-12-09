import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_CUSTOMERS } from "./demo-customers";

const seedCustomers = JSON.parse(
  readFileSync(new URL("../../../database/seed-data/customers.json", import.meta.url), "utf8"),
) as { name: string; email: string }[];

describe("demo customers", () => {
  it("lists every seed customer with the seed name and email", () => {
    expect(DEMO_CUSTOMERS.map(({ name, email }) => ({ name, email }))).toEqual(
      seedCustomers.map(({ name, email }) => ({ name, email })),
    );
  });
});
