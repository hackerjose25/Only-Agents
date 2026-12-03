import { readFileSync, writeFileSync } from "node:fs";

/**
 * Set `KEY=value` lines in a local .env file, for setup scripts only.
 * Refuses to overwrite a key that already has a value, so a generated key can
 * never silently replace an existing one. Values are never logged.
 */
export function saveToEnvFile(path: string, values: Readonly<Record<string, string>>): void {
  let text = readFileSync(path, "utf8");
  for (const [key, value] of Object.entries(values)) {
    if (!/^[A-Z0-9_]+$/.test(key)) throw new Error(`Invalid env key ${key}`);
    if (/[\r\n]/.test(value)) throw new Error(`Value for ${key} contains a newline`);
    const line = new RegExp(`^${key}=(.*)$`, "m");
    const match = line.exec(text);
    if (match?.[1]?.trim()) {
      throw new Error(`${key} already has a value in .env; refusing to overwrite`);
    }
    text = match
      ? text.replace(line, () => `${key}=${value}`)
      : `${text.trimEnd()}\n${key}=${value}\n`;
  }
  writeFileSync(path, text, "utf8");
}
