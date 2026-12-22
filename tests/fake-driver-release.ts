import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import type { DriverPackage } from "../host/computer/driver-release.ts";

/** Serves an archive to download in the pinned driver's place, whose program is the fake driver; Playwright's Node runs it too. */
export async function serveFakeDriverRelease(folder: string) {
  const content = join(folder, "content");
  const archive = join(folder, "driver.tar.gz");
  mkdirSync(content, { recursive: true });
  const program = join(content, "cua-driver");
  writeFileSync(program, `#!/bin/sh\nexec bun '${join(import.meta.dirname, "fake-cua-driver.ts")}' "$@"\n`);
  chmodSync(program, 0o755);
  spawnSync("tar", ["-czf", archive, "-C", content, "cua-driver"]);
  const bytes = readFileSync(archive);
  const server = createServer((_request, response) => response.writeHead(200, { "Content-Length": bytes.length }).end(bytes)).listen(0, "127.0.0.1");
  await once(server, "listening");
  const release: DriverPackage = {
    version: "0.0.1",
    file: "driver.tar.gz",
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/driver.tar.gz`,
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    topFolders: 0,
    executable: "cua-driver",
  };
  const stop = () => {
    server.closeAllConnections();
    server.close();
  };
  return { release, stop };
}
