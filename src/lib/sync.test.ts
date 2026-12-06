import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "./testlib.ts";
import { syncRoots, syncService, type SyncProbe } from "./sync.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());

const dir = (rel: string): string => {
  const p = join(sb.home, rel);
  mkdirSync(p, { recursive: true });
  return p;
};
const probe = (platform: NodeJS.Platform, extra: Partial<SyncProbe> = {}): SyncProbe => ({ env: sb.env(), platform, home: sb.home, ...extra });

describe("syncService: a folder in a sync folder", () => {
  test("OneDrive by its variables, the folder itself and below it; not a neighbour with the same prefix", () => {
    const od = dir("OneDrive - Firma");
    const sub = dir("OneDrive - Firma/Steuer 2026");
    const twin = dir("OneDrive - Firma2/x");
    const p = probe("linux", { env: sb.env({ OneDriveCommercial: od }) });
    expect(syncService(od, p)).toBe("onedrive");
    expect(syncService(sub, p)).toBe("onedrive");
    expect(syncService(twin, p)).toBeNull();
    expect(syncService(dir("elsewhere"), probe("linux", { env: sb.env({ OneDrive: "" }) }))).toBeNull();
  });

  test("Windows: the accounts' UserFolder from the registry, any case, backslashes, CRLF", () => {
    const reg = [
      "",
      "HKEY_CURRENT_USER\\Software\\Microsoft\\OneDrive\\Accounts\\Business1",
      "    UserFolder    REG_SZ    C:\\Users\\Ann Lee\\OneDrive - Contoso",
      "",
      "End of search: 1 match(es) found.",
      "",
    ].join("\r\n");
    const p = probe("win32", { reg: () => reg });
    expect(syncRoots(p)).toContainEqual({ service: "onedrive", path: "C:\\Users\\Ann Lee\\OneDrive - Contoso" });
    expect(syncService("c:/users/ann lee/onedrive - contoso/Documents/Kanzlei", p)).toBe("onedrive");
    expect(syncService("C:/Users/Ann Lee/Documents", p)).toBeNull();
    // the registry is read on Windows only
    expect(syncRoots(probe("linux", { reg: () => reg }))).toEqual([]);
  });

  test("Dropbox by the paths in ~/.dropbox/info.json (personal and business), a broken file is no folder", () => {
    const personal = dir("Dropbox (Personal)");
    const business = dir("Dropbox (Firma)");
    sb.write("home dir/.dropbox/info.json", JSON.stringify({ personal: { path: personal, host: 1 }, business: { path: business, host: 2 } }));
    expect(syncService(join(personal, "Fotos"), probe("linux"))).toBe("dropbox");
    expect(syncService(business, probe("linux"))).toBe("dropbox");
    sb.write("home dir/.dropbox/info.json", "{ not json");
    expect(syncService(personal, probe("linux"))).toBeNull();
  });

  test("Windows: Dropbox's info.json in APPDATA or LOCALAPPDATA", () => {
    const box = dir("Dropbox");
    const local = join(sb.root, "Local");
    sb.write("Local/Dropbox/info.json", `\uFEFF${JSON.stringify({ personal: { path: box } })}`);
    expect(syncService(box, probe("win32", { env: sb.env({ LOCALAPPDATA: local }) }))).toBe("dropbox");
    expect(syncService(box, probe("win32", { env: sb.env({ APPDATA: local }) }))).toBe("dropbox");
  });

  test("macOS: iCloud Drive, CloudStorage for OneDrive and Dropbox; only on macOS", () => {
    const icloud = dir("Library/Mobile Documents/com~apple~CloudDocs/Haushalt");
    const odm = dir("Library/CloudStorage/OneDrive-Personal/Belege");
    const dbm = dir("Library/CloudStorage/Dropbox/Fotos");
    expect(syncService(icloud, probe("darwin"))).toBe("icloud");
    expect(syncService(odm, probe("darwin"))).toBe("onedrive");
    expect(syncService(dbm, probe("darwin"))).toBe("dropbox");
    expect(syncService(icloud, probe("linux"))).toBeNull();
  });

  test.skipIf(!posix)("macOS: Desktop & Documents count only with iCloud's relocation link; a link into CloudStorage counts", () => {
    const docs = dir("Documents/Steuer");
    expect(syncService(docs, probe("darwin"))).toBeNull();
    dir("Library/Mobile Documents/com~apple~CloudDocs");
    symlinkSync(join(sb.home, "Documents"), join(sb.home, "Library/Mobile Documents/com~apple~CloudDocs/Documents"));
    expect(syncService(docs, probe("darwin"))).toBe("icloud");
    expect(syncService(dir("Desktop"), probe("darwin"))).toBeNull();
    // ~/OneDrive as the link OneDrive leaves behind, into ~/Library/CloudStorage
    symlinkSync(join(sb.home, "Library/CloudStorage/OneDrive-Personal"), join(sb.home, "OneDrive"));
    expect(syncService(join(sb.home, "OneDrive/Belege"), probe("darwin"))).toBe("onedrive");
  });

  test("the root folder never counts as a sync folder", () => {
    expect(syncService(dir("x"), probe("linux", { env: sb.env({ OneDrive: "/" }) }))).toBeNull();
  });
});
