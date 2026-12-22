import { afterAll, describe, expect, test } from "bun:test";
import type { Database } from "bun:sqlite";
import type { SessionUpdate, ToolCallContent } from "@agentclientprotocol/sdk/unstable";
import { withPicturesLinked } from "../host/computer-pictures.ts";
import { ComputerShots } from "../host/computer/computer-shots.ts";
import { lowDataEvents } from "../host/low-data.ts";
import { eventSeen } from "../host/person-view.ts";
import { roomEventsSeen, SharedStream, sharedEventsSeen } from "../host/shared-view.ts";
import { isComputerShotPath } from "../shared/computer.ts";
import { SHARE_VISIBILITIES } from "../shared/shares.ts";
import { computerHost, inside, removeScratch } from "./computer-conversation.ts";

afterAll(removeScratch);

const PNG = "iVBORw0KGgoAAAANSUhEUgAAACgAAAAUCAIAAABwJOjsAAAAJElEQVR42mPQz387IIhh1OJRi0ctHrV41OJRi0ctHrV45FgMAGc70p3BL8OtAAAAAElFTkSuQmCC";
const JPEG = "/9j/4AAQSkZJRgABAQEAYABgAAD2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a";

const image = (data = PNG) => ({ type: "image" as const, data, mimeType: "image/png" });
const shownImage = (data = PNG): ToolCallContent => ({ type: "content", content: image(data) });
const anthropicImage = (data = PNG) => ({ type: "image", source: { type: "base64", media_type: "image/png", data } });
const mcpResult = { content: [{ type: "text", text: "Safari's window" }, image()] };

type ToolUpdate = Extract<SessionUpdate, { sessionUpdate: "tool_call" | "tool_call_update" }>;

const AGENTS: Record<string, ToolUpdate[]> = {
  "Claude Code": [
    { sessionUpdate: "tool_call", toolCallId: "look", title: "mcp__canvas__computer_look", kind: "other", status: "pending", rawInput: {} },
    {
      sessionUpdate: "tool_call_update",
      toolCallId: "look",
      status: "completed",
      content: [shownImage()],
      rawOutput: [{ type: "text", text: "Safari's window" }, anthropicImage()],
      _meta: { claudeCode: { toolResponse: [{ type: "text", text: "Safari's window" }, anthropicImage()] } },
    },
  ],
  opencode: [{ sessionUpdate: "tool_call", toolCallId: "look", title: "canvas_computer_look", kind: "other", status: "completed", content: [shownImage()], rawOutput: mcpResult }],
  "an agent that calls it a read": [{ sessionUpdate: "tool_call", toolCallId: "look", title: "canvas_computer_look", kind: "read", status: "completed", content: [shownImage()] }],
  Copilot: [{ sessionUpdate: "tool_call", toolCallId: "look", title: "canvas-computer_look", kind: "other", status: "completed", content: [shownImage()] }],
  Codex: [
    {
      sessionUpdate: "tool_call",
      toolCallId: "look",
      title: "mcp.canvas.computer_look",
      kind: "execute",
      status: "in_progress",
      rawInput: { server: "canvas", tool: "computer_look", arguments: {} },
      _meta: { is_mcp_tool_call: true },
    },
    { sessionUpdate: "tool_call_update", toolCallId: "look", status: "completed", rawOutput: { result: mcpResult, error: null } },
  ],
  pi: [
    { sessionUpdate: "tool_call", toolCallId: "look", title: "canvas_computer_look", kind: "other", status: "pending", rawInput: {} },
    {
      sessionUpdate: "tool_call_update",
      toolCallId: "look",
      status: "completed",
      content: [{ type: "content", content: { type: "text", text: JSON.stringify({ content: [image(), image(JPEG)] }) } }],
      rawOutput: { content: [image()] },
    },
  ],
  Antigravity: [
    { sessionUpdate: "tool_call", toolCallId: "look", title: "Run mcp_canvas_computer_look", name: "mcp_canvas_computer_look", kind: "execute", status: "completed", content: [shownImage()] } as ToolUpdate,
  ],
  Vibe: [
    { sessionUpdate: "tool_call", toolCallId: "look", title: "mcp_canvas.computer_look", kind: "other", status: "pending", _meta: { tool_name: "mcp_canvas.computer_look", effect_kind: "tool" } },
    { sessionUpdate: "tool_call_update", toolCallId: "look", status: "completed", rawOutput: { output: `data:image/png;base64,${PNG}` } },
  ],
};

async function lookingAtSafari(agent = "Claude Code") {
  const host = computerHost();
  const turn = await host.startTurn();
  AGENTS[agent]!.forEach(turn.update);
  const storedRows = () => JSON.stringify((host.store as unknown as { db: Database }).db.query("SELECT * FROM events").all());
  const links = () =>
    host
      .events()
      .flatMap((event) => (event.type === "acp" && (event.update.sessionUpdate === "tool_call" || event.update.sessionUpdate === "tool_call_update") ? (event.update.content ?? []) : []))
      .flatMap((item) => (item.type === "content" && item.content.type === "image" ? [item.content] : []));
  const read = (uri: string) => host.conversations.computerShots.read(host.conversation.id, uri.split("/").at(-1)!);
  return { ...host, ...turn, storedRows, links, read };
}

describe("a screenshot of the computer tools", () => {
  test.each(Object.keys(AGENTS))("reaches neither the database nor the pages, as %s reports it", async (agent) => {
    const { storedRows, published, end } = await lookingAtSafari(agent);

    expect(storedRows()).toContain("computer_look");
    for (const stored of [storedRows(), published.join("\n")]) {
      expect(stored).not.toContain("iVBORw0KGgo");
      expect(stored).not.toContain("/9j/4AAQ");
    }
    await end();
  });

  test("is served by its link while the turn runs, and by nothing after it", async () => {
    const { links, read, end } = await lookingAtSafari();

    const [link] = links();
    expect(link).toEqual({ type: "image", mimeType: "image/png", data: "", uri: expect.any(String) });
    expect(isComputerShotPath(link!.uri)).toBe(true);
    expect(read(link!.uri!)).toEqual({ bytes: Buffer.from(PNG, "base64"), mimeType: "image/png" });

    await end();

    expect(read(link!.uri!)).toBeUndefined();
  });

  test("is forgotten when the turn is stopped", async () => {
    const { conversations, conversation, links, read, turn } = await lookingAtSafari();

    await conversations.cancel(conversation.id);

    expect(read(links()[0]!.uri!)).toBeUndefined();
    await turn;
  });

  test("is not kept again from the history an agent replays", async () => {
    const { conversations, conversation, store, links, read, end } = await lookingAtSafari();
    await end();
    const sessionId = store.findConversation(conversation.id)!.acpSessionId!;

    AGENTS["Claude Code"]!.forEach((update) => inside(conversations).handleSessionUpdate({ sessionId, update }));

    const replayed = links().at(-1)!;
    expect(isComputerShotPath(replayed.uri)).toBe(true);
    expect(read(replayed.uri!)).toBeUndefined();
  });

  test("shows no one but the owner, not even as a link", async () => {
    const { events, store, conversation, end } = await lookingAtSafari();
    const stored = store.listEvents(conversation.id);
    const nothingToScrub = () => ({ secrets: [], places: [] });
    expect(JSON.stringify(events())).toContain("/computer-shots/");

    const seen = [
      roomEventsSeen(stored, nothingToScrub()),
      stored.flatMap((event) => eventSeen(event) ?? []),
      ...SHARE_VISIBILITIES.flatMap((visibility) => [
        sharedEventsSeen(stored, visibility, nothingToScrub()),
        new SharedStream(visibility, nothingToScrub).history(stored),
        stored.flatMap((event) => new SharedStream(visibility, nothingToScrub).next(event)),
      ]),
    ];

    const everything = JSON.stringify(seen);
    expect(everything).toContain("computer_look");
    expect(everything).not.toContain("/computer-shots/");
    expect(everything).not.toContain("iVBORw0KGgo");
    await end();
  });

  test("keeps its own link for a device on low data", async () => {
    const { store, conversation, links, end } = await lookingAtSafari();

    const lowData = lowDataEvents(conversation.id, store.listEvents(conversation.id));

    expect(JSON.stringify(lowData)).toContain(links()[0]!.uri!);
    expect(JSON.stringify(lowData)).not.toContain(`/conversations/${conversation.id}/events/`);
    await end();
  });
});

describe("another tool's picture", () => {
  test("is stored as before", async () => {
    const { startTurn, events } = computerHost();
    const { update, end } = await startTurn();
    const read: ToolUpdate = { sessionUpdate: "tool_call", toolCallId: "read", title: "Read screen.png", kind: "read", status: "completed", content: [shownImage()], rawOutput: [anthropicImage()] };

    update(read);
    await end();

    expect(events().find((event) => event.type === "acp" && event.update.sessionUpdate === "tool_call")).toEqual({ type: "acp", update: read });
  });
});

describe("the pictures of an update", () => {
  test("leave a text holding none as it was, and become a link only where the content shows them", () => {
    const update = { toolCallId: "look", content: [shownImage(), { type: "content" as const, content: { type: "text" as const, text: "a data/iVBOR-like word" } }], rawInput: { app: "Safari" } };

    const linked = withPicturesLinked(update, () => "/computer-shots/c/1");

    expect(linked.content).toEqual([{ type: "content", content: { type: "image", mimeType: "image/png", data: "", uri: "/computer-shots/c/1" } }, update.content[1]!]);
    expect(linked.rawInput).toBe(update.rawInput);
  });

  test("are emptied from an embedded resource and a data URL", () => {
    const update = { toolCallId: "look", rawOutput: { resource: { blob: "aGVsbG8=", mimeType: "image/bmp" }, url: `data:image/webp;base64,UklGRabc=` } };

    expect(withPicturesLinked(update, () => "unused").rawOutput).toEqual({ resource: { blob: "", mimeType: "image/bmp" }, url: "data:image/webp;base64," });
  });
});

describe("the screenshots kept in memory", () => {
  const picture = (index: number) => ({ data: Buffer.from(`shot ${index}`).toString("base64"), mimeType: "image/png" });
  const idIn = (path: string) => path.split("/").at(-1)!;

  test("are sixty per conversation, the oldest going first, each kept once", () => {
    const shots = new ComputerShots();

    const paths = Array.from({ length: 61 }, (_, index) => shots.keep("one", picture(index)));
    shots.keep("other", picture(0));

    expect(shots.keep("one", picture(60))).toBe(paths[60]!);
    expect(shots.read("one", idIn(paths[0]!))).toBeUndefined();
    expect(shots.read("one", idIn(paths[1]!))?.bytes.toString()).toBe("shot 1");
    shots.forget("one");
    expect(shots.read("one", idIn(paths[1]!))).toBeUndefined();
    expect(shots.read("other", idIn(shots.keep("other", picture(0))))).toBeDefined();
  });
});
