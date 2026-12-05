// Tiny DOM helpers. Text always goes in as text, never as HTML.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && k !== "list" && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);

// A bottom sheet built on <dialog>. Returns { dialog, body, close }.
export function openSheet(title, content, { onClose = null, id = null } = {}) {
  const body = h("div", { class: "sheet-body" }, content);
  const closeBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "Close", text: "✕" });
  const dialog = h("dialog", { class: "sheet", id },
    h("header", { class: "sheet-head" }, h("h2", { text: title }), closeBtn),
    body
  );
  const close = () => dialog.open && dialog.close();
  closeBtn.addEventListener("click", close);
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) close(); // tap on the backdrop
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (onClose) onClose();
  });
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, body, close };
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// Hold-to-talk behaviour for any button. Fails closed: anything unusual
// releases the microphone.
export function bindHold(button, { onDown, onUp }) {
  let held = false;
  const down = (e) => {
    if (held) return;
    if (e.button !== undefined && e.button !== 0) return;
    held = true;
    if (e.pointerId !== undefined) {
      try {
        button.setPointerCapture(e.pointerId);
      } catch {}
    }
    e.preventDefault();
    onDown();
  };
  const up = () => {
    if (!held) return;
    held = false;
    onUp();
  };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("lostpointercapture", up);
  button.addEventListener("contextmenu", (e) => e.preventDefault());
  button.addEventListener("keydown", (e) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) down(e);
  });
  button.addEventListener("keyup", (e) => {
    if (e.key === " " || e.key === "Enter") up();
  });
  button.addEventListener("blur", up);
  window.addEventListener("blur", up);
  document.addEventListener("visibilitychange", () => document.hidden && up());
  return { release: up, get held() { return held; } };
}
