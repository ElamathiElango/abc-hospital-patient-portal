from functools import wraps
from flask import session, redirect, url_for, abort
from database.db import get_db

def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login"))
        return view(*args, **kwargs)
    return wrapped

def is_admin(user_id):
    row = get_db().execute("SELECT role FROM users WHERE id = ?", (user_id,)).fetchone()
    return bool(row and row["role"] == "admin")

def admin_required(view):
    """Only hospital admins may open the view. Role is checked in the database every time."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login"))
        if not is_admin(session["user_id"]):
            abort(403)
        return view(*args, **kwargs)
    return wrapped
