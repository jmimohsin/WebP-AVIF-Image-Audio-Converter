let images = [];
let audio = [];
let filter = "all";
const $ = (id) => document.getElementById(id);
const status = (t) => { $("status").textContent = t; };
const send = (msg) => new Promise((r) => chrome.runtime.sendMessage(msg, r));

// Runs inside the page: collects images, CSS backgrounds, SVGs and audio sources.
function scanPage() {
  const imgs = new Map();
  const add = (url, w, h) => {
    if (!url || url.startsWith("data:image/gif") || imgs.has(url)) return;
    if (!/^(https?:|data:image)/.test(url)) return;
    imgs.set(url, { url, w: w || 0, h: h || 0 });
  };
  document.querySelectorAll("img").forEach((el) => add(el.currentSrc || el.src, el.naturalWidth, el.naturalHeight));
  document.querySelectorAll("picture source[srcset]").forEach((el) => {
    const first = el.srcset.split(",").pop().trim().split(" ")[0];
    try { add(new URL(first, location.href).href); } catch {}
  });
  document.querySelectorAll("*").forEach((el) => {
    const bg = getComputedStyle(el).backgroundImage;
    const m = bg && bg !== "none" && bg.match(/url\(["']?(.*?)["']?\)/);
    if (m) { try { add(new URL(m[1], location.href).href); } catch {} }
  });
  const aud = new Set();
  document.querySelectorAll("audio, audio source, video source[type^='audio']").forEach((el) => {
    const s = el.currentSrc || el.src;
    if (s && /^https?:/.test(s)) aud.add(s);
  });
  document.querySelectorAll("a[href]").forEach((a) => {
    if (/\.(mp3|wav|ogg|m4a|aac|flac|opus)(\?|$)/i.test(a.href)) aud.add(a.href);
  });
  return { images: [...imgs.values()].slice(0, 300), audio: [...aud].slice(0, 100) };
}

function formatOf(url) {
  if (url.startsWith("data:image/")) return url.slice(11, url.indexOf(";")).replace("svg+xml", "svg");
  const m = url.split(/[?#]/)[0].match(/\.([a-z0-9]{3,4})$/i);
  return m ? m[1].toLowerCase().replace("jpeg", "jpg") : "img";
}

function shown() {
  return images.filter((i) =>
    filter === "all" ? true : filter === "large" ? Math.max(i.w, i.h) >= 1000 : i.format === filter,
  );
}

function btn(label, fn) {
  const b = document.createElement("button");
  b.textContent = label;
  b.addEventListener("click", fn);
  return b;
}

async function downloadOriginal(url) {
  const r = await send({ type: "download", url });
  status(r?.ok ? "Download started." : "Could not download: " + (r?.error || "unknown error"));
}

async function openInTool(tool, url) {
  const r = await send({ type: "open", tool, url });
  if (!r?.ok) {
    status(r?.error || "Could not open tool.");
  }
}

async function rasterizeSvgInPopup(svgDataUrl, width, height, mime) {
  const img = new Image();
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("SVG decoding timed out.")), 10000);
    img.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Could not decode SVG."));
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
  return canvas.toDataURL(mime, 0.92);
}

async function convertImage(url, format, width, height, allowToolRedirect = true) {
  const r = await send({ type: "convert", url, format, width, height, allowToolRedirect });
  if (r?.ok) return r;
  if (r?.needsDomRaster) {
    try {
      const dataUrl = await rasterizeSvgInPopup(r.svgDataUrl, r.width, r.height, r.mime);
      return await send({ type: "saveDataUrl", dataUrl, filename: r.filename });
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  }
  return r;
}

async function convert(url, format, width, height) {
  status("Converting to " + format.toUpperCase() + "…");
  const r = await convertImage(url, format, width, height, true);
  if (r?.ok && r.redirectedToTool === "heic") {
    status("Opened HEIC image in Coders Hub HEIC Converter.");
    return;
  }
  status(r?.ok ? "Saved as " + format.toUpperCase() : "Could not convert: " + (r?.error || "unknown error"));
}

function renderImages() {
  const list = $("imgList");
  list.replaceChildren();
  const items = shown();
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No images found for this filter.";
    list.append(li);
  }
  for (const i of items) {
    const li = document.createElement("li");
    li.className = "card";
    const img = document.createElement("img");
    img.src = i.url; img.loading = "lazy"; img.alt = "";
    const meta = document.createElement("div");
    meta.className = "meta";
    const badge = document.createElement("span");
    badge.className = "badge"; badge.textContent = i.format;
    const dim = document.createElement("span");
    dim.textContent = i.w ? i.w + "×" + i.h : "";
    meta.append(badge, dim);
    const row = document.createElement("div");
    row.className = "row";
    if (i.format === "heic" || i.format === "heif") {
      row.append(
        btn("HEIC→JPG", () => openInTool("heic", i.url)),
        btn("Original", () => downloadOriginal(i.url)),
      );
    } else {
      row.append(
        btn("PNG", () => convert(i.url, "png", i.w, i.h)),
        btn("JPG", () => convert(i.url, "jpg", i.w, i.h)),
        btn("WebP", () => convert(i.url, "webp", i.w, i.h)),
      );
      row.append(btn("Original", () => downloadOriginal(i.url)));
    }
    const tools = document.createElement("div");
    tools.className = "row";
    tools.append(
      btn("Compress", () => openInTool("compress", i.url)),
      btn("OCR", () => openInTool("ocr", i.url)),
      btn("Watermark", () => openInTool("watermark", i.url)),
    );
    li.append(img, meta, row, tools);
    list.append(li);
  }
  $("imgCount").textContent = images.length;
}

function renderAudio() {
  const list = $("audList");
  list.replaceChildren();
  if (!audio.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No audio found. Start playing the audio, then reopen this popup.";
    list.append(li);
  }
  for (const url of audio) {
    const li = document.createElement("li");
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || url);
    const row = document.createElement("div");
    row.className = "row";
    row.append(
      btn("Download", () => downloadOriginal(url)),
      btn("Trim in Coders Hub", () => openInTool("trim", url)),
      btn("Convert in Coders Hub", () => openInTool("aconvert", url)),
    );
    li.append(name, row);
    list.append(li);
  }
  $("audCount").textContent = audio.length;
}

async function bulk(format) {
  const items = shown();
  if (!items.length) {
    status("Nothing to save");
    return;
  }
  const pngBtn = $("allPng");
  const jpgBtn = $("allJpg");
  pngBtn.disabled = jpgBtn.disabled = true;
  try {
    let saved = 0;
    let failed = 0;
    let heicSkipped = 0;
    let firstError = "";
    for (let n = 0; n < items.length; n++) {
      status("Saving " + (n + 1) + " of " + items.length + "…");
      const r = await convertImage(items[n].url, format, items[n].w, items[n].h, false);
      if (r?.ok) {
        saved++;
      } else if (r?.isHeic) {
        heicSkipped++;
      } else {
        failed++;
        if (!firstError) firstError = r?.error || "conversion failed";
      }
    }
    const fmt = format.toUpperCase();
    const heicNote = heicSkipped
      ? `, skipped ${heicSkipped} HEIC (use HEIC→JPG button)`
      : "";
    if (failed === 0 && heicSkipped === 0) {
      status(`Saved ${saved} image${saved === 1 ? "" : "s"} as ${fmt}`);
    } else if (failed === 0 && saved === 0) {
      status(`Skipped ${heicSkipped} HEIC (use HEIC→JPG button)`);
    } else if (failed === 0) {
      status(`Saved ${saved} image${saved === 1 ? "" : "s"} as ${fmt}${heicNote}`);
    } else if (saved === 0) {
      status(`Failed to save ${failed} image${failed === 1 ? "" : "s"} as ${fmt} (${firstError})${heicNote}`);
    } else {
      status(`Saved ${saved}, failed ${failed} as ${fmt} (${firstError})${heicNote}`);
    }
  } finally {
    pngBtn.disabled = jpgBtn.disabled = false;
  }
}

document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
  $("images").hidden = b.dataset.tab !== "images";
  $("audio").hidden = b.dataset.tab !== "audio";
}));
document.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => {
  filter = c.dataset.filter;
  document.querySelectorAll(".chip").forEach((x) => x.classList.toggle("active", x === c));
  renderImages();
}));
document.querySelectorAll("[data-open]").forEach((a) => a.addEventListener("click", (e) => {
  e.preventDefault();
  send({ type: "open", tool: a.dataset.open });
}));
$("allPng").addEventListener("click", () => bulk("png"));
$("allJpg").addEventListener("click", () => bulk("jpg"));

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:/i.test(tab.url)) {
    status("This page can't be scanned (browser pages and the web store are protected).");
    renderImages();
    renderAudio();
    return;
  }
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scanPage });
    if (!res?.result) throw new Error("No scan result");
    images = (res.result.images || []).map((i) => ({ ...i, format: formatOf(i.url) }));
    audio = res.result.audio || [];
  } catch {
    status("This page can't be scanned (browser pages and the web store are protected).");
  }
  renderImages();
  renderAudio();
})();
