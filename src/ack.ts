// The entry, bundled to dist/ack.js: `ack <command> [args]`. The commands move here one by
// one from the bash scripts in bin/ (and share/claude-with), which are thin shims onto it.
//
//   ack proxy | claude-with | wrappers   the ports of ack-proxy, claude-with, ack-wrappers
//   ack lib-check    load every shipped provider definition through the library and
//                    checksum share/; prints name<TAB>status<TAB>detail, exit 0 or 1
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { libCheck } from "./lib-check.ts";
import { runClaudeWith } from "./cmd/claude-with.ts";
import { consoleIo, shareOf, type Ctx } from "./cmd/console-io.ts";
import { runProxy } from "./cmd/proxy.ts";
import { runWrappers } from "./cmd/wrappers.ts";

const root = dirname(import.meta.dir);

async function main(argv: string[]): Promise<number> {
  const [command] = argv;
  const ctx: Ctx = { env: process.env, io: consoleIo, root, share: shareOf(root) };
  if (command === "lib-check") {
    const none = join(mkdtempSync(join(tmpdir(), "ack-lib-check-")), "none");
    const lines = libCheck(join(root, "share"), { ...process.env, ACK_CONFIG_DIR: none });
    for (const l of lines) console.log(`${l.name}\t${l.status}\t${l.detail}`);
    return lines.some((l) => l.status !== "ok") ? 1 : 0;
  }
  if (command === "proxy") return runProxy(argv.slice(1), ctx);
  if (command === "claude-with") return runClaudeWith(argv.slice(1), ctx);
  if (command === "wrappers") return runWrappers(argv.slice(1), ctx);
  console.error(`ack: unknown command '${command ?? ""}'.`);
  console.error("ack: run one of: lib-check, proxy, claude-with, wrappers");
  return 2;
}

process.exit(await main(process.argv.slice(2)));
