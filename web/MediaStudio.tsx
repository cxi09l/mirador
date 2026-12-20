import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import {
  activeMediaEndpointSource,
  defaultMediaModel,
  isMediaGenConfigured,
  isMediaProviderConfigured,
  mediaImageEditAvailable,
  mediaImageToVideoAvailable,
  mediaKindOfMode,
  modelsForMediaKind,
  type DiscoveredMediaModel,
  type MediaGenerateInput,
  type MediaGeneration,
  type MediaGenerationMode,
  type MediaGenSettings,
  type MediaKind,
  type MediaModelsSnapshot,
} from "../shared/media-gen.ts";
import { randomId } from "../shared/random-id.ts";
import { besideThePage, connection } from "./connection.ts";
import { hostErrorText } from "./host-error.ts";
import { t } from "./i18n/index.ts";
import { extractVideoFrame, mediaDownloadName } from "./MediaCanvasView.tsx";
import { problemText } from "./problem-text.ts";
import { isMac } from "./shortcuts.ts";
import { attachImagesToComposer } from "./tab-handoffs.ts";

const words = t.media.studio;
const settingWords = t.media.settings;

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

const IMAGE_SIZE_PRESETS = ["1024x1024", "1344x768", "768x1344", "1536x1024", "1024x1536"] as const;
const ASPECT_RATIO_PRESETS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const;
const VIDEO_SIZE_PRESETS = ["16:9", "9:16", "1:1", "1280x704", "1344x768"] as const;
const GEMINI_VIDEO_SIZE_PRESETS = ["16:9", "9:16"] as const;
const VIDEO_DURATION_PRESETS = [4, 5, 6, 8] as const;
const GEMINI_VIDEO_DURATION_PRESETS = [4, 6, 8] as const;
const SOUND_DURATION_PRESETS = [10, 30, 60, 120, 180] as const;

export interface MediaStudioIntent {
  nonce: number;
  mode?: MediaGenerationMode;
  referenceMediaId?: string;
  selectedGenerationId?: string;
}

const metStudioIntents = new WeakSet<MediaStudioIntent>();

export interface MediaStudioProps {
  settings: MediaGenSettings;
  models: MediaModelsSnapshot | null;
  generations: MediaGeneration[];
  previews: Record<string, string>;
  workspaceId?: string;
  conversationId?: string;
  intent?: MediaStudioIntent | null;
  onOpenSettings: () => void;
  onPopOut?: () => void;
}

const mediaUrlOf = (id: string) => besideThePage(`media-library/${id}`).toString();
const thumbUrlOf = (id: string) => besideThePage(`media-library/${id}/thumbnail`).toString();

async function uploadReferenceFile(file: File): Promise<string> {
  const response = await fetch(besideThePage("media-library/reference"), {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  if (!response.ok) {
    let message = words.uploadFailed(response.status);
    try {
      const data = (await response.json()) as { error?: string; message?: string };
      if (typeof data.error === "string" && data.error.trim()) message = data.error;
      else if (typeof data.message === "string" && data.message.trim()) message = data.message;
    } catch {
      // Keep localized fallback.
    }
    throw new Error(message);
  }
  const payload = (await response.json()) as { refId: string };
  return payload.refId;
}

function useRevokedObjectUrl(url: string | null): void {
  useEffect(() => {
    if (!url || !url.startsWith("blob:")) return;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [url]);
}

function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) return words.unsupportedImage;
  if (file.size > MAX_IMAGE_BYTES) return words.fileTooLarge;
  return null;
}

function modelCapabilityPills(model: DiscoveredMediaModel): string[] {
  const caps = model.capabilities;
  const pills: string[] = [];
  if (caps.imageEdit) pills.push(settingWords.capabilities.edit);
  if (caps.imageTransparent) pills.push(settingWords.capabilities.transparent);
  if (caps.videoImageCond) pills.push(settingWords.capabilities.i2v);
  if (caps.videoKeyframes) pills.push(settingWords.capabilities.keyframes);
  if (caps.videoGuideAudio) pills.push(settingWords.capabilities.audio);
  const defaultSize = model.kinds.includes("video") ? caps.videoDefaultSize ?? caps.imageDefaultSize : caps.imageDefaultSize;
  if (defaultSize) pills.push(defaultSize);
  const stepsRange = model.kinds.includes("video") ? caps.videoRecommendedSteps ?? caps.imageRecommendedSteps : caps.imageRecommendedSteps;
  if (stepsRange) pills.push(words.recommendedSteps(stepsRange[0], stepsRange[1]));
  return pills;
}

interface ImageInputValue {
  mediaId: string | null;
  uploadId: string | null;
  previewUrl: string | null;
}

const EMPTY_IMAGE_INPUT: ImageInputValue = { mediaId: null, uploadId: null, previewUrl: null };

function ImageDropzone({
  label,
  value,
  galleryImages,
  onChange,
  onError,
  onUploadingChange,
}: {
  label: string;
  value: ImageInputValue;
  galleryImages: MediaGeneration[];
  onChange: (next: ImageInputValue) => void;
  onError: (message: string | null) => void;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadSeqRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const hasValue = Boolean(value.mediaId || value.uploadId || value.previewUrl);
  const previewSrc = value.previewUrl ?? (value.mediaId ? mediaUrlOf(value.mediaId) : null);

  const setBusy = (busy: boolean) => {
    setUploading(busy);
    onUploadingChange?.(busy);
  };

  useEffect(() => {
    return () => {
      uploadSeqRef.current += 1;
      onUploadingChange?.(false);
    };
  }, []);

  const acceptFile = async (file: File | undefined) => {
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      onError(problem);
      return;
    }
    const seq = ++uploadSeqRef.current;
    const previewUrl = URL.createObjectURL(file);
    onError(null);
    onChange({ mediaId: null, uploadId: null, previewUrl });
    setPickerOpen(false);
    setBusy(true);
    try {
      const uploadId = await uploadReferenceFile(file);
      if (uploadSeqRef.current !== seq) return;
      onChange({ mediaId: null, uploadId, previewUrl });
    } catch (error) {
      if (uploadSeqRef.current !== seq) return;
      onChange(EMPTY_IMAGE_INPUT);
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      if (uploadSeqRef.current === seq) setBusy(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void acceptFile(event.dataTransfer.files?.[0]);
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const file = [...event.clipboardData.items].find((item) => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
    if (!file) return;
    event.preventDefault();
    void acceptFile(file);
  };

  return (
    <div className="media-studio-ref">
      <div className="media-studio-ref-head">
        <span className="media-studio-label">{label}</span>
        {hasValue && (
          <button
            type="button"
            className="link media-studio-ref-clear"
            onClick={() => {
              uploadSeqRef.current += 1;
              setBusy(false);
              onChange(EMPTY_IMAGE_INPUT);
            }}
          >
            {words.clear}
          </button>
        )}
      </div>
      <div
        className={`media-studio-dropzone${dragging ? " dragging" : ""}${hasValue ? " has-image" : ""}${uploading ? " uploading" : ""}`}
        tabIndex={0}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onPaste={handlePaste}
      >
        {previewSrc ? (
          <img className="media-studio-ref-thumb" src={previewSrc} alt={label} />
        ) : (
          <span className="media-studio-drop-text">{words.dropHint}</span>
        )}
        <div className="media-studio-drop-actions">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            onChange={(event) => {
              void acceptFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button type="button" className="media-canvas-btn" disabled={uploading} onClick={() => inputRef.current?.click()}>
            {words.uploadFile}
          </button>
          <button type="button" className="media-canvas-btn" onClick={() => setPickerOpen((open) => !open)}>
            {words.pickFromGallery}
          </button>
        </div>
      </div>
      {pickerOpen && (
        <div className="media-studio-picker" role="listbox" aria-label={words.pickFromGallery}>
          {galleryImages.length === 0 ? (
            <p className="hint">{words.noGalleryImages}</p>
          ) : (
            <div className="media-studio-picker-grid">
              {galleryImages.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  className={`media-studio-picker-tile${value.mediaId === img.id ? " selected" : ""}`}
                  title={img.prompt}
                  onClick={() => {
                    uploadSeqRef.current += 1;
                    setBusy(false);
                    onError(null);
                    onChange({ mediaId: img.id, uploadId: null, previewUrl: null });
                    setPickerOpen(false);
                  }}
                >
                  <img src={mediaUrlOf(img.id)} alt={img.prompt} loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StageViewer({
  generation,
  livePreview,
  conversationId,
  workspaceId,
  onAnimate,
  onEdit,
  onReuse,
  onDeleted,
  canEditImage,
  canAnimateImage,
}: {
  generation: MediaGeneration;
  livePreview?: string;
  conversationId?: string;
  workspaceId?: string;
  onAnimate: (gen: MediaGeneration) => void;
  onEdit: (gen: MediaGeneration) => void;
  onReuse: (gen: MediaGeneration) => void;
  onDeleted: (id: string) => void;
  canEditImage: boolean;
  canAnimateImage: boolean;
}) {
  const mediaWords = t.canvas.media;
  const videoRef = useRef<HTMLVideoElement>(null);
  const downloadName = mediaDownloadName(generation);
  const mediaUrl = mediaUrlOf(generation.id);
  const thumbUrl = thumbUrlOf(generation.id);

  const [attachState, setAttachState] = useState<"idle" | "busy" | "done">("idle");
  const [actionError, setActionError] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [savePath, setSavePath] = useState(() => `generated/${downloadName}`);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [alreadyThere, setAlreadyThere] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

  useEffect(() => {
    setSavePath(`generated/${downloadName}`);
    setAlreadyThere(false);
    setSaveNotice(null);
    setActionError(null);
    setAttachState("idle");
    setCancelling(false);
    setDeleteArmed(false);
  }, [generation.id, downloadName]);

  useEffect(() => {
    if (attachState !== "done") return;
    const timer = setTimeout(() => setAttachState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [attachState]);

  useEffect(() => {
    if (!deleteArmed) return;
    const timer = setTimeout(() => setDeleteArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [deleteArmed]);

  const isActive = generation.state === "queued" || generation.state === "generating";
  const progressPercent = generation.progress === null ? null : Math.max(0, Math.min(100, Math.round(generation.progress)));
  const statusLabel =
    generation.progressText?.trim() ||
    (generation.state === "queued"
      ? mediaWords.queued
      : progressPercent !== null
        ? `${mediaWords.generating} ${progressPercent}%`
        : mediaWords.generating);

  const handleCancel = () => {
    if (cancelling) return;
    setCancelling(true);
    connection.send({ type: "media.cancel", requestId: randomId(), id: generation.id });
  };

  const handleAttach = async () => {
    if (!conversationId || attachState === "busy") return;
    setAttachState("busy");
    setActionError(null);
    try {
      let file: File;
      if (generation.kind === "video") {
        if (!videoRef.current) throw new Error(mediaWords.videoNotReady);
        file = await extractVideoFrame(videoRef.current, generation.hasThumbnail ? thumbUrl : undefined);
      } else {
        const response = await fetch(mediaUrl);
        if (!response.ok) throw new Error(mediaWords.loadImageFailed(response.status));
        const blob = await response.blob();
        file = new File([blob], downloadName, { type: blob.type || generation.mimeType || "image/png" });
      }
      await attachImagesToComposer(conversationId, [file]);
      setAttachState("done");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      setAttachState("idle");
    }
  };

  const performSave = (replace: boolean) => {
    if (!workspaceId || saving) return;
    const trimmed = savePath.trim();
    if (!trimmed) return;
    setSaving(true);
    setActionError(null);
    setSaveNotice(null);
    const requestId = randomId();

    const finish = (unsubscribe: () => void) => {
      unsubscribe();
      clearTimeout(timer);
      setSaving(false);
    };

    const unsubscribe = connection.onMessage((message) => {
      if (message.type === "media.saved" && message.requestId === requestId) {
        finish(unsubscribe);
        setAlreadyThere(false);
        setSaveNotice(mediaWords.saved(message.path));
        setSaveOpen(false);
        return;
      }
      if (message.type === "error" && message.requestId === requestId) {
        finish(unsubscribe);
        if (message.problem?.code === "save-already-there") {
          setAlreadyThere(true);
          setActionError(mediaWords.fileExistsReplace);
        } else {
          setAlreadyThere(false);
          setActionError(hostErrorText(message));
        }
      }
    });

    const timer = setTimeout(() => {
      finish(unsubscribe);
      setActionError(mediaWords.saveTimeout);
    }, 15_000);

    connection.send({
      type: "media.saveToWorkspace",
      requestId,
      id: generation.id,
      workspaceId,
      conversationId,
      relativePath: trimmed,
      replace,
    });
  };

  const handleSaveSubmit = (event: FormEvent) => {
    event.preventDefault();
    performSave(alreadyThere);
  };

  const handleDelete = () => {
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    connection.send({ type: "media.delete", requestId: randomId(), id: generation.id });
    onDeleted(generation.id);
  };

  const chips: string[] = [generation.model];
  if (generation.size) chips.push(generation.size);
  else if (generation.aspectRatio) chips.push(generation.aspectRatio);
  if (generation.kind !== "image" && generation.seconds !== null) {
    chips.push(generation.seconds === "auto" ? words.auto : words.seconds(generation.seconds));
  }
  if (generation.steps !== null) chips.push(`${words.steps} ${generation.steps}`);
  if (generation.seed !== null) chips.push(`${words.seed} ${generation.seed}`);

  return (
    <div className="media-studio-stage-card" data-media-generation-id={generation.id} data-media-state={generation.state}>
      <div className="media-canvas-stage">
        {isActive && (
          <div className="media-canvas-pending">
            {livePreview && <img className="media-canvas-live-preview" src={livePreview} alt={mediaWords.livePreviewAlt} />}
            <div className="media-canvas-progress-card">
              <div className="media-canvas-progress-track" role="progressbar" aria-valuenow={progressPercent ?? undefined} aria-valuemin={0} aria-valuemax={100}>
                <div
                  className={progressPercent !== null ? "media-canvas-progress-fill" : "media-canvas-progress-fill indeterminate"}
                  style={progressPercent !== null ? { width: `${progressPercent}%` } : undefined}
                />
              </div>
              <div className="media-canvas-progress-row">
                <span className="media-canvas-status-text">{statusLabel}</span>
                <button type="button" className="media-canvas-btn" onClick={handleCancel} disabled={cancelling}>
                  {mediaWords.cancel}
                </button>
              </div>
            </div>
          </div>
        )}

        {generation.state === "ready" && generation.kind === "image" && (
          <img className="media-canvas-image" src={mediaUrl} alt={generation.prompt} />
        )}

        {generation.state === "ready" && generation.kind === "video" && (
          <video
            ref={videoRef}
            className="media-canvas-video"
            controls
            preload="metadata"
            poster={generation.hasThumbnail ? thumbUrl : undefined}
            src={mediaUrl}
          />
        )}

        {generation.state === "ready" && generation.kind === "audio" && (
          <audio className="media-canvas-audio" controls preload="metadata" src={mediaUrl} />
        )}

        {(generation.state === "failed" || generation.state === "cancelled") && (
          <div className={`media-canvas-banner ${generation.state}`} role="alert">
            <strong>{generation.state === "failed" ? mediaWords.failed : mediaWords.cancelled}</strong>
            {generation.error && <p>{generation.error}</p>}
          </div>
        )}
      </div>

      <div className="media-canvas-details">
        {generation.prompt && <p className="media-canvas-prompt">{generation.prompt}</p>}
        {generation.lyrics && <p className="media-canvas-lyrics">{generation.lyrics}</p>}
        <div className="media-canvas-chips">
          {chips.map((chip) => (
            <span key={chip} className="media-canvas-chip">
              {chip}
            </span>
          ))}
          {generation.savedPaths.map((savedPath) => (
            <span key={savedPath} className="media-canvas-chip saved" title={savedPath}>
              {mediaWords.savedLabel}: {savedPath}
            </span>
          ))}
        </div>

        {generation.state === "ready" && generation.error && (
          <div className="media-canvas-notice error" role="alert">
            {generation.error}
          </div>
        )}
        {saveNotice && (
          <div className="media-canvas-notice ok" role="status">
            {saveNotice}
          </div>
        )}
        {actionError && (
          <div className="media-canvas-notice error" role="alert">
            <span>{actionError}</span>
            {alreadyThere && (
              <button type="button" className="media-canvas-btn primary" onClick={() => performSave(true)} disabled={saving}>
                {mediaWords.replace}
              </button>
            )}
          </div>
        )}

        <div className="media-canvas-actions">
          {generation.state === "ready" && conversationId && generation.kind !== "audio" && (
            <button type="button" className="media-canvas-btn primary" onClick={() => void handleAttach()} disabled={attachState === "busy"}>
              {attachState === "busy" ? mediaWords.attaching : attachState === "done" ? mediaWords.attached : mediaWords.attachToChat}
            </button>
          )}
          {generation.state === "ready" && generation.kind === "image" && (
            <>
              {canAnimateImage && (
                <button type="button" className="media-canvas-btn" onClick={() => onAnimate(generation)}>
                  {mediaWords.animateToVideo}
                </button>
              )}
              {canEditImage && (
                <button type="button" className="media-canvas-btn" onClick={() => onEdit(generation)}>
                  {mediaWords.editImage}
                </button>
              )}
            </>
          )}
          {generation.state === "ready" && workspaceId && (
            <button
              type="button"
              className="media-canvas-btn"
              onClick={() => {
                setSaveOpen((open) => !open);
                setAlreadyThere(false);
                setActionError(null);
              }}
            >
              {mediaWords.saveToWorkspace}
            </button>
          )}
          <button type="button" className="media-canvas-btn" onClick={() => onReuse(generation)}>
            {words.reuseSettings}
          </button>
          {generation.state === "ready" && (
            <a className="media-canvas-btn" href={mediaUrl} download={downloadName}>
              {mediaWords.download}
            </a>
          )}
          <button
            type="button"
            className={`media-canvas-btn${deleteArmed ? " danger" : ""}`}
            onClick={handleDelete}
          >
            {deleteArmed ? words.deleteArmed : words.delete}
          </button>
        </div>

        {saveOpen && generation.state === "ready" && workspaceId && (
          <form className="media-canvas-save-form" onSubmit={handleSaveSubmit}>
            <input
              type="text"
              className="media-canvas-save-input"
              value={savePath}
              placeholder={mediaWords.pathPlaceholder}
              spellCheck={false}
              onChange={(event) => {
                setSavePath(event.target.value);
                setAlreadyThere(false);
                setActionError(null);
              }}
            />
            <button type="submit" className="media-canvas-btn primary" disabled={saving || !savePath.trim()}>
              {saving ? mediaWords.saving : alreadyThere ? mediaWords.replace : mediaWords.save}
            </button>
            <button type="button" className="media-canvas-btn" onClick={() => setSaveOpen(false)}>
              {mediaWords.cancel}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/**
 * Direct Media Studio UI for generating, editing, animating, and browsing images, video and sound.
 * Mounted inside the canvas `"media"` tab, the main pane (when no conversation is open), or `#/media`.
 */
export function MediaStudio({
  settings,
  models,
  generations,
  previews,
  workspaceId,
  conversationId,
  intent,
  onOpenSettings,
  onPopOut,
}: MediaStudioProps) {
  const configured = isMediaGenConfigured(settings);
  const imageAvailable = isMediaProviderConfigured(settings.server);
  const audioAvailable = activeMediaEndpointSource(settings, "audio") !== null;
  const [mode, setMode] = useState<MediaGenerationMode>(() => (imageAvailable ? "generate" : "t2v"));
  const kind = mediaKindOfMode(mode);

  const [modelValue, setModelValue] = useState("");
  const [customModelMode, setCustomModelMode] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [reference, setReference] = useState<ImageInputValue>(EMPTY_IMAGE_INPUT);
  const [showRefInTextMode, setShowRefInTextMode] = useState(false);
  const [lastFrame, setLastFrame] = useState<ImageInputValue>(EMPTY_IMAGE_INPUT);
  const [mask, setMask] = useState<ImageInputValue>(EMPTY_IMAGE_INPUT);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [uploadingLastFrame, setUploadingLastFrame] = useState(false);
  const [uploadingMask, setUploadingMask] = useState(false);
  const anyRefUploading = uploadingRef || uploadingLastFrame || uploadingMask;

  useRevokedObjectUrl(reference.previewUrl);
  useRevokedObjectUrl(lastFrame.previewUrl);
  useRevokedObjectUrl(mask.previewUrl);

  const [paramsOpen, setParamsOpen] = useState(false);
  const [size, setSize] = useState("");
  const [customSizeMode, setCustomSizeMode] = useState(false);
  const [aspectRatio, setAspectRatio] = useState("");
  const [duration, setDuration] = useState("");
  const [customDurationMode, setCustomDurationMode] = useState(false);
  const [steps, setSteps] = useState("");
  const [guidance, setGuidance] = useState("");
  const [seed, setSeed] = useState("");
  const [background, setBackground] = useState<"auto" | "transparent" | "opaque">("auto");
  const [outputFormat, setOutputFormat] = useState<"png" | "webp" | "jpeg">("png");
  const [decoder, setDecoder] = useState<"default" | "vae" | "diffusion">("default");
  const [latentUpscale, setLatentUpscale] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | MediaKind>("all");
  const [search, setSearch] = useState("");

  const promptRef = useRef<HTMLTextAreaElement>(null);

  // Fetch initial gallery list when mounted and on reconnect.
  useEffect(() => {
    const requestList = () => {
      if (connection.status === "open") {
        connection.send({ type: "media.list", requestId: randomId(), limit: 100 });
      }
    };
    requestList();
    return connection.onStatus((status) => {
      if (status === "open") requestList();
    });
  }, []);

  // Apply one-shot handoff intents (from Canvas items, slash commands, palette).
  useEffect(() => {
    if (!intent || metStudioIntents.has(intent)) return;
    metStudioIntents.add(intent);
    if (intent.mode) {
      switchMode(intent.mode);
      setComposerError(null);
    }
    if (intent.referenceMediaId) {
      const nextMode = intent.mode ?? mode;
      setReference({ mediaId: intent.referenceMediaId, uploadId: null, previewUrl: null });
      setLastFrame(EMPTY_IMAGE_INPUT);
      setMask(EMPTY_IMAGE_INPUT);
      setShowRefInTextMode(nextMode === "generate" || nextMode === "t2v");
      setTimeout(() => promptRef.current?.focus(), 0);
    }
    if (intent.selectedGenerationId) {
      setSelectedId(intent.selectedGenerationId);
    }
  }, [intent, mode]);

  const sourceModelsForKind = useMemo(() => modelsForMediaKind(settings, models, kind), [settings, models, kind]);
  const modelsForKind = useMemo(() => {
    if (mode === "edit") return sourceModelsForKind.filter((model) => model.capabilities.imageEdit !== false);
    if (mode === "i2v") return sourceModelsForKind.filter((model) => model.capabilities.videoImageCond !== false);
    return sourceModelsForKind;
  }, [mode, sourceModelsForKind]);
  const editTabDisabled = !(kind === "image" && customModelMode) && !mediaImageEditAvailable(settings, models);
  const i2vTabDisabled = !(kind === "video" && customModelMode) && !mediaImageToVideoAvailable(settings, models);

  useEffect(() => {
    if (!customModelMode && modelValue.trim() !== "" && !modelsForKind.some((model) => model.id === modelValue)) {
      setModelValue("");
    }
  }, [customModelMode, modelValue, modelsForKind]);

  useEffect(() => {
    if (!imageAvailable && kind === "image") {
      switchMode("t2v");
    } else if (!audioAvailable && kind === "audio") {
      switchMode(imageAvailable ? "generate" : "t2v");
    } else if (mode === "edit" && editTabDisabled) {
      switchMode("generate");
    } else if (mode === "i2v" && i2vTabDisabled) {
      switchMode("t2v");
    }
  }, [imageAvailable, audioAvailable, kind, mode, editTabDisabled, i2vTabDisabled]);

  const configuredDefaultModel = defaultMediaModel(settings, kind);
  const needsReference = mode === "edit" || mode === "i2v";
  const activeModelObj = useMemo(() => {
    const requested = modelValue.trim();
    if (requested) return sourceModelsForKind.find((model) => model.id === requested) ?? null;
    const defaultModel = configuredDefaultModel ? sourceModelsForKind.find((model) => model.id === configuredDefaultModel) : undefined;
    if (needsReference) {
      if (configuredDefaultModel) {
        if (!defaultModel) return null;
        if (modelsForKind.some((model) => model.id === configuredDefaultModel)) return defaultModel;
      }
      return modelsForKind[0] ?? defaultModel ?? sourceModelsForKind[0] ?? null;
    }
    if (configuredDefaultModel) return modelsForKind.find((model) => model.id === configuredDefaultModel) ?? null;
    return modelsForKind[0] ?? null;
  }, [modelsForKind, sourceModelsForKind, modelValue, configuredDefaultModel, needsReference]);

  const effectiveProvider =
    activeModelObj?.provider ??
    (kind === "video" && isMediaProviderConfigured(settings.videoServer)
      ? settings.videoServer!.provider
      : settings.server?.provider ?? "openai");
  const showSteps = effectiveProvider === "openai";
  const showGuidance = effectiveProvider === "openai";
  const showOutputFormat = kind === "image" && effectiveProvider === "openai";
  const showSeed = effectiveProvider === "openai" || (kind === "image" && activeModelObj?.geminiMethod !== "interactions");
  const showNegativePrompt =
    kind === "video" ||
    (kind === "image" &&
      (effectiveProvider === "openai" ? activeModelObj?.capabilities.imageNegativePrompt !== false : Boolean(activeModelObj?.capabilities.imageNegativePrompt)));
  const canAddReferenceInTextMode =
    mode === "generate"
      ? activeModelObj?.capabilities.imageEdit !== false
      : mode === "t2v"
        ? activeModelObj?.capabilities.videoImageCond !== false
        : false;

  const galleryImages = useMemo(
    () => generations.filter((gen) => gen.kind === "image" && gen.state === "ready"),
    [generations],
  );

  const filteredGenerations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return generations.filter((gen) => {
      if (filter !== "all" && gen.kind !== filter) return false;
      if (q && !gen.prompt.toLowerCase().includes(q) && !gen.model.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [generations, filter, search]);

  const selectedGeneration = useMemo(
    () => (selectedId ? generations.find((gen) => gen.id === selectedId) : undefined) ?? generations[0] ?? null,
    [generations, selectedId],
  );

  const showReferenceZone = mode === "edit" || mode === "i2v" || (showRefInTextMode && canAddReferenceInTextMode);
  const showLastFrame = mode === "i2v" && Boolean(activeModelObj?.capabilities.videoKeyframes);
  const showMask = mode === "edit" && Boolean(activeModelObj?.capabilities.imageEditMask);
  const showBackground = kind === "image" && (Boolean(activeModelObj?.capabilities.imageTransparent) || effectiveProvider === "openai");
  const showDecoder = kind === "video" && effectiveProvider === "openai";
  const maxLatentUpscale = activeModelObj?.capabilities.videoLatentUpscaleMax;

  const refreshModels = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setComposerError(null);
    try {
      const snapshot = await connection.sendAndAwait<MediaModelsSnapshot>(
        (requestId) => ({ type: "media.models.discover", requestId }),
        (message, requestId) => {
          if (message.type === "media.models" && message.requestId === requestId) return message.models;
          if (message.type === "error" && message.requestId === requestId && message.problem) {
            throw new Error(problemText(message.problem, t.problems));
          }
          return undefined;
        },
      );
      if (snapshot.error) setComposerError(snapshot.error);
    } catch (error) {
      setComposerError(error instanceof Error ? error.message : String(error));
    } finally {
      setRefreshing(false);
    }
  };

  const switchMode = (next: MediaGenerationMode) => {
    if (next === mode) return;
    if (next === "generate" || next === "t2v") setShowRefInTextMode(false);
    const prevKind = mediaKindOfMode(mode);
    const nextKind = mediaKindOfMode(next);
    setMode(next);
    setComposerError(null);
    if (prevKind !== nextKind) {
      setModelValue("");
      setCustomModelMode(false);
      setSize("");
      setCustomSizeMode(false);
      setAspectRatio("");
      setBackground("auto");
      setDuration("");
      setCustomDurationMode(false);
    }
  };

  const generate = () => {
    if (submitting || anyRefUploading) return;
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      setComposerError(words.needsPrompt);
      promptRef.current?.focus();
      return;
    }
    if ((mode === "edit" || mode === "i2v") && !reference.mediaId && !reference.uploadId) {
      setComposerError(words.needsReference);
      return;
    }
    if (kind === "audio" && !lyrics.trim()) {
      setComposerError(words.needsLyrics);
      return;
    }

    const input: MediaGenerateInput = {
      kind,
      mode,
      prompt: trimmedPrompt,
      caller: "studio",
      resume: false,
      ...(workspaceId ? { workspaceId } : {}),
      ...(conversationId ? { conversationId } : {}),
    };

    if (modelValue.trim()) input.model = modelValue.trim();
    if (kind === "image") {
      if (effectiveProvider === "gemini") {
        if (aspectRatio) input.aspectRatio = aspectRatio;
        if (size.trim()) input.size = size.trim();
      } else {
        if (size.trim()) input.size = size.trim();
      }
      if (showBackground && background !== "auto") input.background = background;
      if (showOutputFormat && outputFormat !== "png") input.outputFormat = outputFormat;
    } else if (kind === "audio") {
      input.lyrics = lyrics.trim();
      const secs = Number(duration);
      if (duration.trim() !== "" && Number.isFinite(secs) && secs > 0) input.seconds = secs;
    } else {
      if (size.trim()) {
        if (/^\d+:\d+$/.test(size.trim())) input.aspectRatio = size.trim();
        else input.size = size.trim();
      }
      if (duration === "auto") input.seconds = "auto";
      else if (duration.trim() !== "") {
        const secs = Number(duration);
        if (Number.isFinite(secs) && secs > 0) input.seconds = secs;
      }
      if (showDecoder && decoder !== "default") input.decoder = decoder;
      if (maxLatentUpscale && latentUpscale.trim() !== "") {
        const factor = Number(latentUpscale);
        if (Number.isFinite(factor) && factor > 0) input.latentUpscale = factor;
      }
    }

    if (showSteps && steps.trim() !== "") {
      const n = Number(steps);
      if (Number.isInteger(n) && n > 0) input.steps = n;
    }
    if (showGuidance && guidance.trim() !== "") {
      const n = Number(guidance);
      if (Number.isFinite(n) && n >= 0) input.guidanceScale = n;
    }
    if (showSeed && seed.trim() !== "") {
      const n = Number(seed);
      if (Number.isInteger(n)) input.seed = n;
    }
    if (showNegativePrompt && negativePrompt.trim()) input.negativePrompt = negativePrompt.trim();

    if (showReferenceZone) {
      if (reference.mediaId) input.referenceMediaId = reference.mediaId;
      else if (reference.uploadId) input.referenceUploadId = reference.uploadId;
    }

    if (showLastFrame) {
      if (lastFrame.mediaId) input.lastFrameMediaId = lastFrame.mediaId;
      else if (lastFrame.uploadId) input.lastFrameUploadId = lastFrame.uploadId;
    }
    if (showMask) {
      if (mask.mediaId) input.maskMediaId = mask.mediaId;
      else if (mask.uploadId) input.maskUploadId = mask.uploadId;
    }

    setSubmitting(true);
    setComposerError(null);
    const requestId = randomId();

    const finish = (unsubscribe: () => void) => {
      unsubscribe();
      clearTimeout(timer);
      setSubmitting(false);
    };

    const unsubscribe = connection.onMessage((message) => {
      if (message.type === "media.update" && message.requestId === requestId) {
        finish(unsubscribe);
        setSelectedId(message.generation.id);
        return;
      }
      if (message.type === "error" && message.requestId === requestId) {
        finish(unsubscribe);
        setComposerError(hostErrorText(message));
      }
    });

    const timer = setTimeout(() => {
      finish(unsubscribe);
      setComposerError(words.startTimeout);
    }, 30_000);

    connection.send({ type: "media.generate", requestId, input });
  };

  const handlePromptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    generate();
  };

  const handleReuse = (gen: MediaGeneration) => {
    const nextMode: MediaGenerationMode = gen.kind === "image" && !imageAvailable ? "t2v" : gen.mode;
    const sameKind = mediaKindOfMode(nextMode) === gen.kind;
    setMode(nextMode);
    setPrompt(gen.prompt);
    setLyrics(gen.lyrics ?? "");
    setNegativePrompt(gen.negativePrompt ?? "");
    setLastFrame(EMPTY_IMAGE_INPUT);
    setMask(EMPTY_IMAGE_INPUT);
    if (sameKind) {
      const discovered = modelsForMediaKind(settings, models, gen.kind).find((model) => model.id === gen.model);
      const capable =
        discovered !== undefined &&
        (nextMode === "edit"
          ? discovered.capabilities.imageEdit !== false
          : nextMode === "i2v"
            ? discovered.capabilities.videoImageCond !== false
            : true);
      const source = activeMediaEndpointSource(settings, gen.kind);
      const activeProvider = source === "video" ? settings.videoServer?.provider : source === "shared" ? settings.server?.provider : null;
      if (discovered !== undefined) {
        setModelValue(capable ? gen.model : "");
        setCustomModelMode(false);
      } else if (gen.model !== "" && activeProvider === gen.provider) {
        setModelValue(gen.model);
        setCustomModelMode(true);
      } else {
        setModelValue("");
        setCustomModelMode(false);
      }
    } else {
      setModelValue("");
      setCustomModelMode(false);
      setAspectRatio("");
      setSize("");
      setCustomSizeMode(false);
      setBackground("auto");
    }
    if (sameKind && gen.kind === "image") {
      if (gen.aspectRatio) setAspectRatio(gen.aspectRatio);
      if (gen.size) {
        setSize(gen.size);
        setCustomSizeMode(!(IMAGE_SIZE_PRESETS as readonly string[]).includes(gen.size));
      } else {
        setSize("");
        setCustomSizeMode(false);
      }
      setBackground(gen.background ?? "auto");
    } else if (sameKind && gen.kind === "audio") {
      setDuration(typeof gen.seconds === "number" ? String(gen.seconds) : "");
      setCustomDurationMode(typeof gen.seconds === "number" && !(SOUND_DURATION_PRESETS as readonly number[]).includes(gen.seconds));
    } else if (sameKind) {
      const targetSize = gen.size ?? gen.aspectRatio ?? "";
      setSize(targetSize);
      setCustomSizeMode(Boolean(targetSize) && !(VIDEO_SIZE_PRESETS as readonly string[]).includes(targetSize));
      if (gen.seconds === "auto") {
        setDuration("auto");
        setCustomDurationMode(false);
      } else if (gen.seconds !== null) {
        setDuration(String(gen.seconds));
        setCustomDurationMode(!(VIDEO_DURATION_PRESETS as readonly number[]).includes(gen.seconds));
      } else {
        setDuration("");
        setCustomDurationMode(false);
      }
      setDecoder(gen.decoder === "vae" || gen.decoder === "diffusion" ? gen.decoder : "default");
      setLatentUpscale(gen.latentUpscale !== null ? String(gen.latentUpscale) : "");
    }
    setSteps(gen.steps !== null ? String(gen.steps) : "");
    setGuidance(gen.guidanceScale !== null ? String(gen.guidanceScale) : "");
    setSeed(gen.seed !== null ? String(gen.seed) : "");
    if (gen.sourceMediaId) {
      setReference({ mediaId: gen.sourceMediaId, uploadId: null, previewUrl: null });
      setShowRefInTextMode(nextMode === "generate" || nextMode === "t2v");
    } else {
      setReference(EMPTY_IMAGE_INPUT);
      setShowRefInTextMode(false);
    }
    promptRef.current?.focus();
  };

  if (!configured) {
    return (
      <div className="media-studio media-studio-unconfigured">
        <div className="media-studio-empty-card">
          <div className="media-studio-empty-icon" aria-hidden="true">✦</div>
          <h3>{words.unconfiguredTitle}</h3>
          <p>{words.unconfiguredBody}</p>
          <p className="hint">{words.unconfiguredZeroContext}</p>
          <button type="button" className="media-canvas-btn primary" onClick={onOpenSettings}>
            {words.openSettings}
          </button>
        </div>
      </div>
    );
  }

  const activeVideoSizePresets = effectiveProvider === "gemini" ? GEMINI_VIDEO_SIZE_PRESETS : VIDEO_SIZE_PRESETS;
  const activeDurationPresets =
    kind === "audio" ? SOUND_DURATION_PRESETS : effectiveProvider === "gemini" ? GEMINI_VIDEO_DURATION_PRESETS : VIDEO_DURATION_PRESETS;
  const galleryFilters: ("all" | MediaKind)[] =
    audioAvailable || generations.some((gen) => gen.kind === "audio") ? ["all", "image", "video", "audio"] : ["all", "image", "video"];
  const selectModelValue = customModelMode ? "__custom__" : modelValue;
  const selectSizeValue = customSizeMode ? "__custom__" : size;
  const selectDurationValue = customDurationMode ? "__custom__" : duration;
  const modelPills = activeModelObj ? modelCapabilityPills(activeModelObj) : [];

  return (
    <div className="media-studio">
      <div className="media-studio-header">
        <div className="media-studio-modes" role="tablist" aria-label={words.modeGroup}>
          <div className="media-studio-mode-group" role="group" aria-label={words.imageGroup}>
            {(["generate", "edit"] as const).map((each) => (
              <button
                key={each}
                type="button"
                role="tab"
                aria-selected={mode === each}
                className={mode === each ? "active" : undefined}
                disabled={!imageAvailable || (each === "edit" && editTabDisabled)}
                onClick={() => switchMode(each)}
              >
                {words.modes[each]}
              </button>
            ))}
          </div>
          <div className="media-studio-mode-group" role="group" aria-label={words.videoGroup}>
            {(["t2v", "i2v"] as const).map((each) => (
              <button
                key={each}
                type="button"
                role="tab"
                aria-selected={mode === each}
                className={mode === each ? "active" : undefined}
                disabled={each === "i2v" && i2vTabDisabled}
                onClick={() => switchMode(each)}
              >
                {words.modes[each]}
              </button>
            ))}
          </div>
          {audioAvailable && (
            <div className="media-studio-mode-group" role="group" aria-label={words.soundGroup}>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "t2a"}
                className={mode === "t2a" ? "active" : undefined}
                onClick={() => switchMode("t2a")}
              >
                {words.modes.t2a}
              </button>
            </div>
          )}
        </div>
        <div className="media-studio-header-actions">
          <button type="button" className="media-canvas-btn" disabled={refreshing} onClick={() => void refreshModels()}>
            {refreshing ? words.refreshing : words.refresh}
          </button>
          <button type="button" className="media-canvas-btn" title={words.settingsHint} aria-label={words.settingsHint} onClick={onOpenSettings}>
            ⚙
          </button>
          {onPopOut && (
            <button type="button" className="media-canvas-btn" title={words.popOut} aria-label={words.popOut} onClick={onPopOut}>
              ↗
            </button>
          )}
        </div>
      </div>

      <div className="media-studio-composer">
        <div className="media-studio-model-row">
          <label className="media-studio-inline-field">
            <span className="media-studio-label">{words.model}</span>
            <select
              value={selectModelValue}
              onChange={(event) => {
                const next = event.target.value;
                if (next === "__custom__") {
                  setCustomModelMode(true);
                  setModelValue("");
                } else {
                  setCustomModelMode(false);
                  setModelValue(next);
                }
              }}
            >
              <option value="">{words.autoModel}</option>
              {modelsForKind.map((model) => (
                <option key={`${model.source}:${model.id}`} value={model.id}>
                  {model.label && model.label !== model.id ? `${model.label} (${model.id})` : model.id}
                </option>
              ))}
              <option value="__custom__">{words.customModel}</option>
            </select>
          </label>
          {customModelMode && (
            <input
              type="text"
              className="media-studio-custom-input"
              value={modelValue}
              placeholder={words.customModelPlaceholder}
              spellCheck={false}
              onChange={(event) => setModelValue(event.target.value)}
            />
          )}
          {modelPills.length > 0 && (
            <div className="media-settings-pills">
              {modelPills.map((pill) => (
                <span key={pill} className="media-pill">
                  {pill}
                </span>
              ))}
            </div>
          )}
        </div>

        {kind !== "image" && modelsForKind.length === 0 && (
          <div className="media-settings-hint-box media-studio-video-hint">
            <span>{kind === "audio" ? words.noSoundModelHint : words.noVideoModelHint}</span>{" "}
            <button type="button" className="link" onClick={onOpenSettings}>
              {words.openSettings}
            </button>
          </div>
        )}

        <div className="media-studio-prompt-box">
          <textarea
            ref={promptRef}
            className="media-studio-prompt"
            rows={3}
            value={prompt}
            placeholder={words.promptPlaceholder[mode]}
            onChange={(event) => {
              setPrompt(event.target.value);
              if (composerError) setComposerError(null);
            }}
            onKeyDown={handlePromptKeyDown}
          />
          {kind === "audio" && (
            <textarea
              className="media-studio-prompt media-studio-lyrics"
              rows={6}
              value={lyrics}
              aria-label={words.lyrics}
              placeholder={words.lyricsPlaceholder}
              onChange={(event) => {
                setLyrics(event.target.value);
                if (composerError) setComposerError(null);
              }}
              onKeyDown={handlePromptKeyDown}
            />
          )}
          <div className="media-studio-prompt-footer">
            <div className="media-studio-prompt-toggles">
              {(mode === "generate" || mode === "t2v") && canAddReferenceInTextMode && (
                <button type="button" className="link" onClick={() => setShowRefInTextMode((open) => !open)}>
                  {showRefInTextMode ? words.hideReference : words.addReference}
                </button>
              )}
              <button type="button" className="link" onClick={() => setParamsOpen((open) => !open)} aria-expanded={paramsOpen}>
                {paramsOpen ? "▾" : "▸"} {words.parameters}
              </button>
            </div>
            <div className="media-studio-submit-row">
              <span className="hint">{words.promptHint(isMac ? "⌘" : "Ctrl+")}</span>
              <button type="button" className="media-canvas-btn primary" disabled={submitting || anyRefUploading} onClick={generate}>
                {submitting ? words.generating : words.generate}
              </button>
            </div>
          </div>
        </div>

        {showReferenceZone && (
          <div className="media-studio-refs">
            <ImageDropzone
              label={mode === "i2v" ? words.startingFrame : words.referenceImage}
              value={reference}
              galleryImages={galleryImages}
              onChange={setReference}
              onError={setComposerError}
              onUploadingChange={setUploadingRef}
            />
            {showLastFrame && (
              <ImageDropzone
                label={words.lastFrame}
                value={lastFrame}
                galleryImages={galleryImages}
                onChange={setLastFrame}
                onError={setComposerError}
                onUploadingChange={setUploadingLastFrame}
              />
            )}
            {showMask && (
              <ImageDropzone
                label={words.maskImage}
                value={mask}
                galleryImages={galleryImages}
                onChange={setMask}
                onError={setComposerError}
                onUploadingChange={setUploadingMask}
              />
            )}
          </div>
        )}

        {paramsOpen && (
          <div className="media-studio-params">
            {kind === "image" && effectiveProvider === "gemini" && (
              <label className="media-studio-param">
                <span>{words.aspectRatio}</span>
                <select value={aspectRatio} onChange={(event) => setAspectRatio(event.target.value)}>
                  <option value="">{words.auto}</option>
                  {ASPECT_RATIO_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind !== "audio" && (
              <label className="media-studio-param">
                <span>{words.size}</span>
                <select
                  value={selectSizeValue}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (next === "__custom__") {
                      setCustomSizeMode(true);
                      setSize("");
                    } else {
                      setCustomSizeMode(false);
                      setSize(next);
                    }
                  }}
                >
                  <option value="">{words.auto}</option>
                  {(kind === "video" ? activeVideoSizePresets : IMAGE_SIZE_PRESETS).map((preset) => (
                    <option key={preset} value={preset}>
                      {preset}
                    </option>
                  ))}
                  <option value="__custom__">{words.custom}</option>
                </select>
                {customSizeMode && (
                  <input
                    type="text"
                    value={size}
                    placeholder={words.customSizePlaceholder}
                    spellCheck={false}
                    onChange={(event) => setSize(event.target.value)}
                  />
                )}
              </label>
            )}

            {kind !== "image" && (
              <label className="media-studio-param">
                <span>{words.duration}</span>
                <select
                  value={selectDurationValue}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (next === "__custom__") {
                      setCustomDurationMode(true);
                      setDuration("");
                    } else {
                      setCustomDurationMode(false);
                      setDuration(next);
                    }
                  }}
                >
                  <option value="">{words.auto}</option>
                  {activeDurationPresets.map((secs) => (
                    <option key={secs} value={String(secs)}>
                      {words.seconds(secs)}
                    </option>
                  ))}
                  <option value="__custom__">{words.custom}</option>
                </select>
                {customDurationMode && (
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={duration}
                    placeholder={words.customDurationPlaceholder}
                    onChange={(event) => setDuration(event.target.value)}
                  />
                )}
              </label>
            )}

            {showSteps && (
              <label className="media-studio-param">
                <span>{words.steps}</span>
                <input type="number" min="1" step="1" value={steps} placeholder={words.auto} onChange={(event) => setSteps(event.target.value)} />
              </label>
            )}
            {showGuidance && (
              <label className="media-studio-param">
                <span>{words.guidance}</span>
                <input type="number" min="0" step="0.5" value={guidance} placeholder={words.auto} onChange={(event) => setGuidance(event.target.value)} />
              </label>
            )}
            {showSeed && (
              <label className="media-studio-param">
                <span>{words.seed}</span>
                <input type="number" step="1" value={seed} placeholder={words.seedPlaceholder} onChange={(event) => setSeed(event.target.value)} />
              </label>
            )}

            {showBackground && (
              <label className="media-studio-param">
                <span>{words.background}</span>
                <select value={background} onChange={(event) => setBackground(event.target.value as "auto" | "transparent" | "opaque")}>
                  <option value="auto">{words.backgrounds.auto}</option>
                  <option value="transparent">{words.backgrounds.transparent}</option>
                  <option value="opaque">{words.backgrounds.opaque}</option>
                </select>
              </label>
            )}

            {showOutputFormat && (
              <label className="media-studio-param">
                <span>{words.outputFormat}</span>
                <select value={outputFormat} onChange={(event) => setOutputFormat(event.target.value as "png" | "webp" | "jpeg")}>
                  <option value="png">PNG</option>
                  <option value="webp">WebP</option>
                  <option value="jpeg">JPEG</option>
                </select>
              </label>
            )}

            {showDecoder && (
              <label className="media-studio-param">
                <span>{words.decoder}</span>
                <select value={decoder} onChange={(event) => setDecoder(event.target.value as "default" | "vae" | "diffusion")}>
                  <option value="default">{words.decoders.default}</option>
                  <option value="vae">{words.decoders.vae}</option>
                  <option value="diffusion">{words.decoders.diffusion}</option>
                </select>
              </label>
            )}

            {maxLatentUpscale !== undefined && (
              <label className="media-studio-param">
                <span>{words.latentUpscale}</span>
                <input
                  type="number"
                  min="1"
                  max={maxLatentUpscale}
                  step="0.25"
                  value={latentUpscale}
                  placeholder={`1–${maxLatentUpscale}`}
                  onChange={(event) => setLatentUpscale(event.target.value)}
                />
              </label>
            )}

            {showNegativePrompt && (
              <label className="media-studio-param media-studio-param-wide">
                <span>{words.negativePrompt}</span>
                <input
                  type="text"
                  value={negativePrompt}
                  placeholder={words.negativePromptPlaceholder}
                  onChange={(event) => setNegativePrompt(event.target.value)}
                />
              </label>
            )}
          </div>
        )}

        {composerError && (
          <div className="media-canvas-notice error" role="alert">
            {composerError}
          </div>
        )}
      </div>

      <div className="media-studio-stage">
        {selectedGeneration ? (
          <StageViewer
            generation={selectedGeneration}
            livePreview={previews[selectedGeneration.id]}
            conversationId={conversationId}
            workspaceId={workspaceId}
            onAnimate={(gen) => {
              switchMode("i2v");
              setReference({ mediaId: gen.id, uploadId: null, previewUrl: null });
              setLastFrame(EMPTY_IMAGE_INPUT);
              setMask(EMPTY_IMAGE_INPUT);
              setShowRefInTextMode(false);
              promptRef.current?.focus();
            }}
            onEdit={(gen) => {
              switchMode("edit");
              setReference({ mediaId: gen.id, uploadId: null, previewUrl: null });
              setLastFrame(EMPTY_IMAGE_INPUT);
              setMask(EMPTY_IMAGE_INPUT);
              setShowRefInTextMode(false);
              promptRef.current?.focus();
            }}
            onReuse={handleReuse}
            canEditImage={imageAvailable && !editTabDisabled}
            canAnimateImage={!i2vTabDisabled}
            onDeleted={(id) => {
              if (selectedId === id) setSelectedId(null);
            }}
          />
        ) : (
          <div className="media-studio-empty-stage">
            <strong>{words.noStageTitle}</strong>
            <p className="hint">{words.noStageBody}</p>
          </div>
        )}
      </div>

      <section className="media-studio-gallery" aria-label={words.galleryTitle}>
        <div className="media-studio-gallery-bar">
          <div className="media-studio-filters" role="group" aria-label={words.galleryTitle}>
            {galleryFilters.map((each) => (
              <button
                key={each}
                type="button"
                className={filter === each ? "active" : undefined}
                aria-pressed={filter === each}
                onClick={() => setFilter(each)}
              >
                {words.filters[each]}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="media-studio-search"
            value={search}
            placeholder={words.searchPlaceholder}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {filteredGenerations.length === 0 ? (
          <p className="hint media-studio-gallery-empty">{words.emptyGallery}</p>
        ) : (
          <div className="media-studio-grid">
            {filteredGenerations.map((gen) => {
              const active = gen.state === "queued" || gen.state === "generating";
              const isSelected = selectedGeneration?.id === gen.id;
              const previewSrc = previews[gen.id] ?? (gen.hasThumbnail ? thumbUrlOf(gen.id) : gen.state === "ready" && gen.kind === "image" ? mediaUrlOf(gen.id) : null);
              return (
                <button
                  key={gen.id}
                  type="button"
                  className={`media-studio-tile${isSelected ? " selected" : ""} state-${gen.state}`}
                  title={gen.prompt}
                  onClick={() => setSelectedId(gen.id)}
                >
                  {previewSrc ? (
                    <img src={previewSrc} alt={gen.prompt} loading="lazy" />
                  ) : (
                    <div className="media-studio-tile-placeholder" aria-hidden="true">
                      {{ image: "✦", video: "▶", audio: "♪" }[gen.kind]}
                    </div>
                  )}
                  {gen.kind === "video" && !active && (
                    <span className="media-studio-tile-badge" aria-label={words.videoGroup}>
                      ▶
                    </span>
                  )}
                  {gen.kind === "audio" && !active && (
                    <span className="media-studio-tile-badge" aria-label={words.soundGroup}>
                      ♪
                    </span>
                  )}
                  {active && (
                    <span className="media-studio-tile-badge active">
                      {gen.progress !== null ? `${Math.round(gen.progress)}%` : "…"}
                    </span>
                  )}
                  {gen.state === "failed" && <span className="media-studio-tile-badge failed">!</span>}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
