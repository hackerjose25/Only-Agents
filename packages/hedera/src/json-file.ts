import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";

/**
 * A keyed JSON file for a single process. Each write replaces the file atomically
 * (write to a temporary file, then rename), so a crash leaves either the old or
 * the new contents, never a partial file. A corrupt file is an error, not empty.
 */
export class JsonRecordFile<T> {
  private readonly fileSchema: z.ZodType<Record<string, T>>;

  constructor(
    private readonly path: string,
    private readonly recordSchema: z.ZodType<T>,
    private readonly label: string,
  ) {
    this.fileSchema = z.record(z.string(), recordSchema);
  }

  private readAll(): Record<string, T> {
    if (!existsSync(this.path)) return {};
    const parsed = this.fileSchema.safeParse(JSON.parse(readFileSync(this.path, "utf8")));
    if (!parsed.success) throw new Error(`${this.label} ${this.path} is invalid`);
    return parsed.data;
  }

  get(key: string): T | undefined {
    return this.readAll()[key];
  }

  put(key: string, record: T): void {
    const all = this.readAll();
    all[key] = this.recordSchema.parse(record);
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(all, null, 2)}\n`, "utf8");
    renameSync(tmp, this.path);
  }
}
