/* Shared UI helpers: touch ripple, haptics, toast, floating windows (modals). */
const UI = (() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  }
  function haptic(ms = 12) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }

  /* Ripple + tiny vibration on every .ripple element (works for touch, pen and mouse) */
  document.addEventListener("pointerdown", event => {
    const target = event.target.closest(".ripple");
    if (!target || target.disabled) return;
    if (event.pointerType === "touch") haptic(8);
    if (reduceMotion) return;
    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2;
    const wave = document.createElement("span");
    wave.className = "ripple-wave";
    wave.style.cssText = `width:${size}px;height:${size}px;left:${event.clientX - rect.left - size / 2}px;top:${event.clientY - rect.top - size / 2}px`;
    target.appendChild(wave);
    wave.addEventListener("animationend", () => wave.remove());
  });

  /* Toast, optionally with an action button */
  let toastTimer;
  function toast(text, action) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.innerHTML = `<span>${esc(text)}</span>`;
    if (action) {
      const btn = document.createElement("button");
      btn.textContent = action.label;
      btn.addEventListener("click", () => { el.classList.remove("show"); action.run(); });
      el.appendChild(btn);
    }
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), action ? 6000 : 2800);
  }

  /* Floating window. Close with ✕, Esc, tapping outside, or swiping the header down on phones. */
  const openStack = [];
  function open(id, opener) {
    const overlay = document.getElementById(id);
    if (!overlay || !overlay.hidden) return;
    overlay._opener = opener || document.activeElement;
    overlay.hidden = false;
    document.body.classList.add("modal-open");
    requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add("open")));
    openStack.push(overlay);
    setTimeout(() => (overlay.querySelector("[data-autofocus]") || overlay.querySelector(".icon-btn"))?.focus({preventScroll: true}), 60);
    overlay.dispatchEvent(new CustomEvent("modal:open"));
  }
  function close(id) {
    const overlay = typeof id === "string" ? document.getElementById(id) : id;
    if (!overlay || overlay.hidden) return;
    overlay.classList.remove("open");
    const sheet = overlay.querySelector(".sheet");
    if (sheet) sheet.style.transform = "";
    const idx = openStack.indexOf(overlay);
    if (idx >= 0) openStack.splice(idx, 1);
    setTimeout(() => {
      overlay.hidden = true;
      if (!openStack.length) document.body.classList.remove("modal-open");
      overlay._opener?.focus?.({preventScroll: true});
      overlay.dispatchEvent(new CustomEvent("modal:close"));
    }, reduceMotion ? 0 : 320);
  }

  document.addEventListener("click", event => {
    const opener = event.target.closest("[data-open]");
    if (opener) { open(opener.dataset.open, opener); return; }
    const closer = event.target.closest("[data-close]");
    if (closer) { close(closer.closest(".overlay")); return; }
    if (event.target.classList?.contains("overlay")) close(event.target);
  });
  document.addEventListener("keydown", event => {
    const top = openStack[openStack.length - 1];
    if (!top) return;
    if (event.key === "Escape") close(top);
    if (event.key === "Tab") {           // keep keyboard focus inside the window
      const items = [...top.querySelectorAll("button, input, [href], [tabindex]:not([tabindex='-1'])")].filter(e => !e.disabled && e.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  /* Swipe the header down to dismiss (phones) */
  document.addEventListener("pointerdown", event => {
    const head = event.target.closest(".sheet-head");
    if (!head || event.target.closest("button") || event.pointerType === "mouse") return;
    const overlay = head.closest(".overlay"), sheet = overlay.querySelector(".sheet");
    const startY = event.clientY;
    let dy = 0;
    sheet.style.transition = "none";
    const move = e => { dy = Math.max(0, e.clientY - startY); sheet.style.transform = `translateY(${dy}px)`; };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      sheet.style.transition = "";
      if (dy > 100) close(overlay); else sheet.style.transform = "";
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
  });

  /* Two-tap confirmation instead of the browser's confirm() popup */
  function confirmTap(button, onConfirm, label = "Tap again to confirm") {
    if (button.classList.contains("confirming")) { clearTimeout(button._t); onConfirm(); return; }
    const original = button.textContent;
    button.classList.add("confirming");
    button.textContent = label;
    haptic(15);
    button._t = setTimeout(() => { button.classList.remove("confirming"); button.textContent = original; }, 3000);
  }

  function longDate(iso) {
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString(undefined, {weekday: "short", day: "numeric", month: "short", year: "numeric"});
  }
  function initials(name) {
    return (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
  }

  /* POST JSON and return {ok, data} (never throws) */
  async function post(url, body) {
    try {
      const response = await fetch(url, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body || {})});
      let data = {};
      try { data = await response.json(); } catch (e) {}
      return {ok: response.ok, data};
    } catch (error) {
      return {ok: false, data: {error: "Could not contact the server."}};
    }
  }
  /* Show / clear the red message under a form field */
  function fieldError(form, name, message) {
    const input = form.querySelector(`[name=${name}]`);
    if (!input) return;
    const field = input.closest(".field");
    field.classList.toggle("invalid", !!message);
    const err = field.querySelector(".err");
    if (err) err.textContent = message || "";
  }
  function clearErrors(form) { form.querySelectorAll(".field").forEach(f => { f.classList.remove("invalid"); const e = f.querySelector(".err"); if (e) e.textContent = ""; }); }

  /* "Show passwords" checkbox */
  document.addEventListener("change", event => {
    if (!event.target.matches("[data-show-passwords]")) return;
    event.target.closest("form").querySelectorAll("input[data-secret]").forEach(i => i.type = event.target.checked ? "text" : "password");
  });

  return {esc, toast, open, close, haptic, confirmTap, longDate, initials, post, fieldError, clearErrors};
})();
