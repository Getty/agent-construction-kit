// The library behind the commands: the TypeScript port of share/lib.sh.
export { AckError } from "./errors.ts";
export { ackPaths, gitEnv, homeOf, type AckPaths, type Env } from "./env.ts";
export { isWord, kebab, stripComment, stripUrl, trim, validPort } from "./text.ts";
export { cksum } from "./cksum.ts";
export { ACK_CLEAR_VARS, ACK_KNOWN_KEYS, clearEnv, exportName, loadProvider, Provider, providerNames, readDef } from "./provider.ts";
export { keyRead } from "./keys.ts";
export { findClaude, findProxy, isExecutable, onPath, proxyName, type FoundProxy } from "./find.ts";
export { absDir, driveForm, gitRefused, kitSum, physDir, sameDir, shareSum, shown, type GitRefused } from "./dirs.ts";
export { runBounded, type Bounded } from "./bounded.ts";
export { ACK_PROXY_UNIT, hasUserService, proxyEnsure, proxyReachable, proxyUnitFile, type EnsureIo, type Reachable } from "./proxy.ts";
