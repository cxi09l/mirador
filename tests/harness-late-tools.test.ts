import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HarnessProcess } from "../host/acp/harness.ts";
import type { HarnessId } from "../shared/model.ts";

const directory = mkdtempSync(join(tmpdir(), "mirador-harness-late-tools-"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const hello = [{ type: "text" as const, text: "hello" }];
const longWork = [{ type: "text" as const, text: "work until stopped" }];

/** Answers a prompt at once, or, for long work, once it is cancelled; a cancel with no prompt before it is lost, as in opencode. */
const agentOfVersion = (version: string) => `
let working;
const answer = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
process.stdin.on("data", (chunk) => {
  for (const line of chunk.toString().split("\\n").filter((line) => line.trim())) {
    const { id, method, params } = JSON.parse(line);
    if (method === "initialize") answer(id, { protocolVersion: 1, agentCapabilities: {}, authMethods: [], agentInfo: { name: "Agent", version: ${JSON.stringify(version)} } });
    else if (method === "session/cancel") working !== undefined && answer(working, { stopReason: "cancelled" });
    else if (method !== "session/prompt") answer(id, { sessionId: "session" });
    else if (params.prompt[0].text === "hello") answer(id, { stopReason: "end_turn" });
    else working = id;
  }
});
process.stdin.resume();
`;

async function openedOn(id: HarnessId, version: string, opening: "newSession" | "resumeSession" | "loadSession" = "newSession") {
  const script = join(directory, `${id}-${version}.js`);
  writeFileSync(script, agentOfVersion(version));
  const harness = new HarnessProcess(
    { id, label: "Test", logName: "test", command: [process.execPath, script], environment: {}, prelaunch: "", startsOneAtATime: false },
    { onSessionUpdate: () => {}, onPermissionRequest: async () => ({ outcome: { outcome: "cancelled" } }), onElicitationRequest: async () => ({ action: "cancel" }), onExit: () => {} },
    directory,
  );
  await harness.start();
  await harness[opening]({ sessionId: "session", cwd: directory, mcpServers: [] });
  return harness;
}

async function answeredAfter(harness: HarnessProcess) {
  const askedAt = performance.now();
  await harness.prompt("session", hello);
  return performance.now() - askedAt;
}

describe("the first prompt of a session waits until the agent offers the canvas tools", () => {
  for (const opening of ["newSession", "resumeSession", "loadSession"] as const) {
    test(`with an opencode that offers them late, once, after ${opening}`, async () => {
      const harness = await openedOn("opencode", "2.2.5", opening);
      expect(await answeredAfter(harness)).toBeGreaterThan(800);
      expect(await answeredAfter(harness)).toBeLessThan(500);
      await harness.stop({ kind: "stopped" });
    }, 15_000);
  }

  test("not with an opencode that offers them at once, nor with another agent", async () => {
    for (const [id, version] of [["opencode", "2.2.6"], ["claude", "2.0.27"]] as const) {
      const harness = await openedOn(id, version);
      expect(await answeredAfter(harness), `${id} ${version}`).toBeLessThan(500);
      await harness.stop({ kind: "stopped" });
    }
  }, 15_000);

  test("a stop while it waits still ends the turn", async () => {
    const harness = await openedOn("opencode", "2.2.5");
    const turn = harness.prompt("session", longWork);
    await harness.cancel("session");
    expect((await turn).stopReason).toBe("cancelled");
    await harness.stop({ kind: "stopped" });
  }, 15_000);

  test("a prompt whose agent goes away while it waits fails, and doesn't reach the one started after it", async () => {
    const harness = await openedOn("opencode", "2.2.5");
    const outcome = harness.prompt("session", hello).then(() => "answered", () => "failed");
    await harness.stop({ kind: "stopped" });
    await harness.start();
    expect(await outcome).toBe("failed");
    await harness.stop({ kind: "stopped" });
  }, 15_000);
});
