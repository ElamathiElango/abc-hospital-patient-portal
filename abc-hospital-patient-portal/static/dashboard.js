const form = document.getElementById("chat-form");
const input = document.getElementById("message-input");
const messages = document.getElementById("messages");

let needsRefresh = false;     // reload the page lists after the floating window closes

/* ---------------- Chatbot ---------------- */
function addMessage(text, sender) {
  const bubble = document.createElement("div");
  bubble.className = `message ${sender}`;
  bubble.textContent = text;
  messages.appendChild(bubble);
  messages.scrollTop = messages.scrollHeight;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message) return;
  addMessage(message, "user");
  input.value = "";
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({message})
    });
    const data = await response.json();
    addMessage(data.reply || data.error || "Something went wrong.", "bot");
    if (data.booking) {
      needsRefresh = true;
      UI.haptic(30);
      UI.toast("Appointment booked!", {label: "View booking", run: () => UI.open("bookings-modal")});
      loadBookings();
    }
  } catch (error) {
    addMessage("Unable to contact the server. Please try again.", "bot");
  } finally {
    button.disabled = false;
    input.focus();
  }
});

/* ---------------- Cancel (page list + floating window) ---------------- */
async function cancelBooking(id) {
  try {
    const response = await fetch(`/api/bookings/${id}/cancel`, {method: "POST"});
    const data = await response.json();
    if (!response.ok) { UI.toast(data.error || "Could not cancel appointment."); return false; }
    UI.toast(data.message);
    return true;
  } catch (error) {
    UI.toast("Could not contact the server.");
    return false;
  }
}
document.querySelectorAll(".cancel-appointment").forEach(button => {
  button.addEventListener("click", () => UI.confirmTap(button, async () => {
    if (await cancelBooking(button.dataset.id)) setTimeout(() => window.location.reload(), 800);
  }, "Confirm?"));
});

/* ---------------- My bookings (floating window) ---------------- */
const bookingsModal = document.getElementById("bookings-modal");
const bookingsList = document.getElementById("bookings-list");
const bookingsTabs = document.getElementById("bookings-tabs");
const badge = document.getElementById("booking-badge");
let bookings = [];
let filter = "upcoming";
const FILTERS = [["upcoming", "Upcoming"], ["completed", "Completed"], ["cancelled", "Cancelled"], ["all", "All"]];
const LABEL = {upcoming: "Upcoming", completed: "Completed", cancelled: "Cancelled"};

async function loadBookings() {
  try {
    const response = await fetch("/api/bookings");
    bookings = (await response.json()).bookings || [];
  } catch (error) {
    bookingsList.innerHTML = `<div class="empty-state"><h3>Could not load bookings</h3><p>Please check your connection and try again.</p></div>`;
    return;
  }
  const upcoming = bookings.filter(b => b.display_status === "upcoming").length;
  badge.textContent = upcoming;
  badge.classList.remove("pop"); void badge.offsetWidth; badge.classList.add("pop");
  renderBookings();
}

function renderBookings() {
  bookingsTabs.innerHTML = FILTERS.map(([key, label]) => {
    const count = key === "all" ? bookings.length : bookings.filter(b => b.display_status === key).length;
    return `<button class="tab tap ripple ${key === filter ? "active" : ""}" data-filter="${key}">${label}<em>${count}</em></button>`;
  }).join("");
  const rows = bookings.filter(b => filter === "all" || b.display_status === filter);
  if (!rows.length) {
    bookingsList.innerHTML = `<div class="empty-state"><div class="empty-icon">▦</div><h3>No ${filter === "all" ? "" : LABEL[filter].toLowerCase() + " "}bookings</h3><p>Use the appointment assistant to book a visit.</p></div>`;
    return;
  }
  bookingsList.innerHTML = rows.map((b, i) => `
    <article class="bk" style="--i:${i}" data-id="${b.id}">
      <button class="bk-top tap ripple" aria-expanded="false">
        <div class="date-tile"><strong>${UI.esc(b.appointment_date.slice(8, 10))}</strong><span>${UI.esc(b.appointment_date.slice(5, 7))}/${UI.esc(b.appointment_date.slice(0, 4))}</span></div>
        <div class="appointment-info"><h3>${UI.esc(b.service)}</h3><p class="muted">${UI.esc(b.appointment_time)} · ${UI.esc(b.doctor_name)}</p></div>
        <span class="chip ${b.display_status}">${LABEL[b.display_status]}</span><span class="chev">▼</span>
      </button>
      <div class="bk-more"><div>
        <div class="detail-grid">
          <div><span>Service</span><strong>${UI.esc(b.service)}</strong></div>
          <div><span>Doctor</span><strong>${UI.esc(b.doctor_name)}</strong></div>
          <div><span>Date</span><strong>${UI.esc(UI.longDate(b.appointment_date))}</strong></div>
          <div><span>Time</span><strong>${UI.esc(b.appointment_time)}</strong></div>
          <div><span>Booking ID</span><strong>#${b.id}</strong></div>
          <div><span>Booked on</span><strong>${UI.esc((b.created_at || "").slice(0, 16))}</strong></div>
        </div>
        ${b.display_status === "upcoming" ? `<div class="bk-actions"><button class="text-btn tap cancel-in-modal" data-id="${b.id}">Cancel appointment</button></div>` : ""}
      </div></div>
    </article>`).join("");
}

bookingsModal.addEventListener("modal:open", loadBookings);
bookingsModal.addEventListener("modal:close", () => { if (needsRefresh) window.location.reload(); });
bookingsModal.addEventListener("click", event => {
  const tab = event.target.closest(".tab");
  if (tab) { filter = tab.dataset.filter; renderBookings(); return; }
  const cancelBtn = event.target.closest(".cancel-in-modal");
  if (cancelBtn) {
    UI.confirmTap(cancelBtn, async () => {
      if (await cancelBooking(cancelBtn.dataset.id)) { needsRefresh = true; await loadBookings(); }
    }, "Tap again to confirm");
    return;
  }
  const top = event.target.closest(".bk-top");
  if (top) {
    const card = top.closest(".bk");
    const open = card.classList.toggle("open");
    top.setAttribute("aria-expanded", open);
  }
});
loadBookings();   // fills the badge in the header

/* ---------------- Edit profile (floating window) ---------------- */
const profileForm = document.getElementById("profile-form");
const profileBtn = profileForm.querySelector("button[type=submit]");

function setFieldError(name, message) {
  const field = profileForm.querySelector(`[name=${name}]`).closest(".field");
  field.classList.toggle("invalid", !!message);
  field.querySelector(".err").textContent = message || "";
}
document.getElementById("profile-modal").addEventListener("modal:open", () => {
  setFieldError("full_name", ""); setFieldError("phone", "");
});

profileForm.addEventListener("submit", async event => {
  event.preventDefault();
  setFieldError("full_name", ""); setFieldError("phone", "");
  profileBtn.disabled = true;
  try {
    const response = await fetch("/api/profile", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({full_name: profileForm.full_name.value, phone: profileForm.phone.value})
    });
    const data = await response.json();
    if (!response.ok) {
      Object.entries(data.errors || {}).forEach(([name, msg]) => setFieldError(name, msg));
      UI.haptic([20, 40, 20]);
      return;
    }
    const {full_name, phone} = data.user;
    document.querySelectorAll("[data-bind=full_name]").forEach(el => el.textContent = full_name);
    document.querySelectorAll("[data-bind=first_name]").forEach(el => el.textContent = full_name.split(" ")[0]);
    document.querySelectorAll("[data-bind=phone]").forEach(el => el.textContent = phone || "Not provided");
    profileForm.full_name.value = full_name;
    profileForm.phone.value = phone;
    UI.close("profile-modal");
    UI.toast("Profile updated.");
    UI.haptic(25);
  } catch (error) {
    UI.toast("Could not contact the server.");
  } finally {
    profileBtn.disabled = false;
  }
});
