// The sandbox of testlib.ts leaves no ack-test-* folder under the temp dir (c102).
import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test.skipIf(process.platform === "win32")("a test run that is interrupted leaves no sandbox", async () => {
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) {
    const tmp = mkdtempSync(join(tmpdir(), "ack-leak-"));
    try {
      const script = join(tmp, "slow.test.ts");
      await Bun.write(script, `import { test } from "bun:test";
import { Sandbox } from "${join(import.meta.dir, "testlib.ts")}";
new Sandbox();
test("slow", async () => {
  console.log("in");
  await new Promise((r) => setTimeout(r, 20000));
}, 30000);`);
      const p = Bun.spawn([process.execPath, "test", script], { env: { ...process.env, TMPDIR: tmp }, stdout: "pipe", stderr: "ignore" });
      let seen = "";
      for await (const chunk of p.stdout) {
        seen += new TextDecoder().decode(chunk);
        if (seen.includes("in\n")) break;
      }
      p.kill(signal);
      await p.exited;
      expect({ signal, left: readdirSync(tmp).filter((n) => n.startsWith("ack-test-")) }).toEqual({ signal, left: [] });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
});
