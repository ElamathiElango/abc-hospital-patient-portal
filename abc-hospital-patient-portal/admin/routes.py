import re
from datetime import datetime
from flask import Blueprint, render_template, jsonify, abort, request, session
from werkzeug.security import generate_password_hash
from auth_utils import admin_required
from database.db import get_db
from appointments.booking import with_display_status, slot_datetime, next_appointment

admin_bp = Blueprint("admin", __name__, url_prefix="/admin")

def _load_patients_with_bookings():
    db = get_db()
    patients = [dict(r) for r in db.execute(
        """SELECT id, full_name, email, phone, created_at
           FROM users WHERE role = 'patient' ORDER BY created_at DESC, id DESC"""
    ).fetchall()]
    by_patient = {p["id"]: [] for p in patients}
    for row in db.execute("SELECT * FROM bookings").fetchall():
        if row["user_id"] in by_patient:
            by_patient[row["user_id"]].append(with_display_status(row))
    for patient in patients:
        bookings = sorted(by_patient[patient["id"]], key=slot_datetime)
        patient["bookings"] = bookings
        patient["next"] = next_appointment(bookings)
        patient["initials"] = "".join(w[0] for w in patient["full_name"].split()[:2]).upper() or "?"
        patient["total"] = len(bookings)
        patient["upcoming"] = sum(b["display_status"] == "upcoming" for b in bookings)
        patient["completed"] = sum(b["display_status"] == "completed" for b in bookings)
        patient["cancelled"] = sum(b["display_status"] == "cancelled" for b in bookings)
    return patients

@admin_bp.get("/")
@admin_required
def dashboard():
    patients = _load_patients_with_bookings()
    today = datetime.now().date().isoformat()
    all_bookings = []
    for patient in patients:
        for booking in patient["bookings"]:
            all_bookings.append({**booking, "patient_name": patient["full_name"],
                                 "patient_phone": patient["phone"], "patient_email": patient["email"]})
    all_bookings.sort(key=slot_datetime)
    stats = {
        "patients": len(patients),
        "upcoming": sum(b["display_status"] == "upcoming" for b in all_bookings),
        "today": sum(b["appointment_date"] == today and b["status"] == "confirmed" for b in all_bookings),
        "cancelled": sum(b["display_status"] == "cancelled" for b in all_bookings),
    }
    return render_template("admin.html", patients=patients, appointments=all_bookings, stats=stats)

@admin_bp.get("/api/patients/<int:patient_id>")
@admin_required
def patient_detail(patient_id):
    patient = next((p for p in _load_patients_with_bookings() if p["id"] == patient_id), None)
    if patient is None:
        abort(404)
    return jsonify({"patient": patient})


# ---------- Admin accounts (for when hospital staff change) ----------
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

def _admin_count():
    return get_db().execute("SELECT COUNT(*) FROM users WHERE role = 'admin'").fetchone()[0]

@admin_bp.get("/api/admins")
@admin_required
def list_admins():
    rows = get_db().execute(
        "SELECT id, full_name, email, created_at FROM users WHERE role = 'admin' ORDER BY created_at, id"
    ).fetchall()
    return jsonify({"admins": [{**dict(r), "is_you": r["id"] == session["user_id"]} for r in rows]})

@admin_bp.post("/api/admins")
@admin_required
def add_admin():
    data = request.get_json(silent=True) or {}
    name = " ".join((data.get("full_name") or "").split())
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    errors = {}
    if not 2 <= len(name) <= 80:
        errors["full_name"] = "Enter a full name (2 to 80 characters)."
    if not EMAIL_RE.match(email):
        errors["email"] = "Enter a valid email address."
    if len(password) < 8:
        errors["password"] = "Use at least 8 characters."
    if errors:
        return jsonify({"errors": errors}), 400
    db = get_db()
    if db.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
        return jsonify({"errors": {"email": "An account with this email already exists."}}), 409
    db.execute("INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'admin')",
               (name, email, generate_password_hash(password)))
    db.commit()
    return jsonify({"message": f"Admin account created for {email}."}), 201

@admin_bp.post("/api/admins/<int:admin_id>/password")
@admin_required
def reset_admin_password(admin_id):
    password = (request.get_json(silent=True) or {}).get("password") or ""
    if len(password) < 8:
        return jsonify({"errors": {"password": "Use at least 8 characters."}}), 400
    db = get_db()
    cursor = db.execute("UPDATE users SET password_hash = ? WHERE id = ? AND role = 'admin'",
                        (generate_password_hash(password), admin_id))
    db.commit()
    if not cursor.rowcount:
        abort(404)
    return jsonify({"message": "Password reset."})

@admin_bp.post("/api/admins/<int:admin_id>/revoke")
@admin_required
def revoke_admin(admin_id):
    if admin_id == session["user_id"]:
        return jsonify({"error": "You can't remove your own admin access."}), 400
    if _admin_count() <= 1:
        return jsonify({"error": "At least one admin must remain."}), 400
    db = get_db()
    cursor = db.execute("UPDATE users SET role = 'patient' WHERE id = ? AND role = 'admin'", (admin_id,))
    db.commit()
    if not cursor.rowcount:
        abort(404)
    return jsonify({"message": "Admin access removed."})
