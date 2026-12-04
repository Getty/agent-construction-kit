// The error of the library: one or two lines for the user (what is missing, what to do)
// and the exit code the commands answer with. Mirrors the `echo "ack: ..." >&2; return N`
// pairs of share/lib.sh.

export class AckError extends Error {
  readonly lines: string[];
  readonly code: number;
  constructor(lines: string[], code = 2) {
    super(lines.join("\n"));
    this.name = "AckError";
    this.lines = lines;
    this.code = code;
  }
}
