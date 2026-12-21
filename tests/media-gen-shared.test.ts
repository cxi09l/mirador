import { describe, expect, test } from "bun:test";
import {
  activeMediaEndpointSource,
  activeVideoUpscaleEndpointSource,
  defaultMediaGenSettings,
  defaultMediaModel,
  GEMINI_DEFAULT_BASE_URL,
  IMAGE_COMMAND,
  isMediaGenConfigured,
  isMediaId,
  isMediaProviderConfigured,
  MASK_COMMAND,
  mediaAudioAvailable,
  mediaFilenameSlug,
  mediaGenSettingsProblem,
  mediaGenSettingsWithoutKeys,
  mediaImageEditAvailable,
  mediaImageGenerateAvailable,
  mediaImageMaskAvailable,
  mediaImageToVideoAvailable,
  mediaImageUpscaleAvailable,
  mediaKindOfMode,
  mediaMusicAvailable,
  mediaProviderBaseUrl,
  mediaShapeAvailable,
  mediaSpeechAvailable,
  mediaVideoGenerateAvailable,
  mediaVideoUpscaleAvailable,
  mediaVideoUsesKeyframes,
  modelsForImageEdit,
  modelsForImageGenerate,
  modelsForImageMask,
  modelsForImageUpscale,
  modelsForMediaKind,
  modelsForMusic,
  modelsForShape,
  modelsForSpeech,
  modelsForVideoGenerate,
  modelsForVideoI2v,
  modelsForVideoUpscale,
  parseMediaSlashArgs,
  parseSpeechSlashArgs,
  SHAPE_COMMAND,
  SOUND_COMMAND,
  SPEECH_COMMAND,
  UPSCALE_COMMAND,
  VIDEO_COMMAND,
  type DiscoveredMediaModel,
  type MediaGeneration,
  type MediaGenSettings,
  type MediaModelsSnapshot,
} from "../shared/media-gen.ts";
import type { MediaCanvasItem, ShowItem } from "../shared/model.ts";
import { formatRoomCanvas } from "../shared/room-canvas.ts";
import { shownOnRoomCanvas } from "../shared/rooms.ts";
import { canvasItemWithAssetsAt, sharedCanvasItemSeen } from "../host/shared-view.ts";

const makeGeneration = (overrides: Partial<MediaGeneration> = {}): MediaGeneration => ({
  id: "media_12345678",
  kind: "image",
  mode: "generate",
  state: "ready",
  progress: 100,
  progressText: null,
  prompt: "A sunny mountain cabin",
  negativePrompt: null,
  model: "gpt-image-1",
  provider: "openai",
  size: "1024x1024",
  aspectRatio: null,
  seconds: null,
  steps: 20,
  guidanceScale: 4,
  seed: 42,
  background: "auto",
  decoder: null,
  latentUpscale: null,
  sourceMediaId: null,
  sourceLabel: null,
  remoteJobId: null,
  remoteEndpointSource: "shared",
  fileName: "cabin.png",
  mimeType: "image/png",
  byteSize: 12345,
  hasThumbnail: true,
  savedPaths: [],
  workspaceId: "w1",
  conversationId: "c1",
  canvasItemId: "canvas-1",
  caller: "studio",
  resumeConversation: false,
  saveToOnComplete: null,
  error: null,
  createdAt: 1000,
  completedAt: 2000,
  ...overrides,
});

const makeMediaItem = (overrides: Partial<MediaGeneration> = {}): MediaCanvasItem => {
  const generation = makeGeneration(overrides);
  return {
    id: generation.canvasItemId ?? "canvas-1",
    conversationId: "c1",
    kind: "media",
    title: generation.prompt,
    status: generation.state === "cancelled" ? "cancelled" : "shown",
    createdAt: generation.createdAt,
    updatedAt: generation.completedAt ?? generation.createdAt,
    generationId: generation.id,
    generation,
  };
};

describe("media-gen configuration helpers", () => {
  test("isMediaProviderConfigured and isMediaGenConfigured", () => {
    expect(isMediaProviderConfigured(null)).toBe(false);
    expect(isMediaProviderConfigured({ provider: "openai", url: "   ", apiKey: "sk-1" })).toBe(false);
    expect(isMediaProviderConfigured({ provider: "openai", url: "http://127.0.0.1:8080", apiKey: "" })).toBe(true);
    expect(isMediaProviderConfigured({ provider: "gemini", url: "", apiKey: "  " })).toBe(false);
    expect(isMediaProviderConfigured({ provider: "gemini", url: "", apiKey: "AIza-key" })).toBe(true);

    expect(isMediaGenConfigured(defaultMediaGenSettings)).toBe(false);
    expect(isMediaGenConfigured({ ...defaultMediaGenSettings, server: { provider: "openai", url: "http://localhost:8000", apiKey: "" } })).toBe(true);
    expect(isMediaGenConfigured({ ...defaultMediaGenSettings, videoServer: { provider: "gemini", url: "", apiKey: "key" } })).toBe(true);
  });

  test("mediaGenSettingsWithoutKeys strips API keys without mutating input", () => {
    const settings: MediaGenSettings = {
      server: { provider: "openai", url: "https://api.openai.com/v1", apiKey: "sk-image" },
      videoServer: { provider: "gemini", url: "", apiKey: "AIza-video" },
      defaultImageModel: "gpt-image-1",
      defaultImageUpscaleModel: "",
      defaultMaskModel: "",
      defaultVideoUpscaleModel: "",
      defaultVideoModel: "veo-2",
      defaultAudioModel: "",
      defaultSpeechModel: "",
      defaultShapeModel: "",
    };

    const stripped = mediaGenSettingsWithoutKeys(settings);
    expect(stripped.server?.apiKey).toBe("");
    expect(stripped.videoServer?.apiKey).toBe("");
    expect(stripped.defaultImageModel).toBe("gpt-image-1");
    expect(settings.server?.apiKey).toBe("sk-image");
  });

  test("mediaProviderBaseUrl normalizes openai and gemini endpoints", () => {
    expect(mediaProviderBaseUrl({ provider: "openai", url: "http://127.0.0.1:8080" })).toBe("http://127.0.0.1:8080/v1");
    expect(mediaProviderBaseUrl({ provider: "openai", url: "http://127.0.0.1:8080/" })).toBe("http://127.0.0.1:8080/v1");
    expect(mediaProviderBaseUrl({ provider: "openai", url: "https://api.openai.com/v1///" })).toBe("https://api.openai.com/v1");
    expect(mediaProviderBaseUrl({ provider: "openai", url: "https://api.openai.com/v1/v1/" })).toBe("https://api.openai.com/v1");
    expect(mediaProviderBaseUrl({ provider: "openai", url: "  " })).toBe("");

    expect(mediaProviderBaseUrl({ provider: "gemini", url: "" })).toBe(GEMINI_DEFAULT_BASE_URL);
    expect(mediaProviderBaseUrl({ provider: "gemini", url: "https://proxy.example.com/v1beta///" })).toBe("https://proxy.example.com/v1beta");
  });

  test("mediaGenSettingsProblem validates openai and gemini servers", () => {
    expect(mediaGenSettingsProblem(defaultMediaGenSettings)).toBeNull();
    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, server: { provider: "openai", url: "http://127.0.0.1:8080", apiKey: "" } })).toBeNull();
    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, server: { provider: "gemini", url: "", apiKey: "AIza-123" } })).toBeNull();
    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, videoServer: { provider: "gemini", url: "https://proxy.test/v1beta", apiKey: "AIza-456" } })).toBeNull();

    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, server: { provider: "openai", url: " ", apiKey: "k" } })).toEqual({ code: "media-server-needs-address" });
    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, server: { provider: "openai", url: "ftp://box/v1", apiKey: "" } })).toEqual({ code: "media-server-address-not-http" });
    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, server: { provider: "gemini", url: "not-a-url", apiKey: "k" } })).toEqual({ code: "media-server-address-not-http" });
    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, server: { provider: "gemini", url: "", apiKey: "  " } })).toEqual({ code: "media-server-needs-api-key" });

    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, videoServer: { provider: "openai", url: "", apiKey: "" } })).toEqual({ code: "media-video-server-needs-address" });
    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, videoServer: { provider: "openai", url: "ws://box", apiKey: "" } })).toEqual({ code: "media-video-server-address-not-http" });
    expect(mediaGenSettingsProblem({ ...defaultMediaGenSettings, videoServer: { provider: "gemini", url: "", apiKey: "" } })).toEqual({ code: "media-video-server-needs-api-key" });
    expect(
      mediaGenSettingsProblem({
        ...defaultMediaGenSettings,
        server: { provider: "bogus", url: "http://x", apiKey: "" } as unknown as MediaGenSettings["server"],
      }),
    ).toEqual({ code: "media-server-provider-invalid" });
  });
  test("media endpoint sources select models by both source and kind", () => {
    const settings: MediaGenSettings = {
      server: { provider: "openai", url: "http://127.0.0.1:8000", apiKey: "" },
      videoServer: { provider: "openai", url: "http://127.0.0.1:8001", apiKey: "" },
      defaultImageModel: "",
      defaultImageUpscaleModel: "",
      defaultMaskModel: "",
      defaultVideoUpscaleModel: "",
      defaultVideoModel: "",
      defaultAudioModel: "",
      defaultSpeechModel: "",
      defaultShapeModel: "",
    };
    const model = (id: string, source: "shared" | "video", kinds: DiscoveredMediaModel["kinds"]): DiscoveredMediaModel => ({
      id,
      provider: "openai",
      source,
      kinds,
      capabilities: {},
    });
    const snapshot: MediaModelsSnapshot = {
      models: [
        model("shared-image", "shared", ["image"]),
        model("shared-video", "shared", ["video"]),
        model("video-image", "video", ["image"]),
        model("video-model", "video", ["video"]),
      ],
      fetchedAt: 1,
      error: null,
    };

    expect(activeMediaEndpointSource(settings, "image")).toBe("shared");
    expect(activeMediaEndpointSource(settings, "video")).toBe("video");
    expect(modelsForMediaKind(settings, snapshot, "image").map((entry) => entry.id)).toEqual(["shared-image"]);
    expect(modelsForMediaKind(settings, snapshot, "video").map((entry) => entry.id)).toEqual(["video-model"]);
    expect(modelsForMediaKind(settings, null, "video")).toEqual([]);

    const videoOnly = { ...settings, server: null };
    expect(activeMediaEndpointSource(settings, "image")).toBe("shared");
    expect(activeMediaEndpointSource(videoOnly, "image")).toBeNull();
    expect(activeMediaEndpointSource(videoOnly, "video")).toBe("video");
    expect(modelsForMediaKind(videoOnly, snapshot, "image")).toEqual([]);
    expect(modelsForMediaKind(videoOnly, snapshot, "video").map((entry) => entry.id)).toEqual(["video-model"]);
  });

  test("mediaImageEditAvailable follows the configured image server and its shared image models", () => {
    const settings: MediaGenSettings = {
      server: { provider: "openai", url: "http://127.0.0.1:8000", apiKey: "" },
      videoServer: { provider: "openai", url: "http://127.0.0.1:8001", apiKey: "" },
      defaultImageModel: "",
      defaultImageUpscaleModel: "",
      defaultMaskModel: "",
      defaultVideoUpscaleModel: "",
      defaultVideoModel: "",
      defaultAudioModel: "",
      defaultSpeechModel: "",
      defaultShapeModel: "",
    };
    const snapshotWith = (capabilities: DiscoveredMediaModel["capabilities"]): MediaModelsSnapshot => ({
      models: [
        { id: "shared-image", provider: "openai", source: "shared", kinds: ["image"], capabilities },
        { id: "video-image", provider: "openai", source: "video", kinds: ["image"], capabilities: { imageEdit: true } },
      ],
      fetchedAt: 1,
      error: null,
    });

    expect(mediaImageEditAvailable(settings, null)).toBe(true);
    expect(mediaImageEditAvailable({ ...settings, server: null }, snapshotWith({ imageEdit: true }))).toBe(false);
    expect(mediaImageEditAvailable(settings, snapshotWith({ imageEdit: false }))).toBe(false);
    expect(mediaImageEditAvailable(settings, snapshotWith({ imageEdit: true }))).toBe(true);

    const videoSnapshotWith = (
      sharedCapabilities: DiscoveredMediaModel["capabilities"],
      videoCapabilities: DiscoveredMediaModel["capabilities"],
    ): MediaModelsSnapshot => ({
      models: [
        { id: "shared-video", provider: "openai", source: "shared", kinds: ["video"], capabilities: sharedCapabilities },
        { id: "video-model", provider: "openai", source: "video", kinds: ["video"], capabilities: videoCapabilities },
      ],
      fetchedAt: 1,
      error: null,
    });
    expect(mediaImageToVideoAvailable(settings, null)).toBe(true);
    expect(mediaImageToVideoAvailable({ ...settings, server: null, videoServer: null }, videoSnapshotWith({}, {}))).toBe(false);
    expect(mediaImageToVideoAvailable(settings, videoSnapshotWith({ videoImageCond: true }, { videoImageCond: true }))).toBe(true);
    expect(mediaImageToVideoAvailable(settings, videoSnapshotWith({ videoImageCond: true }, { videoImageCond: false }))).toBe(false);
    expect(mediaImageToVideoAvailable({ ...settings, videoServer: null }, videoSnapshotWith({ videoImageCond: false }, { videoImageCond: true }))).toBe(false);
    expect(mediaImageToVideoAvailable({ ...settings, videoServer: null }, videoSnapshotWith({ videoImageCond: true }, { videoImageCond: false }))).toBe(true);
    expect(
      mediaImageToVideoAvailable(
        { ...settings, videoServer: null },
        videoSnapshotWith({ videoImageCond: false, videoKeyframes: true }, { videoImageCond: false }),
      ),
    ).toBe(true);

    const minimaxH3: DiscoveredMediaModel = {
      id: "minimax-h3",
      provider: "openai",
      source: "shared",
      kinds: ["video"],
      capabilities: { videoGeneration: true, videoImageCond: false, videoKeyframes: true },
    };
    const ltx25: DiscoveredMediaModel = {
      id: "ltx-2.5",
      provider: "openai",
      source: "shared",
      kinds: ["video"],
      capabilities: { videoGeneration: true, videoImageCond: true, videoKeyframes: true },
    };
    expect(mediaVideoUsesKeyframes(minimaxH3)).toBe(true);
    expect(mediaVideoUsesKeyframes(ltx25)).toBe(false);
    expect(mediaVideoUsesKeyframes(null)).toBe(false);
    expect(mediaVideoUsesKeyframes(undefined)).toBe(false);
  });

  test("sound runs on the shared server only when it speaks the OpenAI protocol, with a default or a discovered sound model", () => {
    const settings: MediaGenSettings = {
      server: { provider: "openai", url: "http://127.0.0.1:8000", apiKey: "" },
      videoServer: { provider: "openai", url: "http://127.0.0.1:8001", apiKey: "" },
      defaultImageModel: "qwen-image-2.1",
      defaultImageUpscaleModel: "",
      defaultMaskModel: "",
      defaultVideoUpscaleModel: "",
      defaultVideoModel: "ltx-2.5",
      defaultAudioModel: "",
      defaultSpeechModel: "",
      defaultShapeModel: "",
    };
    const soundSnapshot = (source: "shared" | "video"): MediaModelsSnapshot => ({
      models: [{ id: "minimax-music3", provider: "openai", source, kinds: ["audio"], capabilities: { audioGeneration: true } }],
      fetchedAt: 1,
      error: null,
    });
    const gemini = { ...settings, server: { provider: "gemini" as const, url: "", apiKey: "key" } };

    expect(activeMediaEndpointSource(settings, "audio")).toBe("shared");
    expect(activeMediaEndpointSource(gemini, "audio")).toBeNull();
    expect(activeMediaEndpointSource({ ...settings, server: null }, "audio")).toBeNull();

    expect(mediaAudioAvailable(settings, null)).toBe(false);
    expect(mediaAudioAvailable(settings, soundSnapshot("shared"))).toBe(true);
    expect(mediaAudioAvailable(settings, soundSnapshot("video"))).toBe(false);
    expect(mediaAudioAvailable({ ...settings, defaultAudioModel: " minimax-music3 " }, null)).toBe(true);
    expect(mediaAudioAvailable({ ...gemini, defaultAudioModel: "minimax-music3" }, soundSnapshot("shared"))).toBe(false);
    expect(modelsForMediaKind(settings, soundSnapshot("shared"), "audio").map((entry) => entry.id)).toEqual(["minimax-music3"]);

    expect(defaultMediaModel({ ...settings, defaultAudioModel: " minimax-music3 " }, "audio")).toBe("minimax-music3");
    expect(defaultMediaModel(settings, "audio")).toBe("");
    expect(defaultMediaModel(settings, "image")).toBe("qwen-image-2.1");
    expect(defaultMediaModel(settings, "video")).toBe("ltx-2.5");
    expect(mediaKindOfMode("t2a")).toBe("audio");
    expect(mediaKindOfMode("speech")).toBe("audio");
    expect(mediaKindOfMode("music")).toBe("audio");
    expect(mediaKindOfMode("edit")).toBe("image");
    expect(mediaKindOfMode("upscale_image")).toBe("image");
    expect(mediaKindOfMode("mask")).toBe("image");
    expect(mediaKindOfMode("i2v")).toBe("video");
  });

  test("speech and music model filters and availability helpers separate audio kinds cleanly", () => {
    const settings: MediaGenSettings = {
      ...defaultMediaGenSettings,
      server: { provider: "openai", url: "http://127.0.0.1:8000", apiKey: "" },
    };
    const musicOnly: MediaModelsSnapshot = {
      models: [{ id: "minimax-music3", provider: "openai", source: "shared", kinds: ["audio"], capabilities: { audioGeneration: true, audioKind: "music" } }],
      fetchedAt: 1,
      error: null,
    };
    const speechOnly: MediaModelsSnapshot = {
      models: [{ id: "ming-3.0-tts", provider: "openai", source: "shared", kinds: ["audio"], capabilities: { audioGeneration: true, audioKind: "speech" } }],
      fetchedAt: 1,
      error: null,
    };
    const both: MediaModelsSnapshot = {
      models: [...musicOnly.models, ...speechOnly.models],
      fetchedAt: 1,
      error: null,
    };
    const untyped: MediaModelsSnapshot = {
      models: [{ id: "custom-audio", provider: "openai", source: "shared", kinds: ["audio"], capabilities: { audioGeneration: true } }],
      fetchedAt: 1,
      error: null,
    };

    expect(modelsForSpeech(settings, musicOnly)).toEqual([]);
    expect(modelsForMusic(settings, musicOnly).map((m) => m.id)).toEqual(["minimax-music3"]);
    expect(mediaSpeechAvailable(settings, musicOnly)).toBe(false);
    expect(mediaMusicAvailable(settings, musicOnly)).toBe(true);
    expect(mediaAudioAvailable(settings, musicOnly)).toBe(true);

    expect(modelsForSpeech(settings, speechOnly).map((m) => m.id)).toEqual(["ming-3.0-tts"]);
    expect(modelsForMusic(settings, speechOnly)).toEqual([]);
    expect(mediaSpeechAvailable(settings, speechOnly)).toBe(true);
    expect(mediaMusicAvailable(settings, speechOnly)).toBe(false);
    expect(mediaAudioAvailable(settings, speechOnly)).toBe(true);

    expect(modelsForSpeech(settings, both).map((m) => m.id)).toEqual(["ming-3.0-tts"]);
    expect(modelsForMusic(settings, both).map((m) => m.id)).toEqual(["minimax-music3"]);
    expect(mediaSpeechAvailable(settings, both)).toBe(true);
    expect(mediaMusicAvailable(settings, both)).toBe(true);

    expect(modelsForSpeech(settings, untyped).map((m) => m.id)).toEqual(["custom-audio"]);
    expect(modelsForMusic(settings, untyped).map((m) => m.id)).toEqual(["custom-audio"]);

    expect(mediaSpeechAvailable({ ...settings, defaultSpeechModel: "voxcpm2", defaultShapeModel: "" }, musicOnly)).toBe(true);
    expect(mediaMusicAvailable({ ...settings, defaultAudioModel: "minimax-music3" }, speechOnly)).toBe(true);
  });

  test("filter models stay separated from image generation/edit and require OpenAI-compatible primary server", () => {
    const settings: MediaGenSettings = {
      ...defaultMediaGenSettings,
      server: { provider: "openai", url: "http://127.0.0.1:8000", apiKey: "" },
    };
    const filterOnlySnapshot: MediaModelsSnapshot = {
      models: [
        { id: "kandinsky-imagesr", provider: "openai", source: "shared", kinds: ["image"], capabilities: { imageGeneration: false, imageUpscale: true, upscaleScales: [1, 2, 4], upscaleLevels: 3 } },
        { id: "u2netp", provider: "openai", source: "shared", kinds: ["image"], capabilities: { imageGeneration: false, imageMask: true } },
      ],
      fetchedAt: 1,
      error: null,
    };
    const mixedSnapshot: MediaModelsSnapshot = {
      models: [
        { id: "qwen-image", provider: "openai", source: "shared", kinds: ["image"], capabilities: { imageGeneration: true, imageEdit: true } },
        { id: "flux-no-edit", provider: "openai", source: "shared", kinds: ["image"], capabilities: { imageGeneration: true, imageEdit: false } },
        ...filterOnlySnapshot.models,
      ],
      fetchedAt: 1,
      error: null,
    };

    expect(modelsForImageGenerate(settings, filterOnlySnapshot)).toEqual([]);
    expect(modelsForImageEdit(settings, filterOnlySnapshot)).toEqual([]);
    expect(modelsForImageUpscale(settings, filterOnlySnapshot).map((m) => m.id)).toEqual(["kandinsky-imagesr"]);
    expect(modelsForImageMask(settings, filterOnlySnapshot).map((m) => m.id)).toEqual(["u2netp"]);
    expect(mediaImageGenerateAvailable(settings, filterOnlySnapshot)).toBe(false);
    expect(mediaImageEditAvailable(settings, filterOnlySnapshot)).toBe(false);
    expect(mediaImageUpscaleAvailable(settings, filterOnlySnapshot)).toBe(true);
    expect(mediaImageMaskAvailable(settings, filterOnlySnapshot)).toBe(true);

    expect(modelsForImageGenerate(settings, mixedSnapshot).map((m) => m.id)).toEqual(["qwen-image", "flux-no-edit"]);
    expect(modelsForImageEdit(settings, mixedSnapshot).map((m) => m.id)).toEqual(["qwen-image"]);
    expect(mediaImageGenerateAvailable(settings, mixedSnapshot)).toBe(true);
    expect(mediaImageEditAvailable(settings, mixedSnapshot)).toBe(true);

    const gemini = { ...settings, server: { provider: "gemini" as const, url: "", apiKey: "k" }, defaultImageUpscaleModel: "esrgan", defaultMaskModel: "u2netp" };
    expect(mediaImageUpscaleAvailable(gemini, filterOnlySnapshot)).toBe(false);
    expect(mediaImageMaskAvailable(gemini, filterOnlySnapshot)).toBe(false);

    expect(mediaImageUpscaleAvailable({ ...settings, defaultImageUpscaleModel: "esrgan" }, null)).toBe(true);
    expect(mediaImageMaskAvailable({ ...settings, defaultMaskModel: "u2netp" }, null)).toBe(true);
    expect(mediaImageUpscaleAvailable(settings, null)).toBe(false);
    expect(mediaImageMaskAvailable(settings, null)).toBe(false);
  });

  test("filters video upscalers out of video generation and I2V availability", () => {
    const settings: MediaGenSettings = {
      ...defaultMediaGenSettings,
      server: { provider: "openai", url: "http://127.0.0.1:8000", apiKey: "" },
    };
    const upscaleOnlySnapshot: MediaModelsSnapshot = {
      models: [
        {
          id: "flashvsr-plus",
          provider: "openai",
          source: "shared",
          kinds: ["image", "video"],
          capabilities: { imageUpscale: true, videoUpscale: true, videoGeneration: false },
        },
      ],
      fetchedAt: 1,
      error: null,
    };
    const mixedSnapshot: MediaModelsSnapshot = {
      models: [
        ...upscaleOnlySnapshot.models,
        {
          id: "ltx-2.5",
          provider: "openai",
          source: "shared",
          kinds: ["video"],
          capabilities: { videoGeneration: true, videoImageCond: true },
        },
        {
          id: "t2v-only",
          provider: "openai",
          source: "shared",
          kinds: ["video"],
          capabilities: { videoGeneration: true, videoImageCond: false },
        },
      ],
      fetchedAt: 1,
      error: null,
    };

    expect(mediaKindOfMode("upscale_video")).toBe("video");
    expect(modelsForVideoGenerate(settings, upscaleOnlySnapshot)).toEqual([]);
    expect(modelsForVideoI2v(settings, upscaleOnlySnapshot)).toEqual([]);
    expect(modelsForVideoUpscale(settings, upscaleOnlySnapshot).map((m) => m.id)).toEqual(["flashvsr-plus"]);
    expect(mediaVideoGenerateAvailable(settings, upscaleOnlySnapshot)).toBe(false);
    expect(mediaImageToVideoAvailable(settings, upscaleOnlySnapshot)).toBe(false);
    expect(mediaVideoUpscaleAvailable(settings, upscaleOnlySnapshot)).toBe(true);

    expect(modelsForVideoGenerate(settings, mixedSnapshot).map((m) => m.id)).toEqual(["ltx-2.5", "t2v-only"]);
    expect(modelsForVideoI2v(settings, mixedSnapshot).map((m) => m.id)).toEqual(["ltx-2.5"]);
    expect(mediaVideoGenerateAvailable(settings, mixedSnapshot)).toBe(true);
    expect(mediaImageToVideoAvailable(settings, mixedSnapshot)).toBe(true);

    // Dedicated videoServer keeps availability true unless discovery returned only pure upscalers.
    const separateVideo: MediaGenSettings = {
      ...defaultMediaGenSettings,
      videoServer: { provider: "openai", url: "http://127.0.0.1:8001", apiKey: "" },
    };
    expect(mediaVideoGenerateAvailable(separateVideo, null)).toBe(true);
    expect(mediaVideoGenerateAvailable(separateVideo, { models: [], fetchedAt: 1, error: null, videoError: "down" })).toBe(true);
    expect(mediaVideoGenerateAvailable(separateVideo, { models: [], fetchedAt: 1, error: null, videoError: null })).toBe(true);
    expect(
      mediaVideoGenerateAvailable(separateVideo, {
        models: [
          {
            id: "hunyuan-video",
            provider: "openai",
            source: "video",
            kinds: ["video"],
            capabilities: {},
          },
        ],
        fetchedAt: 1,
        error: null,
        videoError: null,
      }),
    ).toBe(true);
    expect(
      mediaVideoGenerateAvailable(separateVideo, {
        models: [
          {
            id: "flashvsr-plus",
            provider: "openai",
            source: "video",
            kinds: ["video"],
            capabilities: { videoGeneration: false, videoUpscale: true },
          },
        ],
        fetchedAt: 1,
        error: null,
        videoError: null,
      }),
    ).toBe(false);

    // Gemini-only videoServer has no video upscaling; Gemini videoServer + OpenAI primary routes upscaling to "shared".
    const geminiVideo: MediaGenSettings = {
      ...defaultMediaGenSettings,
      videoServer: { provider: "gemini", url: "", apiKey: "k" },
      defaultVideoUpscaleModel: "flashvsr-plus",
    };
    expect(activeVideoUpscaleEndpointSource(geminiVideo)).toBeNull();
    expect(mediaVideoUpscaleAvailable(geminiVideo, upscaleOnlySnapshot)).toBe(false);

    const mixedGeminiAndRadiance: MediaGenSettings = {
      ...defaultMediaGenSettings,
      server: { provider: "openai", url: "http://127.0.0.1:8000", apiKey: "" },
      videoServer: { provider: "gemini", url: "", apiKey: "k" },
    };
    const seedvr2Snapshot: MediaModelsSnapshot = {
      models: [
        {
          id: "seedvr2-3b",
          provider: "openai",
          source: "shared",
          kinds: ["image", "video"],
          capabilities: { imageUpscale: true, videoUpscale: true, videoGeneration: false },
        },
        {
          id: "veo-2.0-generate-001",
          provider: "gemini",
          source: "video",
          kinds: ["video"],
          capabilities: { videoGeneration: true },
        },
      ],
      fetchedAt: 1,
      error: null,
      videoError: null,
    };
    expect(activeMediaEndpointSource(mixedGeminiAndRadiance, "video")).toBe("video");
    expect(activeVideoUpscaleEndpointSource(mixedGeminiAndRadiance)).toBe("shared");
    expect(mediaVideoGenerateAvailable(mixedGeminiAndRadiance, seedvr2Snapshot)).toBe(true);
    expect(mediaVideoUpscaleAvailable(mixedGeminiAndRadiance, seedvr2Snapshot)).toBe(true);
    expect(modelsForVideoUpscale(mixedGeminiAndRadiance, seedvr2Snapshot).map((m) => m.id)).toEqual(["seedvr2-3b"]);
    expect(mediaVideoUpscaleAvailable({ ...settings, defaultVideoUpscaleModel: "flashvsr-plus" }, null)).toBe(true);
  });
});

describe("media-gen ids, slugs and slash command parsing", () => {
  test("isMediaId validates length and characters", () => {
    expect(isMediaId("abc12345")).toBe(true);
    expect(isMediaId("media_2026-abcDEF")).toBe(true);
    expect(isMediaId("short")).toBe(false);
    expect(isMediaId("a".repeat(65))).toBe(false);
    expect(isMediaId("bad/id/here")).toBe(false);
  });

  test("mediaFilenameSlug produces safe slugs capped at 48 chars", () => {
    expect(mediaFilenameSlug("A Bright Red Fox!!")).toBe("a-bright-red-fox");
    expect(mediaFilenameSlug("   !!!   ")).toBe("media");
    expect(mediaFilenameSlug("   !!!   ", "clip")).toBe("clip");
    const long = mediaFilenameSlug("word ".repeat(20));
    expect(long.length).toBeLessThanOrEqual(48);
    expect(long.endsWith("-")).toBe(false);
  });

  test("parseMediaSlashArgs extracts inline options and strips [Image #n] tokens", () => {
    expect(IMAGE_COMMAND).toBe("image");
    expect(VIDEO_COMMAND).toBe("video");

    const img = parseMediaSlashArgs(
      "image",
      '[Image #1] size=1024x1024 a neon city at dusk cfg=4.5 steps=24 seed=42 model=flux-dev bg=transparent negative="blurry, low quality" [Image #2]',
    );
    expect(img).toEqual({
      kind: "image",
      prompt: "a neon city at dusk",
      size: "1024x1024",
      guidanceScale: 4.5,
      steps: 24,
      seed: 42,
      model: "flux-dev",
      background: "transparent",
      negativePrompt: "blurry, low quality",
    });

    const vid = parseMediaSlashArgs("video", "waves crashing aspect=16:9 seconds=auto guidance=3.5 background=opaque");
    expect(vid).toEqual({
      kind: "video",
      prompt: "waves crashing",
      aspectRatio: "16:9",
      seconds: "auto",
      guidanceScale: 3.5,
      background: "opaque",
    });

    const numericSeconds = parseMediaSlashArgs("video", "cat jumping seconds=5");
    expect(numericSeconds.seconds).toBe(5);
    expect(numericSeconds.prompt).toBe("cat jumping");

    const keepsUnknownAndInvalid = parseMediaSlashArgs("image", "diagram key=value steps=0 bg=neon");
    expect(keepsUnknownAndInvalid.prompt).toBe("diagram key=value steps=0 bg=neon");
    expect(keepsUnknownAndInvalid.steps).toBeUndefined();
    expect(keepsUnknownAndInvalid.background).toBeUndefined();

    const keepsAudioOptionsOnImage = parseMediaSlashArgs(
      "image",
      'voice=narrator lang=en split=sentence instructions="warm tone" portrait of a singer',
    );
    expect(keepsAudioOptionsOnImage.prompt).toBe('voice=narrator lang=en split=sentence instructions="warm tone" portrait of a singer');
    expect(keepsAudioOptionsOnImage.voice).toBeUndefined();
    expect(keepsAudioOptionsOnImage.language).toBeUndefined();
    expect(keepsAudioOptionsOnImage.splitGranularity).toBeUndefined();
    expect(keepsAudioOptionsOnImage.instructions).toBeUndefined();

    const keepsAudioOptionsOnVideo = parseMediaSlashArgs(
      "video",
      'voice=deep lang=de split=clause instructions="slow pan" ocean waves',
    );
    expect(keepsAudioOptionsOnVideo.prompt).toBe('voice=deep lang=de split=clause instructions="slow pan" ocean waves');
    expect(keepsAudioOptionsOnVideo.voice).toBeUndefined();
    expect(keepsAudioOptionsOnVideo.language).toBeUndefined();
    expect(keepsAudioOptionsOnVideo.splitGranularity).toBeUndefined();
    expect(keepsAudioOptionsOnVideo.instructions).toBeUndefined();
  });

  test("parseMediaSlashArgs for sound takes the first line as the description and the rest as lyrics", () => {
    expect(SOUND_COMMAND).toBe("sound");

    expect(parseMediaSlashArgs("audio", "dreamy synth pop seconds=30 seed=7\n[verse]\nNeon rain on the window\n\n[chorus]\nStay  ")).toEqual({
      kind: "audio",
      prompt: "dreamy synth pop",
      seconds: 30,
      seed: 7,
      lyrics: "[verse]\nNeon rain on the window\n\n[chorus]\nStay",
    });
    expect(parseMediaSlashArgs("audio", "a calm lullaby")).toEqual({ kind: "audio", prompt: "a calm lullaby" });
    expect(parseMediaSlashArgs("audio", "a calm lullaby\n   ")).toEqual({ kind: "audio", prompt: "a calm lullaby" });
    expect(parseMediaSlashArgs("audio", "steps=0 rock\nseconds=5 stays in the lyrics").lyrics).toBe("seconds=5 stays in the lyrics");
    expect(parseMediaSlashArgs("audio", "voice=narrator lang=en split=sentence dreamy ballad\nHello")).toEqual({
      kind: "audio",
      prompt: "dreamy ballad",
      voice: "narrator",
      language: "en",
      splitGranularity: "sentence",
      lyrics: "Hello",
    });
  });

  test("parseSpeechSlashArgs parses single-line /speech options and puts remaining text into lyrics", () => {
    expect(SPEECH_COMMAND).toBe("speech");

    expect(parseSpeechSlashArgs("Hello from Mirador")).toEqual({
      kind: "audio",
      prompt: "",
      lyrics: "Hello from Mirador",
    });

    expect(
      parseSpeechSlashArgs('voice=narrator lang=en instructions="warm calm voice" split=clause seconds=8 steps=16 cfg=2.5 seed=7 model=ming-3.0-tts Welcome aboard!'),
    ).toEqual({
      kind: "audio",
      prompt: "warm calm voice",
      instructions: "warm calm voice",
      lyrics: "Welcome aboard!",
      voice: "narrator",
      language: "en",
      splitGranularity: "clause",
      seconds: 8,
      steps: 16,
      guidanceScale: 2.5,
      seed: 7,
      model: "ming-3.0-tts",
    });

    const invalidSplit = parseSpeechSlashArgs("split=paragraph Hi");
    expect(invalidSplit.splitGranularity).toBeUndefined();
    expect(invalidSplit.lyrics).toBe("split=paragraph Hi");

    const multiline = parseSpeechSlashArgs("voice=narrator First   line\n\nSecond\t\tline  \nThird line");
    expect(multiline.voice).toBe("narrator");
    expect(multiline.lyrics).toBe("First line\n\nSecond line\nThird line");
  });

  test("parseMediaSlashArgs parses upscale and mask options", () => {
    expect(UPSCALE_COMMAND).toBe("upscale");
    expect(MASK_COMMAND).toBe("mask");

    expect(parseMediaSlashArgs("image", "scale=4 outscale=2.5 level=2 format=webp model=kandinsky-imagesr")).toEqual({
      kind: "image",
      prompt: "",
      scale: 4,
      outscale: 2.5,
      creativity: 2,
      outputFormat: "webp",
      model: "kandinsky-imagesr",
    });

    expect(parseMediaSlashArgs("image", "bg=auto output_format=jpeg creativity=0")).toEqual({
      kind: "image",
      prompt: "",
      background: "auto",
      outputFormat: "jpeg",
      creativity: 0,
    });

    const invalid = parseMediaSlashArgs("image", "scale=0 outscale=20 creativity=-1 format=gif");
    expect(invalid.scale).toBeUndefined();
    expect(invalid.outscale).toBeUndefined();
    expect(invalid.creativity).toBeUndefined();
    expect(invalid.outputFormat).toBeUndefined();
  });
});

describe("media CanvasItem room & share compatibility", () => {
  const showItem: ShowItem = {
    id: "show-1",
    conversationId: "c1",
    kind: "show",
    title: "Diagram",
    html: "<p>hello</p>",
    status: "shown",
    createdAt: 500,
  };
  const mediaItem = makeMediaItem({ error: "GPU out of memory" });
  const scrubbing = { secrets: ["sk-secret-value"], places: [] };

  test("shownOnRoomCanvas excludes media items", () => {
    expect(shownOnRoomCanvas(showItem)).toBe(true);
    expect(shownOnRoomCanvas(mediaItem)).toBe(false);
  });

  test("sharedCanvasItemSeen returns null for media and canvasItemWithAssetsAt returns it untouched", () => {
    expect(sharedCanvasItemSeen(mediaItem, scrubbing)).toBeNull();
    expect(canvasItemWithAssetsAt(mediaItem, ["http://127.0.0.1:4601"], "https://assets.example")).toBe(mediaItem);
  });

  test("formatRoomCanvas labels and formats media items explicitly", () => {
    const entry = { item: mediaItem, author: { role: "agent" as const, name: "Artist" } };
    const listed = formatRoomCanvas([entry], {});
    expect(listed.ok).toBe(true);
    expect(listed.text).toContain("| image |");
    expect(listed.text).not.toContain("plugin:");

    const detail = formatRoomCanvas([entry], { itemId: mediaItem.id });
    expect(detail.ok).toBe(true);
    expect(detail.text).toContain("Kind: image");
    expect(detail.text).toContain("Kind: image (generate)");
    expect(detail.text).toContain("Model: gpt-image-1");
    expect(detail.text).toContain("Prompt: A sunny mountain cabin");
    expect(detail.text).toContain("Error: GPU out of memory");

    const raw = formatRoomCanvas([entry], { itemId: mediaItem.id, raw: true });
    expect(raw.ok).toBe(true);
    expect(JSON.parse(raw.text.slice(raw.text.indexOf("{")))).toMatchObject({ id: mediaItem.generation.id, kind: "image" });

    const shapeItem = makeMediaItem({
      kind: "shape",
      mode: "shape",
      prompt: "",
      model: "hunyuan3d-2",
      shapeFormat: "glb",
      error: null,
    });
    const shapeEntry = { item: shapeItem, author: { role: "agent" as const, name: "Sculptor" } };
    expect(formatRoomCanvas([shapeEntry], {}).text).toContain("| shape |");
    const shapeDetail = formatRoomCanvas([shapeEntry], { itemId: shapeItem.id });
    expect(shapeDetail.text).toContain("Kind: shape (shape)");
    expect(shapeDetail.text).toContain("Format: GLB");
  });
});

describe("3D shape helpers and slash args", () => {
  test("modelsForShape, mediaShapeAvailable, and /3d slash parsing", () => {
    expect(SHAPE_COMMAND).toBe("3d");
    expect(mediaKindOfMode("shape")).toBe("shape");
    const settings: MediaGenSettings = {
      ...defaultMediaGenSettings,
      server: { provider: "openai", url: "http://127.0.0.1:8000", apiKey: "" },
    };
    const snapshot: MediaModelsSnapshot = {
      models: [
        {
          id: "hunyuan3d-2",
          provider: "openai",
          source: "shared",
          kinds: ["shape"],
          capabilities: { shapeGeneration: true, shapeMaxSteps: 50, shapeResolutions: [128, 512], shapeFormats: ["glb", "obj"] },
        },
        {
          id: "flux-1",
          provider: "openai",
          source: "shared",
          kinds: ["image"],
          capabilities: { imageGeneration: true },
        },
      ],
      fetchedAt: 1,
      error: null,
    };

    expect(activeMediaEndpointSource(settings, "shape")).toBe("shared");
    expect(defaultMediaModel({ ...settings, defaultShapeModel: "hunyuan3d-2" }, "shape")).toBe("hunyuan3d-2");
    expect(modelsForShape(settings, snapshot).map((m) => m.id)).toEqual(["hunyuan3d-2"]);
    expect(mediaShapeAvailable(settings, snapshot)).toBe(true);
    expect(mediaShapeAvailable(settings, null)).toBe(false);
    expect(mediaShapeAvailable({ ...settings, defaultShapeModel: "hunyuan3d-2" }, null)).toBe(true);
    const gemini = { ...settings, server: { provider: "gemini" as const, url: "", apiKey: "k" }, defaultShapeModel: "hunyuan3d-2" };
    expect(mediaShapeAvailable(gemini, snapshot)).toBe(false);

    const parsed = parseMediaSlashArgs("shape", "format=obj resolution=256 volume=dense cutout=true steps=30 cfg=5.5 seed=7");
    expect(parsed).toMatchObject({
      kind: "shape",
      shapeFormat: "obj",
      octreeResolution: 256,
      volumeDecoding: "dense",
      removeBackground: true,
      steps: 30,
      guidanceScale: 5.5,
      seed: 7,
    });
    const imgParsed = parseMediaSlashArgs("image", "resolution=256 volume=dense cutout=true red fox");
    expect(imgParsed.octreeResolution).toBeUndefined();
    expect(imgParsed.volumeDecoding).toBeUndefined();
    expect(imgParsed.removeBackground).toBeUndefined();
    expect(imgParsed.prompt).toContain("resolution=256");
  });
});
