// YouTube live preview image (design: "Source: YouTube preview image").
import { errorMessage, fetchWithTimeout, type FetchFn } from "../http.ts";

export type PreviewVariant = "maxres" | "hq";
export type PreviewResult =
  | { status: "ok"; variant: PreviewVariant; bytes: Uint8Array }
  | { status: "offline" | "error"; error: string };

export const MIN_IMAGE_BYTES = 2000;

const VARIANTS: { variant: PreviewVariant; file: string }[] = [
  { variant: "maxres", file: "maxresdefault_live.jpg" },
  { variant: "hq", file: "hqdefault_live.jpg" },
];

export function previewUrl(youtubeId: string, file: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(youtubeId)}/${file}`;
}

export async function fetchPreview(youtubeId: string, fetchFn: FetchFn = fetch): Promise<PreviewResult> {
  for (const { variant, file } of VARIANTS) {
    let res: Response;
    try {
      res = await fetchWithTimeout(fetchFn, previewUrl(youtubeId, file));
    } catch (err) {
      return { status: "error", error: `${file}: ${errorMessage(err)}` };
    }
    if (res.status === 404) {
      await res.body?.cancel();
      continue;
    }
    if (res.status !== 200) {
      await res.body?.cancel();
      return { status: "error", error: `${file}: HTTP ${res.status}` };
    }
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) {
      await res.body?.cancel();
      return { status: "error", error: `${file}: unexpected content type "${type}"` };
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      return { status: "error", error: `${file}: ${errorMessage(err)}` };
    }
    if (bytes.length < MIN_IMAGE_BYTES) {
      return { status: "error", error: `${file}: image too small (${bytes.length} bytes)` };
    }
    return { status: "ok", variant, bytes };
  }
  return { status: "offline", error: "preview image not found (stream ended or ID changed)" };
}
