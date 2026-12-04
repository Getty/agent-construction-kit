// `bun run build`: bundle src/ack.ts into the committed dist/ack.js
// (`bun scripts/build.ts <file>` writes another file instead).
import { resolve } from "node:path";
import { build, distPath } from "./bundle.ts";

const outfile = process.argv[2] ? resolve(process.argv[2]) : distPath;
await build(outfile);
console.log(`built ${outfile}`);
