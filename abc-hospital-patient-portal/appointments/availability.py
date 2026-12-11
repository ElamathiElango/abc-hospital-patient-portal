from datetime import date
from database.db import get_db

# Demo slots. Real hospitals should configure slots by doctor, clinic, and duration.
ALL_SLOTS = ["09:00 AM", "10:00 AM", "11:00 AM", "02:00 PM", "03:00 PM", "04:00 PM"]

def available_slots(appointment_date):
    try:
        chosen = date.fromisoformat(appointment_date)
    except (TypeError, ValueError):
        return []
    if chosen < date.today():
        return []
    rows = get_db().execute(
        """SELECT appointment_time FROM bookings
           WHERE appointment_date = ? AND status = 'confirmed'""",
        (appointment_date,)
    ).fetchall()
    booked = {row["appointment_time"] for row in rows}
    return [slot for slot in ALL_SLOTS if slot not in booked]
