// The one build of dist/ack.js, run with Bun (`bun build --target=bun`), used by
//   - scripts/build.ts        (writes dist/ack.js, or the file it is given)
//   - scripts/check-dist.ts   (rebuilds into a temp file, compares byte for byte)
//
// A single ESM file for the Bun runtime, nothing external. Bun names every bundled
// module in a comment by its path relative to the working directory, so the build runs
// from the checkout root: the bundle never carries the checkout's absolute path.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = fileURLToPath(new URL("..", import.meta.url));
export const distPath = fileURLToPath(new URL("../dist/ack.js", import.meta.url));

/** Build the bundle and return its bytes. Changes the working directory to the checkout root. */
export async function bundle(): Promise<Uint8Array> {
  process.chdir(projectRoot);
  const result = await Bun.build({ entrypoints: ["src/ack.ts"], target: "bun", format: "esm" });
  if (!result.success) throw new AggregateError(result.logs, "build: bun build failed");
  return new Uint8Array(await result.outputs[0]!.arrayBuffer());
}

/** Write the bundle to `outfile`. */
export async function build(outfile: string): Promise<void> {
  const bytes = await bundle();
  mkdirSync(dirname(outfile), { recursive: true });
  writeFileSync(outfile, bytes);
}
