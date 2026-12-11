"""Emergency password reset from the terminal (use when NO admin can log in).

Usage:
    python reset_admin_password.py
Anyone with access to this computer/folder can run it, so keep the server folder private.
If an admin can still log in, use the admin console instead: Admin accounts -> Reset password.
"""
import sqlite3
from getpass import getpass
from werkzeug.security import generate_password_hash
from database.db import DB_PATH, init_db

init_db()
email = input("Account email: ").strip().lower()
password = getpass("New password (min 8 characters): ")
if len(password) < 8:
    raise SystemExit("Password must be at least 8 characters.")
if password != getpass("Type it again to confirm: "):
    raise SystemExit("The passwords do not match. Nothing was changed.")
connection = sqlite3.connect(DB_PATH)
cursor = connection.execute(
    "UPDATE users SET password_hash = ? WHERE email = ?", (generate_password_hash(password), email)
)
connection.commit()
print("Password updated. You can log in now." if cursor.rowcount else "No account with that email. Nothing was changed.")
