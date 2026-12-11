/* Change-my-password window (shared by patient and admin pages) */
(() => {
  const form = document.getElementById("password-form");
  if (!form) return;
  document.getElementById("password-modal").addEventListener("modal:open", () => { form.reset(); UI.clearErrors(form); form.querySelectorAll("[data-secret]").forEach(i => i.type = "password"); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    UI.clearErrors(form);
    if (form.new_password.value !== form.confirm_password.value) {
      UI.fieldError(form, "confirm_password", "The two new passwords don't match."); UI.haptic([20, 40, 20]); return;
    }
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    const {ok, data} = await UI.post("/api/password", {current_password: form.current_password.value, new_password: form.new_password.value});
    button.disabled = false;
    if (!ok) { Object.entries(data.errors || {}).forEach(([n, m]) => UI.fieldError(form, n, m)); if (!data.errors) UI.toast(data.error || "Something went wrong."); UI.haptic([20, 40, 20]); return; }
    UI.close("password-modal"); UI.toast("Password changed."); UI.haptic(25);
  });
})();
