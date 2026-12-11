/* Admin page: search/filter tables and the floating patient-details window. */
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ----- Tabs: Patients / All appointments ----- */
const panels = {patients: document.getElementById("tab-patients"), appointments: document.getElementById("tab-appointments"), admins: document.getElementById("tab-admins")};
$$("[data-tab]").forEach(btn => btn.addEventListener("click", () => {
  $$("[data-tab]").forEach(b => b.classList.toggle("active", b === btn));
  Object.entries(panels).forEach(([key, el]) => el.hidden = key !== btn.dataset.tab);
  if (btn.dataset.tab === "admins") loadAdmins();
}));

/* ----- Live search ----- */
function wireSearch(inputId, rowSelector, emptyId, extraFilter) {
  const box = document.getElementById(inputId), empty = document.getElementById(emptyId);
  const apply = () => {
    const q = box.value.trim().toLowerCase();
    let shown = 0;
    $$(rowSelector).forEach(row => {
      const match = row.textContent.toLowerCase().includes(q) && (!extraFilter || extraFilter(row));
      row.hidden = !match;
      if (match) shown++;
    });
    empty.hidden = shown > 0;
  };
  box.addEventListener("input", apply);
  return apply;
}
wireSearch("patient-search", "#patients-body tr", "patients-empty");
const statusSelect = document.getElementById("status-filter");
const applyAppt = wireSearch("appt-search", "#appts-body tr", "appts-empty",
  row => !statusSelect.value || row.dataset.status === statusSelect.value);
statusSelect.addEventListener("change", applyAppt);

/* ----- Patient details window ----- */
const body = document.getElementById("patient-body");
const title = document.getElementById("patient-title");
const LABEL = {upcoming: "Upcoming", completed: "Completed", cancelled: "Cancelled"};

function row(b) {
  return `<div class="mini-row"><div><strong>${UI.esc(b.service)}</strong><span class="sub">${UI.esc(UI.longDate(b.appointment_date))} · ${UI.esc(b.appointment_time)} · #${b.id}</span></div><span class="chip ${b.display_status}">${LABEL[b.display_status]}</span></div>`;
}
function section(label, list) {
  return `<p class="timeline-title">${label} (${list.length})</p>` + (list.length ? list.map(row).join("") : `<p class="muted" style="font-size:12px;margin:0">None</p>`);
}

async function openPatient(id, opener) {
  body.innerHTML = `<p class="muted">Loading…</p>`;
  title.textContent = "Patient details";
  UI.open("patient-modal", opener);
  try {
    const response = await fetch(`/admin/api/patients/${id}`);
    if (!response.ok) throw new Error();
    const p = (await response.json()).patient;
    const upcoming = p.bookings.filter(b => b.display_status === "upcoming");
    const history = p.bookings.filter(b => b.display_status !== "upcoming").reverse();
    title.textContent = p.full_name;
    const n = p.next;
    body.innerHTML = `
      <div class="detail-grid" style="padding:0 0 4px">
        <div><span>Email</span><strong>${UI.esc(p.email)}</strong></div>
        <div><span>Phone</span><strong>${UI.esc(p.phone || "Not provided")}</strong></div>
        <div><span>Registered</span><strong>${UI.esc((p.created_at || "").slice(0, 10))}</strong></div>
        <div><span>Total appointments</span><strong>${p.total} (${p.upcoming} upcoming, ${p.completed} completed, ${p.cancelled} cancelled)</strong></div>
      </div>
      <p class="timeline-title">Next appointment</p>
      ${n ? `<div class="next-card"><div class="date-tile"><strong>${UI.esc(n.appointment_date.slice(8, 10))}</strong><span>${UI.esc(n.appointment_date.slice(5, 7))}/${UI.esc(n.appointment_date.slice(0, 4))}</span></div>
        <div><h3>${UI.esc(n.service)}</h3><p>${UI.esc(UI.longDate(n.appointment_date))} · ${UI.esc(n.appointment_time)}</p><p>${UI.esc(n.doctor_name)} · Booking #${n.id}</p></div></div>`
        : `<p class="muted" style="font-size:12px;margin:0">No upcoming appointment.</p>`}
      ${section("All upcoming", upcoming)}
      ${section("History", history)}`;
  } catch (e) {
    body.innerHTML = `<p class="muted">Could not load this patient. Please try again.</p>`;
  }
}

$$("#patients-body tr.row").forEach(tr => tr.addEventListener("click", () => openPatient(tr.dataset.id, tr)));
$$("#appts-body tr.row").forEach(tr => tr.addEventListener("click", () => openPatient(tr.dataset.patient, tr)));
$$("#patients-body tr.row, #appts-body tr.row").forEach(tr => tr.addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tr.click(); }
}));


/* ----- Admin accounts tab ----- */
const adminsBody = document.getElementById("admins-body");

async function loadAdmins() {
  try {
    const response = await fetch("/admin/api/admins");
    if (!response.ok) throw new Error();
    const admins = (await response.json()).admins;
    adminsBody.innerHTML = admins.map(a => `
      <tr>
        <td><div class="who-cell"><span class="avatar">${UI.esc(UI.initials(a.full_name))}</span><div class="who"><strong>${UI.esc(a.full_name)} ${a.is_you ? '<span class="chip completed">You</span>' : ""}</strong><span>${UI.esc(a.email)}</span></div></div></td>
        <td>${UI.esc((a.created_at || "").slice(0, 10))}</td>
        <td style="text-align:right;white-space:nowrap">${a.is_you
          ? '<span class="muted">Use “Change password” in the header</span>'
          : `<button class="btn tap ripple reset-admin" data-id="${a.id}" data-name="${UI.esc(a.full_name)}">Reset password</button> <button class="text-btn tap revoke-admin" data-id="${a.id}">Remove access</button>`}</td>
      </tr>`).join("");
  } catch (e) {
    adminsBody.innerHTML = `<tr><td colspan="3" class="muted">Could not load admin accounts.</td></tr>`;
  }
}

adminsBody.addEventListener("click", event => {
  const reset = event.target.closest(".reset-admin");
  if (reset) {
    const f = document.getElementById("admin-reset-form");
    f.reset(); UI.clearErrors(f); f.admin_id.value = reset.dataset.id;
    document.getElementById("admin-reset-name").textContent = reset.dataset.name;
    UI.open("admin-reset-modal", reset);
    return;
  }
  const revoke = event.target.closest(".revoke-admin");
  if (revoke) UI.confirmTap(revoke, async () => {
    const {ok, data} = await UI.post(`/admin/api/admins/${revoke.dataset.id}/revoke`);
    UI.toast(ok ? data.message : (data.error || "Could not remove access."));
    if (ok) loadAdmins();
  }, "Tap to confirm");
});

const addForm = document.getElementById("admin-add-form");
document.getElementById("admin-add-modal").addEventListener("modal:open", () => { addForm.reset(); UI.clearErrors(addForm); addForm.querySelectorAll("[data-secret]").forEach(i => i.type = "password"); });
addForm.addEventListener("submit", async event => {
  event.preventDefault(); UI.clearErrors(addForm);
  const {ok, data} = await UI.post("/admin/api/admins", {full_name: addForm.full_name.value, email: addForm.email.value, password: addForm.password.value});
  if (!ok) { Object.entries(data.errors || {}).forEach(([n, m]) => UI.fieldError(addForm, n, m)); UI.haptic([20, 40, 20]); return; }
  UI.close("admin-add-modal"); UI.toast(data.message); loadAdmins();
});

const resetForm = document.getElementById("admin-reset-form");
resetForm.addEventListener("submit", async event => {
  event.preventDefault(); UI.clearErrors(resetForm);
  const {ok, data} = await UI.post(`/admin/api/admins/${resetForm.admin_id.value}/password`, {password: resetForm.password.value});
  if (!ok) { Object.entries(data.errors || {}).forEach(([n, m]) => UI.fieldError(resetForm, n, m)); if (!data.errors) UI.toast(data.error || "Could not reset password."); UI.haptic([20, 40, 20]); return; }
  UI.close("admin-reset-modal"); UI.toast("Password reset. Share it with the employee securely.");
});
