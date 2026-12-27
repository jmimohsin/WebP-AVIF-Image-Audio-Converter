(() => {
  if (
    window.top !== window ||
    !["https://coders-hub.com", "https://www.coders-hub.com"].includes(location.origin)
  )
    return;
  const token = /^#ch-transfer=([a-f0-9-]{36})$/.exec(location.hash)?.[1];
  if (!token) return;
  let pending = false;
  window.addEventListener("message", async (event) => {
    if (event.source !== window || event.origin !== location.origin || event.data?.token !== token)
      return;
    if (event.data.type === "ch-transfer-ready" && !pending) {
      pending = true;
      try {
        const result = await chrome.runtime.sendMessage({ type: "ch-read", token });
        window.postMessage({ type: "ch-transfer-data", token, ...result }, location.origin);
      } catch {
        window.postMessage(
          {
            type: "ch-transfer-data",
            token,
            ok: false,
            error: "Reload the extension and send the file again.",
          },
          location.origin,
        );
      }
      pending = false;
    }
    if (event.data.type === "ch-transfer-ack") {
      await chrome.runtime.sendMessage({ type: "ch-ack", token }).catch(() => {});
    }
  });
})();
