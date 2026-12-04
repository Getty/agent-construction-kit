// Synchronous writes to stdout and stderr: a line is out when the call returns, whether the
// process is then ended by process.exit or by a signal.
import { writeSync } from "node:fs";

function put(fd: number, text: string): void {
  let buf = Buffer.from(text);
  while (buf.length > 0) {
    try {
      buf = buf.subarray(writeSync(fd, buf));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EAGAIN") continue;
      if ((e as NodeJS.ErrnoException).code === "EPIPE") return;
      throw e;
    }
  }
}

export const stdio = {
  out: (text: string): void => put(1, text),
  err: (text: string): void => put(2, text),
};
