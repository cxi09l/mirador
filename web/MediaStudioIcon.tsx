import { PluginIcon } from "./PluginIcon.tsx";
import { t } from "./i18n/index.ts";

const MEDIA_STUDIO_TILE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="tile" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d946ef"/><stop offset="1" stop-color="#86198f"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#tile)"/><path d="M34 14H17a6 6 0 0 0-6 6v26a6 6 0 0 0 6 6h30a6 6 0 0 0 6-6V33" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M12 46l12-13 9 9 6-6 13 11" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M47 8c1.4 7 3 8.6 10 10-7 1.4-8.6 3-10 10-1.4-7-3-8.6-10-10 7-1.4 8.6-3 10-10z" fill="#fde047"/></svg>`;

/** Media Studio's tile, drawn like the icons of the plugins it sits among. */
export function MediaStudioIcon() {
  return <PluginIcon name="media-studio" title={t.media.studio.title} icon={MEDIA_STUDIO_TILE} />;
}
