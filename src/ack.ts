// The entry, bundled to dist/ack.js: `ack <command> [args]`. The commands move here one by
// one from the bash scripts in bin/ (and share/claude-with), which are thin shims onto it.
//
//   ack proxy | claude-with | wrappers   the ports of ack-proxy, claude-with, ack-wrappers
//   ack machine      ack-machine (src/cmd/machine.ts)
//   ack lib-check    load every shipped provider definition through the library and
//                    checksum share/; prints name<TAB>status<TAB>detail, exit 0 or 1
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runTeam } from "./cmd/team.ts";
import { libCheck } from "./lib-check.ts";
import { runDoctor } from "./cmd/doctor.ts";
import { runFeedback } from "./cmd/feedback.ts";
import { runMachine } from "./cmd/machine.ts";
import { runSurvey } from "./cmd/survey.ts";
import { repoMain } from "./cmd/repo.ts";
import { runClaudeWith } from "./cmd/claude-with.ts";
import { consoleIo, shareOf, type Ctx } from "./cmd/console-io.ts";
import { runProxy } from "./cmd/proxy.ts";
import { runWrappers } from "./cmd/wrappers.ts";

const root = dirname(import.meta.dir);

async function main(argv: string[]): Promise<number> {
  const [command] = argv;
  if (command === "doctor") return runDoctor(root, argv.slice(1));
  if (command === "survey") return runSurvey(argv.slice(1), root);
  if (command === "feedback") return runFeedback(argv.slice(1), root);
  const ctx: Ctx = { env: process.env, io: consoleIo, root, share: shareOf(root) };
  if (command === "lib-check") {
    // an empty folder of our own, so ACK_CONFIG_DIR points at a path that surely does not exist
    const tmp = mkdtempSync(join(tmpdir(), "ack-lib-check-"));
    try {
      const lines = libCheck(join(root, "share"), { ...process.env, ACK_CONFIG_DIR: join(tmp, "none") });
      for (const l of lines) console.log(`${l.name}\t${l.status}\t${l.detail}`);
      return lines.some((l) => l.status !== "ok") ? 1 : 0;
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  if (command === "repo") return repoMain(argv.slice(1));
  if (command === "team") return runTeam(argv.slice(1), process.env, undefined, join(root, "share"));
  if (command === "proxy") return runProxy(argv.slice(1), ctx);
  if (command === "claude-with") return runClaudeWith(argv.slice(1), ctx);
  if (command === "wrappers") return runWrappers(argv.slice(1), ctx);
  if (command === "machine") return runMachine(argv.slice(1), ctx);
  console.error(`ack: unknown command '${command ?? ""}'.`);
  console.error("ack: run one of: claude-with, doctor, feedback, lib-check, machine, proxy, repo, survey, team, wrappers");
  return 2;
}

process.exit(await main(process.argv.slice(2)));
