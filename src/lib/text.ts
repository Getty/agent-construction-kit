// Small pure text helpers of share/lib.sh: ack_trim, ack_is_word, ack_valid_port,
// ack_strip_url, ack_kebab.

const SPACE = " \t\n\v\f\r";

/** ack_trim: no carriage return anywhere, no [[:space:]] at either end. */
export function trim(s: string): string {
  s = s.replaceAll("\r", "");
  let a = 0;
  let b = s.length;
  while (a < b && SPACE.includes(s[a]!)) a++;
  while (b > a && SPACE.includes(s[b - 1]!)) b--;
  return s.slice(a, b);
}

/** The text before a comment: from the first blank followed by "#" on, everything goes. */
export function stripComment(s: string): string {
  const m = /[ \t\n\v\f\r]#/.exec(s);
  return m ? s.slice(0, m.index) : s;
}

/**
 * ack_is_word: one short word of small letters, like "local" or "proxy" (an AUTH_TOKEN that
 * is no secret); anything else may be a key and is never shown. No capitals, digits or
 * dashes: a short key such as sk-ABC-DEF must not pass.
 */
export function isWord(s: string): boolean {
  return /^[a-z]+$/.test(s) && s.length <= 16;
}

/** ack_valid_port: a TCP port, 1 to 65535, digits only, no leading zero. */
export function validPort(s: string): boolean {
  if (!/^[1-9][0-9]*$/.test(s)) return false;
  return s.length <= 5 && Number(s) <= 65535;
}

/**
 * ack_strip_url: no credentials, no ?query, no #fragment. Everything between :// and the
 * LAST @ goes (a path with an @ is rarer than a secret, so over-stripping is the safe
 * side). scp-style git@host:path stays as it is.
 */
export function stripUrl(u: string): string {
  const cut = (s: string) => s.replace(/[?#][\s\S]*$/, "");
  const i = u.indexOf("://");
  if (i < 0) return cut(u);
  const scheme = u.slice(0, i);
  let rest = u.slice(i + 3);
  rest = rest.slice(rest.lastIndexOf("@") + 1);
  return `${scheme}://${cut(rest)}`;
}

/** ack_kebab: small letters and digits, dashes between, no p5-/node-/py- prefix. */
export function kebab(name: string): string {
  let n = name.replace(/[A-Z]/g, (c) => c.toLowerCase()).replace(/[^a-z0-9\n]/g, "-").replace(/-+/g, "-");
  n = n.replace(/\n+$/, ""); // what $(...) does to the output
  if (n.startsWith("-")) n = n.slice(1);
  if (n.endsWith("-")) n = n.slice(0, -1);
  for (const p of ["p5-", "node-", "py-"]) {
    if (n.startsWith(p) && n.length > p.length) {
      n = n.slice(p.length);
      break;
    }
  }
  return n;
}
