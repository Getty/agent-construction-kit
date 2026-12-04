#!/usr/bin/env bash
# Writes expected.tsv: what share/lib.sh (the bash original) answers for the inputs below.
# The TypeScript port (src/lib/*) is tested against it: bun test src/lib/lib.test.ts
#
#   bash tests/fixtures/lib/gen.sh > tests/fixtures/lib/expected.tsv
#
# One record per line: kind TAB case TAB result. Newline, CR, TAB and backslash in the
# last two fields are written \n \r \t \\ . Fixture folders show up as @ in results.
HERE="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT="$(CDPATH= cd -- "$HERE/../../.." && pwd)"
export FIX="$HERE"
export HOME=/home/ack-user

esc() {
  local s="$1"
  s="${s//\\/\\\\}"; s="${s//$'\n'/\\n}"; s="${s//$'\r'/\\r}"; s="${s//$'\t'/\\t}"
  printf '%s' "$s"
}
rec() { printf '%s\t%s\t%s\n' "$1" "$(esc "$2")" "$(esc "$3")"; }

# shellcheck disable=SC1091
. "$ROOT/share/lib.sh"

for s in '' 'abc' '  abc  ' $'\tx y\t' $'a\r' $'\r\n a b \r\n' 'a  b' $'a\rb' $'  \n  ' ' x'; do
  rec trim "$s" "$(ack_trim "$s"; printf '|')"
done
for s in local proxy a abcdefghijklmnop abcdefghijklmnopq sk-ABC-DEF Local x1 '' 'a b' $'a\n'; do
  if ack_is_word "$s"; then r=yes; else r=no; fi
  rec is_word "$s" "$r"
done
for s in 1 80 8080 65535 65536 99999 100000 0 01 '' 12a ' 1' -1 '1 ' 00080 18765; do
  if ack_valid_port "$s"; then r=yes; else r=no; fi
  rec valid_port "$s" "$r"
done
for s in 'https://user:pw@host/path?x=1#f' 'https://host/a@b/c' 'http://h:80/p' 'git@github.com:Getty/x.git' 'ssh://git@host/x?y' 'https://a@b@host/p' '/plain/path?q' 'host#frag' 'https://host?a=b@c' 'file:///x/y' '' 'https://'; do
  ack_strip_url "$s"; rec strip_url "$s" "$REPLY"
done
for s in 'Hello World' 'p5-Foo-Bar' 'node-foo' 'py-x' 'p5-' 'node-' '--a--b--' 'My_Repo.name' 'ABC' 'a/b\c' '' '!!!' 'x y' $'a\nb' $'tail\n' 'P5-Upper' 'p5-node-x' 'Ünï' 'a1-2B'; do
  ack_kebab "$s"; rec kebab "$s" "$REPLY"
done
ack_share_sum "$HERE/tree"; rec share_sum tree "$REPLY"
ack_share_sum "$HERE/nonexistent"; rec share_sum nonexistent "rc=$? [$REPLY]"
ack_share_sum "$ROOT/share/providers"; rec share_sum shipped-providers "$REPLY"

for f in basic bom last; do
  for v in A B C D E AB A2 NOPE ''; do
    if out="$(ack_key_read "$HERE/keys/$f.env" "$v")"; then rec key_read "$f $v" "[$out]"; else rec key_read "$f $v" "none"; fi
  done
done
if ack_key_read "$HERE/keys/missing.env" A >/dev/null; then r=found; else r=none; fi
rec key_read "missing A" "$r"

# provider cases: NAME | ENV=VALUE ... (the sandbox sets HOME and ACK_CONFIG_DIR)
provider_case() {
  local name="$1" base="$2" user="$3"; shift 3
  local desc="$name|$base|$user" kv out rc
  for kv in "$@"; do desc="$desc|$kv"; done
  out="$(
    export ACK_CONFIG_DIR="$FIX/$user"
    for kv in "$@"; do export "$kv"; done
    ack_provider_load "$name" "$FIX/$base" 2>&1
    rc=$?
    if [ "$rc" != 0 ]; then printf 'rc=%s\n' "$rc"; exit 0; fi
    printf 'rc=0\nkeys=%s\n' "$ACK_KEYS"
    for k in $ACK_KEYS; do printf '%s=%s\n' "$k" "$(ack_conf "$k")"; done
    printf 'exports:\n'; ack_exports
    ack_mcp_path 2>&1; printf 'mcp rc=%s path=%s\n' "$?" "$REPLY"
    printf 'mcpdir=%s\n' "$ACK_MCP_DIR"
  )"
  rec provider "$desc" "${out//$FIX/@}"
}
D=defs; U=user
provider_case plain $D nouser
provider_case plain $D nouser PLAIN_MODEL=env-model PLAIN_BASE_URL= PLAIN_EFFORT_LEVEL=high
provider_case plain $D nouser PLAIN_KEY_FILE=/abs/key.env PLAIN_MCP_CONFIG=other.json
provider_case crlf $D nouser
provider_case loop $D nouser
provider_case self $D nouser
provider_case unterm $D nouser
provider_case badref $D nouser
provider_case unkref $D nouser
provider_case nokv $D nouser
provider_case badkey $D nouser
provider_case noprefix $D nouser
provider_case lowprefix $D nouser
provider_case pathmcp $D nouser
provider_case missmcp $D nouser
provider_case ovl $D $U
provider_case ovl $D $U OVL_MODEL=env-wins
provider_case onlyuser $D $U
provider_case nothere $D $U
provider_case 'Bad Name' $D $U
provider_case -x $D $U
provider_case '' $D $U
for f in "$ROOT"/share/providers/*.conf; do
  n="${f##*/}"; n="${n%.conf}"
  provider_case "$n" ../../../share nouser
done

# names
rec provider_names "$D+$U" "$(ACK_CONFIG_DIR="$FIX/$U" ack_provider_names "$FIX/$D" | tr '\n' ' ')"

# env names and clearing
for k in $ACK_KNOWN_KEYS PREFIX NOPE; do
  if ack_export_name "$k" >/dev/null; then rec export_name "$k" "$(ack_export_name "$k")"; else rec export_name "$k" none; fi
done
rec clear_vars "" "$ACK_CLEAR_VARS"
rec known_keys "" "$ACK_KNOWN_KEYS"
