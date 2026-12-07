// The one build of the bundles in dist/, run with Bun (`bun build --target=bun`), used by
//   - scripts/build.ts        (writes them into dist/, or into the folder it is given)
//   - scripts/check-dist.ts   (rebuilds them into a temp folder, compares byte for byte)
//
// Each bundle is a single ESM file for the Bun runtime, nothing external, built on its own (no
// shared chunks). Bun names every bundled module in a comment by its path relative to the
// working directory, so the build runs from the checkout root: a bundle never carries the
// checkout's absolute path.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = fileURLToPath(new URL("..", import.meta.url));
export const distDir = fileURLToPath(new URL("../dist", import.meta.url));

/** Every bundle: its entry in the checkout, its file name in dist/. */
export const BUNDLES = [
  // the commands, run by the shims in bin/ and share/claude-with
  { entry: "src/ack.ts", name: "ack.js" },
  // the daily update's entry, the one the schedule runs from the stable copy
  { entry: "src/upgrade.ts", name: "upgrade.js" },
] as const;

/** Build the bundle of ENTRY and return its bytes. Changes the working directory to the checkout root. */
export async function bundle(entry: string): Promise<Uint8Array> {
  process.chdir(projectRoot);
  const result = await Bun.build({ entrypoints: [entry], target: "bun", format: "esm" });
  if (!result.success) throw new AggregateError(result.logs, `build: bun build of ${entry} failed`);
  return new Uint8Array(await result.outputs[0]!.arrayBuffer());
}

/** Write every bundle into OUTDIR; returns the files written. */
export async function build(outDir: string): Promise<string[]> {
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];
  for (const b of BUNDLES) {
    const file = join(outDir, b.name);
    writeFileSync(file, await bundle(b.entry));
    written.push(file);
  }
  return written;
}
