import { cp } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const source = resolve(scriptDir, "../../web/dist");
const destination = resolve(scriptDir, "../dist/browser");
await cp(source, destination, { recursive: true });
