const out: Record<string, unknown> = {};
for (const f of process.argv.slice(2)) out[f] = Bun.YAML.parse(await Bun.file(f).text());
console.log(JSON.stringify(out));
