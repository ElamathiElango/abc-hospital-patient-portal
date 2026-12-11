"""Create (or promote) a hospital admin account.

Usage:
    python create_admin.py                       # asks for details
    python create_admin.py admin@abchospital.com # asks for name + password
If the email already exists, that account is promoted to admin (password unchanged).
"""
import sys
import sqlite3
from getpass import getpass
from werkzeug.security import generate_password_hash
from database.db import DB_PATH, init_db

def main():
    init_db()
    email = (sys.argv[1] if len(sys.argv) > 1 else input("Admin email: ")).strip().lower()
    if not email:
        sys.exit("Email is required.")
    connection = sqlite3.connect(DB_PATH)
    existing = connection.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
    if existing:
        connection.execute("UPDATE users SET role = 'admin' WHERE id = ?", (existing[0],))
        connection.commit()
        print(f"{email} is now an admin.")
        return
    name = input("Full name: ").strip() or "Hospital Admin"
    password = getpass("Password (min 8 characters): ")
    if len(password) < 8:
        sys.exit("Password must be at least 8 characters.")
    connection.execute(
        "INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'admin')",
        (name, email, generate_password_hash(password)),
    )
    connection.commit()
    print(f"Admin account created for {email}. Log in at /login.")

if __name__ == "__main__":
    main()
