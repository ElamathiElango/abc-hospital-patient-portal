from datetime import datetime
from database.db import get_db
from appointments.availability import ALL_SLOTS

def create_booking(user_id, details):
    required = ["service", "appointment_date", "appointment_time"]
    if any(not details.get(field) for field in required):
        raise ValueError("Some appointment details are missing.")
    if details["appointment_time"] not in ALL_SLOTS:
        raise ValueError("That time is not a valid appointment slot.")

    db = get_db()
    try:
        cursor = db.execute(
            """INSERT INTO bookings
               (user_id, service, appointment_date, appointment_time)
               VALUES (?, ?, ?, ?)""",
            (user_id, details["service"], details["appointment_date"], details["appointment_time"])
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        if "UNIQUE" in str(exc).upper():
            raise ValueError("Sorry, that time was just booked. Please choose another slot.") from exc
        raise
    row = db.execute("SELECT * FROM bookings WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return dict(row)

def slot_datetime(booking):
    """Real datetime of a booking ('02:00 PM' does not sort correctly as text)."""
    return datetime.strptime(
        f"{booking['appointment_date']} {booking['appointment_time']}", "%Y-%m-%d %I:%M %p"
    )

def with_display_status(booking):
    """Adds display_status: upcoming / completed / cancelled."""
    booking = dict(booking)
    if booking["status"] == "cancelled":
        booking["display_status"] = "cancelled"
    elif slot_datetime(booking) < datetime.now():
        booking["display_status"] = "completed"
    else:
        booking["display_status"] = "upcoming"
    return booking

def get_patient_bookings(user_id):
    """All bookings of one patient, newest appointment first."""
    rows = get_db().execute("SELECT * FROM bookings WHERE user_id = ?", (user_id,)).fetchall()
    bookings = [with_display_status(row) for row in rows]
    bookings.sort(key=slot_datetime, reverse=True)
    return bookings

def next_appointment(bookings):
    """Soonest upcoming booking from a list that already has display_status, or None."""
    upcoming = [b for b in bookings if b["display_status"] == "upcoming"]
    return min(upcoming, key=slot_datetime) if upcoming else None

def cancel_booking(booking_id, user_id):
    db = get_db()
    cursor = db.execute(
        """UPDATE bookings SET status = 'cancelled'
           WHERE id = ? AND user_id = ? AND status = 'confirmed'""",
        (booking_id, user_id)
    )
    db.commit()
    return cursor.rowcount > 0
