if (typeof importScripts === "function") importScripts("handoff-background.js");

const SITE = "https://coders-hub.com";
const TOOLS = {
  compress: "/tools/images/image-compressor",
  webp: "/tools/images/webp-to-jpg-png",
  avif: "/tools/images/avif-converter",
  ocr: "/tools/images/image-to-text",
  svg: "/tools/images/svg-optimizer",
  watermark: "/tools/images/watermark-remover",
  heic: "/tools/images/heic-to-jpg-png",
  trim: "/tools/video/audio-trimmer-cutter",
  aconvert: "/tools/video/audio-converter",
  support: "/support",
};
const HANDOFF_KIND = {
  [TOOLS.compress]: "image",
  [TOOLS.ocr]: "image",
  [TOOLS.watermark]: "image",
  [TOOLS.heic]: "image",
  [TOOLS.trim]: "audio",
  [TOOLS.aconvert]: "audio",
};
const MAX_HANDOFF_CHARS = 40 * 1024 * 1024;
const MIME_BY_EXT = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  opus: "audio/opus",
  webm: "audio/webm",
};

const MENUS = [
  ["img-png", "Save image as PNG", ["image"]],
  ["img-jpg", "Save image as JPG", ["image"]],
  ["img-webp", "Save image as WebP", ["image"]],
  ["img-sep", null, ["image"]],
  ["img-compress", "Compress in Coders Hub", ["image"]],
  ["img-ocr", "Extract text (OCR) in Coders Hub", ["image"]],
  ["img-watermark", "Remove watermark in Coders Hub", ["image"]],
  ["aud-save", "Download audio", ["audio"]],
  ["aud-trim", "Trim audio in Coders Hub", ["audio"]],
  ["aud-convert", "Convert audio in Coders Hub", ["audio"]],
  ["support-sep", null, ["image", "audio"]],
  ["support", "Help & support", ["image", "audio"]],
];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "root",
      title: "WebP/AVIF Image & Audio Converter",
      contexts: ["image", "audio"],
    });
    for (const [id, title, contexts] of MENUS) {
      chrome.contextMenus.create(
        title
          ? { id, parentId: "root", title, contexts }
          : { id, parentId: "root", type: "separator", contexts },
      );
    }
  });
});

function originPattern(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return `${parsed.protocol}//${parsed.hostname}/*`;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function baseName(url) {
  if (/^data:/i.test(url || "")) return "image";
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() || "image";
    return (
      decodeURIComponent(last)
        .replace(/\.[a-z0-9]+$/i, "")
        .replace(/[^\w.-]+/g, "_")
        .slice(0, 80) || "image"
    );
  } catch {
    return "image";
  }
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function inferMime(url, headerMime, kind) {
  const base = (headerMime || "").split(";")[0].trim().toLowerCase();
  if (base && base !== "application/octet-stream") return base;
  try {
    const ext = new URL(url).pathname.split(".").pop()?.toLowerCase() || "";
    if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  } catch {
    /* ignore */
  }
  return kind === "audio" ? "audio/mpeg" : "image/png";
}

const MAX_SVG_RASTER_DIM = 4096;
const DEFAULT_SVG_DIM = 512;

function parseSvgLength(value) {
  if (!value) return 0;
  const match = String(value).trim().match(/^(\d*\.?\d+)(px|pt|in|cm|mm)?$/i);
  if (!match) return 0;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const unit = (match[2] || "px").toLowerCase();
  const scale = { px: 1, pt: 96 / 72, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 }[unit] || 1;
  return num * scale;
}

function getSvgAttr(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : "";
}

function setSvgAttr(tag, name, value) {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`, "i");
  const attr = `${name}="${value}"`;
  if (pattern.test(tag)) return tag.replace(pattern, attr);
  return tag.replace(/^<svg\b/i, `<svg ${attr}`);
}

function clampSvgSize(w, h) {
  let width = Number.isFinite(w) && w > 0 ? w : DEFAULT_SVG_DIM;
  let height = Number.isFinite(h) && h > 0 ? h : DEFAULT_SVG_DIM;
  const maxSide = Math.max(width, height);
  if (maxSide > MAX_SVG_RASTER_DIM) {
    const ratio = MAX_SVG_RASTER_DIM / maxSide;
    width *= ratio;
    height *= ratio;
  }
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

function isSvgContent(url, headerMime, bytes) {
  if (/^data:image\/svg\+xml/i.test(url || "")) return true;
  const baseMime = (headerMime || "").split(";")[0].trim().toLowerCase();
  if (baseMime === "image/svg+xml" || baseMime.includes("svg")) return true;
  if (/\.svg(?:$|[?#])/i.test(url || "")) return true;
  if (!baseMime || baseMime === "application/octet-stream" || baseMime === "text/plain" || baseMime === "text/xml" || baseMime === "application/xml") {
    const head = new TextDecoder().decode(bytes.subarray(0, 1024));
    return /^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)*<svg\b/i.test(head);
  }
  return false;
}

function normalizeSvgForRaster(svgText, fallbackW, fallbackH) {
  const clean = String(svgText || "").replace(/^\uFEFF/, "");
  const rootMatch = clean.match(/(?:<!--[\s\S]*?-->\s*)*(<svg\b[^>]*>)/i);
  if (!rootMatch) throw new Error("Invalid SVG markup.");
  const start = rootMatch.index + rootMatch[0].length - rootMatch[1].length;
  let rootTag = rootMatch[1];

  const viewBoxRaw = getSvgAttr(rootTag, "viewBox");
  let vbW = 0;
  let vbH = 0;
  if (viewBoxRaw) {
    const parts = viewBoxRaw.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      vbW = parts[2];
      vbH = parts[3];
    }
  }

  let w = parseSvgLength(getSvgAttr(rootTag, "width"));
  let h = parseSvgLength(getSvgAttr(rootTag, "height"));
  if (w > 0 && h === 0 && vbW > 0 && vbH > 0) h = (w * vbH) / vbW;
  else if (h > 0 && w === 0 && vbW > 0 && vbH > 0) w = (h * vbW) / vbH;
  else if (w === 0 && h === 0 && vbW > 0 && vbH > 0) {
    w = vbW;
    h = vbH;
  } else if (w === 0 && h === 0) {
    w = Number(fallbackW) > 0 ? Number(fallbackW) : DEFAULT_SVG_DIM;
    h = Number(fallbackH) > 0 ? Number(fallbackH) : DEFAULT_SVG_DIM;
  }

  const size = clampSvgSize(w, h);
  if (!/\bxmlns\s*=/i.test(rootTag)) {
    rootTag = setSvgAttr(rootTag, "xmlns", "http://www.w3.org/2000/svg");
  }
  rootTag = setSvgAttr(rootTag, "width", size.width);
  rootTag = setSvgAttr(rootTag, "height", size.height);

  const normalized = clean.slice(0, start) + rootTag + clean.slice(start + rootMatch[1].length);
  const svgBytes = new TextEncoder().encode(normalized);
  return {
    svgDataUrl: "data:image/svg+xml;base64," + toBase64(svgBytes.buffer),
    width: size.width,
    height: size.height,
  };
}

// Runs in the tab's isolated world on right-click (no extra permission, no DOM mutation).
async function rasterizeSvgInDom(svgDataUrl, width, height, mime) {
  const img = new Image();
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("SVG decoding timed out.")), 10000);
    img.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Could not decode SVG in this page."));
    };
    img.src = svgDataUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL(mime, 0.92) };
}

const HEIC_SPECIFIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heif"]);
const HEIC_GENERIC_BRANDS = new Set(["mif1", "msf1"]);

function readFourCC(bytes, offset) {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  ).toLowerCase();
}

function isHeicContent(url, headerMime, bytes) {
  if (/^data:image\/hei[cf]/i.test(url || "")) return true;
  const baseMime = (headerMime || "").split(";")[0].trim().toLowerCase();
  if (/^image\/hei[cf](?:-sequence)?$/.test(baseMime)) return true;
  if (baseMime.startsWith("image/")) return false;
  if (/\.hei[cf](?:$|[?#])/i.test(url || "")) return true;
  if (bytes.length >= 12 && readFourCC(bytes, 4) === "ftyp") {
    const major = readFourCC(bytes, 8);
    if (HEIC_SPECIFIC_BRANDS.has(major)) return true;
    if (HEIC_GENERIC_BRANDS.has(major)) {
      const boxSize =
        ((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3];
      const end = Math.min(bytes.length, boxSize >= 16 ? boxSize : bytes.length);
      let hasHeic = false;
      let hasAvif = false;
      for (let i = 16; i + 4 <= end; i += 4) {
        const compat = readFourCC(bytes, i);
        if (HEIC_SPECIFIC_BRANDS.has(compat)) hasHeic = true;
        if (compat === "avif" || compat === "avis") hasAvif = true;
      }
      return hasHeic && !hasAvif;
    }
  }
  return false;
}

async function stageImageBytes(url, headerMime, bytes, path, fallbackMime) {
  const estimatedChars = Math.ceil((bytes.byteLength * 4) / 3) + 64;
  if (estimatedChars > MAX_HANDOFF_CHARS || typeof globalThis.chStageTransfer !== "function") {
    throw new Error("HEIC file is too large to send directly. Save it first and open HEIC Converter.");
  }
  const baseHeader = (headerMime || "").split(";")[0].trim().toLowerCase();
  const normalizedMime = baseHeader.startsWith("image/")
    ? baseHeader
    : /\.heif(?:$|[?#])/i.test(url || "")
      ? "image/heif"
      : fallbackMime;
  const dataUrl = `data:${normalizedMime};base64,${toBase64(bytes.buffer)}`;
  await globalThis.chStageTransfer("image", dataUrl, path);
}

async function convertAndSave(url, format, tabId, fallbackW, fallbackH, allowToolRedirect = true) {
  const mime = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" }[format];
  if (!mime) throw new Error("Unsupported output format: " + format);
  const filename = baseName(url) + "." + format;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not fetch image (" + res.status + ")");
  const headerMime = res.headers.get("content-type") || "";
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);

  if (isHeicContent(url, headerMime, bytes)) {
    if (!allowToolRedirect) {
      return {
        ok: false,
        isHeic: true,
        error: "HEIC images require the HEIC Converter tool.",
      };
    }
    await stageImageBytes(url, headerMime, bytes, TOOLS.heic, "image/heic");
    return { ok: true, redirectedToTool: "heic" };
  }

  if (isSvgContent(url, headerMime, bytes)) {
    const svgText = new TextDecoder().decode(bytes);
    const { svgDataUrl, width, height } = normalizeSvgForRaster(svgText, fallbackW, fallbackH);
    if (typeof tabId === "number" && tabId >= 0 && chrome.scripting?.executeScript) {
      const [exec] = await chrome.scripting.executeScript({
        target: { tabId },
        func: rasterizeSvgInDom,
        args: [svgDataUrl, width, height, mime],
      });
      const dataUrl = exec?.result?.dataUrl;
      if (!dataUrl || !dataUrl.startsWith("data:" + mime + ";base64,")) {
        throw new Error("Could not rasterize SVG on this page.");
      }
      await chrome.downloads.download({ url: dataUrl, filename, saveAs: false });
      return { ok: true };
    }
    return {
      ok: false,
      needsDomRaster: true,
      svgDataUrl,
      width,
      height,
      mime,
      filename,
    };
  }

  const blobMime = (headerMime || "").split(";")[0].trim() || inferMime(url, headerMime, "image");
  const bitmap = await createImageBitmap(new Blob([bytes], { type: blobMime }));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d");
  if (format === "jpg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0);
  const out = await canvas.convertToBlob({ type: mime, quality: 0.92 });
  const dataUrl = "data:" + mime + ";base64," + toBase64(await out.arrayBuffer());
  await chrome.downloads.download({ url: dataUrl, filename, saveAs: false });
  return { ok: true };
}

// Sends inline data URLs and fetched media straight into the tool via local IndexedDB handoff.
// Falls back to ?url= only for short http(s) links when background fetch isn't permitted/available.
async function openTool(path, mediaUrl) {
  if (!mediaUrl) {
    chrome.tabs.create({ url: SITE + path });
    return { method: "blank" };
  }
  const kind = HANDOFF_KIND[path];
  if (kind && typeof globalThis.chStageTransfer === "function") {
    if (/^data:/i.test(mediaUrl)) {
      if (mediaUrl.length > MAX_HANDOFF_CHARS) {
        throw new Error(
          "This inline file is too large to send directly. Save it first and open it in the tool.",
        );
      }
      await globalThis.chStageTransfer(kind, mediaUrl, path);
      return { method: "handoff" };
    }
    if (/^https?:/i.test(mediaUrl)) {
      const pattern = originPattern(mediaUrl);
      const canFetch = pattern
        ? await chrome.permissions.contains({ origins: [pattern] })
        : false;
      if (canFetch) {
        try {
          const res = await fetch(mediaUrl);
          if (res.ok) {
            const buf = await res.arrayBuffer();
            const estimatedChars = Math.ceil((buf.byteLength * 4) / 3) + 64;
            if (estimatedChars <= MAX_HANDOFF_CHARS) {
              const mime = inferMime(mediaUrl, res.headers.get("content-type"), kind);
              const prefix = kind === "audio" ? "audio/" : "image/";
              if (mime.startsWith(prefix)) {
                const dataUrl = `data:${mime};base64,${toBase64(buf)}`;
                await globalThis.chStageTransfer(kind, dataUrl, path);
                return { method: "handoff" };
              }
            }
          }
        } catch {
          // Fall through to ?url= if short enough
        }
      }
    }
  }
  if (/^https?:/i.test(mediaUrl) && mediaUrl.length < 60000) {
    chrome.tabs.create({ url: SITE + path + "?url=" + encodeURIComponent(mediaUrl) });
    return { method: "url" };
  }
  throw new Error("Could not send this media directly. Save it first and open it in the tool.");
}

const DEFAULT_TITLE = "WebP/AVIF Image & Audio Converter";
const badgeTimers = new Map();

function clearFallbackBadge(tabId) {
  const prev = badgeTimers.get(tabId);
  if (prev) {
    clearTimeout(prev);
    badgeTimers.delete(tabId);
  }
  if (typeof tabId !== "number" || tabId < 0) return;
  chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  chrome.action.setTitle({ tabId, title: DEFAULT_TITLE }).catch(() => {});
}

function flashFallbackBadge(tabId, title) {
  if (typeof tabId !== "number" || tabId < 0) return;
  const prev = badgeTimers.get(tabId);
  if (prev) clearTimeout(prev);
  chrome.action.setBadgeBackgroundColor({ tabId, color: "#b45309" }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text: "RAW" }).catch(() => {});
  chrome.action.setTitle({ tabId, title }).catch(() => {});
  badgeTimers.set(
    tabId,
    setTimeout(() => clearFallbackBadge(tabId), 6000),
  );
}

chrome.tabs?.onRemoved?.addListener((id) => {
  const prev = badgeTimers.get(id);
  if (prev) {
    clearTimeout(prev);
    badgeTimers.delete(id);
  }
});

async function hasOriginPermission(url) {
  const pattern = originPattern(url);
  if (!pattern) return true;
  return chrome.permissions.contains({ origins: [pattern] });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const src = info.srcUrl;
  const tabId = tab?.id;
  try {
    switch (info.menuItemId) {
      case "img-png":
      case "img-jpg":
      case "img-webp": {
        const format = info.menuItemId.slice(4);
        if (await hasOriginPermission(src)) {
          const result = await convertAndSave(src, format, tabId);
          if (result?.needsDomRaster) {
            throw new Error("SVG conversion requires DOM access on this page.");
          }
          clearFallbackBadge(tabId);
          return;
        }
        // Without site access, fall back cleanly instead of throwing.
        await chrome.downloads.download({ url: src });
        flashFallbackBadge(
          tabId,
          "Saved original image (not converted). Enable site access in extension settings to convert.",
        );
        return;
      }
      case "img-compress":
        return await openTool(TOOLS.compress, src);
      case "img-ocr":
        return await openTool(TOOLS.ocr, src);
      case "img-watermark":
        return await openTool(TOOLS.watermark, src);
      case "aud-save":
        return await chrome.downloads.download({ url: src });
      case "aud-trim":
        return await openTool(TOOLS.trim, src);
      case "aud-convert":
        return await openTool(TOOLS.aconvert, src);
      case "support":
        return await openTool(TOOLS.support);
    }
  } catch (err) {
    console.warn("[WebP/AVIF Converter]", err);
    // Fall back to saving the original file so the click is never lost.
    if (src && String(info.menuItemId).startsWith("img-")) {
      chrome.downloads.download({ url: src }).catch(() => {});
      flashFallbackBadge(
        tabId,
        "Saved original image (conversion failed). Open the popup to try again.",
      );
    }
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "convert") {
    convertAndSave(
      msg.url,
      msg.format,
      msg.tabId,
      msg.width,
      msg.height,
      msg.allowToolRedirect !== false,
    ).then(
      (res) => sendResponse(res || { ok: true }),
      (e) => sendResponse({ ok: false, error: String(e.message || e) }),
    );
    return true;
  }
  if (msg?.type === "saveDataUrl") {
    if (
      typeof msg.dataUrl !== "string" ||
      !/^data:image\/(?:png|jpeg|webp);base64,/i.test(msg.dataUrl)
    ) {
      sendResponse({ ok: false, error: "Invalid converted image data." });
      return false;
    }
    const safeName =
      String(msg.filename || "image.png")
        .replace(/.*[\\/]/, "")
        .replace(/[^\w.-]+/g, "_")
        .slice(0, 90) || "image.png";
    chrome.downloads.download({ url: msg.dataUrl, filename: safeName, saveAs: false }).then(
      () => sendResponse({ ok: true }),
      (e) => sendResponse({ ok: false, error: String(e.message || e) }),
    );
    return true;
  }
  if (msg?.type === "download") {
    chrome.downloads.download({ url: msg.url }).then(
      () => sendResponse({ ok: true }),
      (e) => sendResponse({ ok: false, error: String(e.message || e) }),
    );
    return true;
  }
  if (msg?.type === "open") {
    openTool(TOOLS[msg.tool] || "/tools/images", msg.url).then(
      (res) => sendResponse({ ok: true, ...res }),
      (e) => sendResponse({ ok: false, error: String(e.message || e) }),
    );
    return true;
  }
});
