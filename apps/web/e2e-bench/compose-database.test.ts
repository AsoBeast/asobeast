import { describe, expect, it } from "vitest";
import { composeBenchDatabase } from "./compose-database.mts";

const REFUSAL = /must name a _bench database on it/;

describe("composeBenchDatabase", () => {
  it("answers the database a URL to the bench Compose postgres names", () => {
    expect(
      composeBenchDatabase(
        "postgresql://asobeast:asobeast@localhost:5434/asobeast_bench",
      ),
    ).toBe("asobeast_bench");
    expect(
      composeBenchDatabase(
        "postgresql://asobeast:asobeast@127.0.0.1:5434/custom_bench?schema=public",
      ),
    ).toBe("custom_bench");
  });

  it("decodes the name as the API's pg driver does", () => {
    expect(
      composeBenchDatabase(
        "postgresql://asobeast:asobeast@localhost:5434/asob%65ast_bench",
      ),
    ).toBe("asobeast_bench");
  });

  it.each([
    undefined,
    "postgresql://asobeast:asobeast@localhost:5434/asobeast",
    "postgresql://asobeast:asobeast@localhost:5434/asobeast/x_bench",
    "postgresql://asobeast:asobeast@db.example.com:5434/asobeast_bench",
    "postgresql://asobeast:asobeast@localhost:5433/asobeast_bench",
    "postgresql://asobeast:asobeast@localhost/asobeast_bench",
    "postgresql://asobeast:asobeast@localhost:5434/asobeast_%E0bench",
    "postgresql://asobeast:asobeast@localhost:5434/asobeast_bench?port=5435",
    "postgresql://asobeast:asobeast@localhost:5434/asobeast_bench?host=db.example.com",
  ])("refuses %s", (url) => {
    expect(() => composeBenchDatabase(url)).toThrow(REFUSAL);
  });
});
