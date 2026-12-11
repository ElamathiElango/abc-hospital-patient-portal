import os
import re
from flask import Flask, render_template, request, redirect, url_for, session, flash, jsonify
from werkzeug.security import generate_password_hash, check_password_hash
from database.db import init_db, get_db, close_db
from appointments.booking import (
    create_booking, get_patient_bookings, cancel_booking, next_appointment
)
from appointments.availability import available_slots
from chatbot.chatbot_logic import ChatbotSession
from auth_utils import login_required, is_admin
from admin.routes import admin_bp

app = Flask(__name__)
# Set SECRET_KEY in the environment for real use; this fallback is for local learning only.
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "replace-this-with-a-long-random-secret-before-deployment")
app.teardown_appcontext(close_db)
app.register_blueprint(admin_bp)

init_db()  # create tables / run small migrations once at start-up

chat_sessions = {}

def clean_name(value):
    value = " ".join((value or "").split())
    return value if 2 <= len(value) <= 80 else None

def clean_phone(value):
    """Returns the cleaned phone, '' if empty (phone is optional), or None if invalid."""
    value = (value or "").strip()
    if not value:
        return ""
    digits = re.sub(r"\D", "", value)
    if not re.fullmatch(r"\+?[\d\s\-()]{7,20}", value) or not 7 <= len(digits) <= 15:
        return None
    return value

def start_session(user):
    session.clear()
    session["user_id"] = user["id"]
    session["user_name"] = user["full_name"]

@app.get("/")
def index():
    if "user_id" in session:
        return redirect(url_for("admin.dashboard") if is_admin(session["user_id"]) else url_for("dashboard"))
    return redirect(url_for("login"))

@app.route("/signup", methods=["GET", "POST"])
def signup():
    if request.method == "POST":
        name = request.form.get("full_name", "").strip()
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")
        phone = request.form.get("phone", "").strip()

        if not name or not email or len(password) < 8:
            flash("Enter your name and email, and use a password with at least 8 characters.", "error")
            return render_template("signup.html")
        db = get_db()
        try:
            db.execute(
                "INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'patient')",
                (name, email, phone, generate_password_hash(password))
            )
            db.commit()
        except Exception:
            db.rollback()
            flash("An account with that email may already exist. Please log in instead.", "error")
            return render_template("signup.html")
        user = db.execute("SELECT id, full_name FROM users WHERE email = ?", (email,)).fetchone()
        start_session(user)
        return redirect(url_for("dashboard"))
    return render_template("signup.html")

@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")
        user = get_db().execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if user and check_password_hash(user["password_hash"], password):
            start_session(user)
            if user["role"] == "admin":
                return redirect(url_for("admin.dashboard"))
            return redirect(url_for("dashboard"))
        flash("Email or password is incorrect.", "error")
    return render_template("login.html")

@app.post("/logout")
@login_required
def logout():
    session.clear()
    return redirect(url_for("login"))

@app.get("/dashboard")
@login_required
def dashboard():
    user_id = session["user_id"]
    if is_admin(user_id):
        return redirect(url_for("admin.dashboard"))
    user = get_db().execute(
        "SELECT id, full_name, email, phone FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    appointments = get_patient_bookings(user_id)
    active = [a for a in appointments if a["display_status"] == "upcoming"]
    past = [a for a in appointments if a["display_status"] != "upcoming"]
    records = get_db().execute(
        "SELECT * FROM medical_records WHERE user_id = ? ORDER BY record_date DESC",
        (user_id,)
    ).fetchall()
    return render_template(
        "dashboard.html", user=user, active_appointments=active,
        past_appointments=past, medical_records=records,
        next_appt=next_appointment(appointments)
    )

# ---------- Profile (edit name / phone) ----------
@app.post("/api/profile")
@login_required
def update_profile():
    data = request.get_json(silent=True) or {}
    errors = {}
    name = clean_name(data.get("full_name"))
    phone = clean_phone(data.get("phone"))
    if name is None:
        errors["full_name"] = "Enter your full name (2 to 80 characters)."
    if phone is None:
        errors["phone"] = "Enter a valid phone number, e.g. +91 98765 43210."
    if errors:
        return jsonify({"errors": errors}), 400
    db = get_db()
    db.execute("UPDATE users SET full_name = ?, phone = ? WHERE id = ?", (name, phone, session["user_id"]))
    db.commit()
    session["user_name"] = name
    return jsonify({"message": "Profile updated.", "user": {"full_name": name, "phone": phone}})

# ---------- Change own password (patients and admins) ----------
@app.post("/api/password")
@login_required
def change_password():
    data = request.get_json(silent=True) or {}
    current = data.get("current_password") or ""
    new = data.get("new_password") or ""
    db = get_db()
    row = db.execute("SELECT password_hash FROM users WHERE id = ?", (session["user_id"],)).fetchone()
    errors = {}
    if not row or not check_password_hash(row["password_hash"], current):
        errors["current_password"] = "Current password is incorrect."
    if len(new) < 8:
        errors["new_password"] = "Use at least 8 characters."
    elif new == current:
        errors["new_password"] = "Choose a password different from the current one."
    if errors:
        return jsonify({"errors": errors}), 400
    db.execute("UPDATE users SET password_hash = ? WHERE id = ?",
               (generate_password_hash(new), session["user_id"]))
    db.commit()
    return jsonify({"message": "Password changed."})

# ---------- Bookings ----------
@app.get("/api/bookings")
@login_required
def list_bookings():
    return jsonify({"bookings": get_patient_bookings(session["user_id"])})

@app.post("/api/chat")
@login_required
def chat():
    data = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()
    if not message:
        return jsonify({"reply": "Please type a message."}), 400
    user_id = session["user_id"]
    bot = chat_sessions.setdefault(user_id, ChatbotSession(user_id))
    result = bot.handle(message)
    return jsonify(result)

@app.get("/api/availability")
@login_required
def availability():
    return jsonify({"slots": available_slots(request.args.get("date", ""))})

@app.post("/api/bookings/<int:booking_id>/cancel")
@login_required
def cancel(booking_id):
    if not cancel_booking(booking_id, session["user_id"]):
        return jsonify({"error": "Appointment not found or cannot be cancelled."}), 404
    return jsonify({"message": "Appointment cancelled."})

if __name__ == "__main__":
    app.run(debug=True)
