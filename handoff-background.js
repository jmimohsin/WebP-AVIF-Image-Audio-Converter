// One-shot local transfers. No page content is sent over the network.
const paths = {
  svg: [
    "/tools/images/svg-optimizer",
    "/tools/images/svg-path-editor",
    "/tools/images/svg-to-png-converter",
  ],
  png: ["/tools/images/image-editor"],
  csv: [
    "/tools/pdf/xlsx-studio",
    "/tools/converters/csv-viewer-editor",
    "/tools/converters/csv-to-json",
    "/tools/converters/csv-to-markdown-table",
    "/tools/converters/csv-to-sql-insert",
  ],
  har: ["/tools/api/har-file-analyzer"],
  pcap: ["/tools/network/pcap-packet-dissector"],
  audio: [
    "/tools/text/speech-to-text",
    "/tools/video/audio-trimmer-cutter",
    "/tools/video/audio-converter",
  ],
  image: [
    "/tools/images/image-compressor",
    "/tools/images/image-to-text",
    "/tools/images/watermark-remover",
    "/tools/images/heic-to-jpg-png",
  ],
  text: [
    "/tools/security/jwt-inspector",
    "/tools/json/json-formatter",
    "/tools/dev-utils/regex-tester",
    "/tools/api/api-contract-analyzer",
  ],
};
const dbReady = new Promise((resolve, reject) => {
  const req = indexedDB.open("coders-hub-handoffs", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("transfers", { keyPath: "token" });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
async function records(action, value) {
  const db = await dbReady;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("transfers", "readwrite");
    const req = tx.objectStore("transfers")[action](value);
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}
function trusted(sender, item, acknowledging = false) {
  if (!item || sender.frameId !== 0 || sender.tab?.id !== item.tabId) return false;
  const url = new URL(sender.url);
  return (
    ["https://coders-hub.com", "https://www.coders-hub.com"].includes(url.origin) &&
    url.pathname === item.path &&
    (url.hash === "#ch-transfer=" + item.token || (acknowledging && !url.hash))
  );
}
async function chStageTransfer(kind, data, path) {
  if (
    !paths[kind]?.includes(path) ||
    typeof data !== "string" ||
    !data.length ||
    data.length > 40 * 1024 * 1024
  )
    throw Error("Content is empty or too large. Download the file instead.");
  for (const old of await records("getAll"))
    if (old.expires < Date.now()) await records("delete", old.token);
  const token = crypto.randomUUID();
  const item = {
    token,
    kind,
    data,
    path,
    expires: Date.now() + 10 * 60 * 1000,
  };
  // Create inactive first, so the receiver cannot race the persisted record.
  const tab = await chrome.tabs.create({ url: "about:blank", active: false });
  item.tabId = tab.id;
  await records("put", item);
  await chrome.tabs.update(tab.id, {
    url: "https://coders-hub.com" + item.path + "#ch-transfer=" + token,
    active: true,
  });
  return { ok: true };
}
globalThis.chStageTransfer = chStageTransfer;
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!["ch-stage", "ch-read", "ch-ack"].includes(message?.type)) return;
  (async () => {
    if (message.type === "ch-stage") {
      if (
        sender.tab ||
        sender.id !== chrome.runtime.id ||
        !sender.url?.startsWith(chrome.runtime.getURL("popup.html"))
      )
        throw Error("Open the extension popup to send content.");
      return chStageTransfer(message.kind, message.data, message.path);
    }
    const item = typeof message.token === "string" ? await records("get", message.token) : null;
    if (!trusted(sender, item, message.type === "ch-ack")) throw Error("This transfer is not available for this tab.");
    if (item.expires < Date.now()) {
      await records("delete", item.token);
      throw Error("Transfer expired. Send it again from the extension.");
    }
    if (message.type === "ch-ack") {
      await records("delete", item.token);
      return { ok: true };
    }
    return { ok: true, kind: item.kind, data: item.data };
  })().then(respond, (error) =>
    respond({ ok: false, error: error.message || "Unable to send content." }),
  );
  return true;
});
chrome.tabs.onRemoved.addListener((id) => {
  void (async () => {
    for (const item of await records("getAll"))
      if (item.tabId === id || item.expires < Date.now()) await records("delete", item.token);
  })().catch(() => {});
});
