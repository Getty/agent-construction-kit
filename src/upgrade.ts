// The entry the daily schedule runs, bundled to dist/upgrade.js: `ack-machine upgrade [ARGS]`
// in a bundle of its own. The schedule cannot hand a subcommand to dist/ack.js (the core's
// scheduledCommand runs `<starter> run <entry>` with nothing but --no-plugins after it), so this
// file is that entry. --schedule copies it, with the getty-bun starters, to the stable folder
// <GETTY_HOME>/ack-upgrade/, and every run from there refreshes that copy from the installed
// plugin (src/cmd/upgrade.ts).
import { basename, dirname } from "node:path";
import { consoleIo, guarded, shareOf, type Ctx } from "./cmd/console-io.ts";
import { runUpgradeCommand } from "./cmd/upgrade.ts";

const root = dirname(import.meta.dir);
// The schedule carries no GETTY_HOME: run from the stable copy <X>/ack-upgrade, <X> is it, so the
// log and the refreshed copy land where --schedule put the copy and --status reads.
const env = basename(root) === "ack-upgrade" ? { ...process.env, GETTY_HOME: dirname(root) } : process.env;
const ctx: Ctx = { env, io: consoleIo, root, share: shareOf(root) };
process.exit(await guarded(ctx.io, () => runUpgradeCommand(process.argv.slice(2), ctx)));
