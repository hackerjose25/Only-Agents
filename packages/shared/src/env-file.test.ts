import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { saveToEnvFile } from "./env-file.js";

describe("saveToEnvFile", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  const file = (text: string) => {
    dir = mkdtempSync(join(tmpdir(), "onlyagents-env-test-"));
    const path = join(dir, ".env");
    writeFileSync(path, text);
    return path;
  };

  it("fills an empty key and appends a missing one", () => {
    const path = file("A=\nB=keep\n");
    saveToEnvFile(path, { A: "1", C: "$2" });
    expect(readFileSync(path, "utf8")).toBe("A=1\nB=keep\nC=$2\n");
  });
  it("refuses to overwrite an existing value", () => {
    const path = file("B=keep\n");
    expect(() => {
      saveToEnvFile(path, { B: "new" });
    }).toThrow(/refusing to overwrite/);
    expect(readFileSync(path, "utf8")).toBe("B=keep\n");
  });
});
