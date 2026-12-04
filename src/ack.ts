// The entry, bundled to dist/ack.js: `ack <command> [args]`. The commands move here one by
// one from the bash scripts in bin/; until then it carries `lib-check` only.
//
//   ack lib-check    load every shipped provider definition through the library and
//                    checksum share/; prints name<TAB>status<TAB>detail, exit 0 or 1
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runTeam } from "./cmd/team.ts";
import { libCheck } from "./lib-check.ts";
import { runDoctor } from "./cmd/doctor.ts";
import { runSurvey } from "./cmd/survey.ts";
import { repoMain } from "./cmd/repo.ts";

const root = dirname(import.meta.dir);

async function main(argv: string[]): Promise<number> {
  const [command] = argv;
  if (command === "doctor") return runDoctor(root);
  if (command === "survey") return runSurvey(argv.slice(1), root);
  if (command === "lib-check") {
    const none = join(mkdtempSync(join(tmpdir(), "ack-lib-check-")), "none");
    const lines = libCheck(join(root, "share"), { ...process.env, ACK_CONFIG_DIR: none });
    for (const l of lines) console.log(`${l.name}\t${l.status}\t${l.detail}`);
    return lines.some((l) => l.status !== "ok") ? 1 : 0;
  }
  if (command === "repo") return repoMain(argv.slice(1));
  if (command === "team") return runTeam(argv.slice(1));
  console.error(`ack: unknown command '${command ?? ""}'.`);
  console.error("ack: run one of: doctor, lib-check, repo, survey, team");
  return 2;
}

process.exit(await main(process.argv.slice(2)));
