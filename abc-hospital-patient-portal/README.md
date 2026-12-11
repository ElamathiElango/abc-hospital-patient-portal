# ABC Hospital – Patient Portal

A learning project built with Python 3.11+, Flask, SQLite, HTML, CSS and JavaScript.

## Features
- Patient sign-up and login
- Password hashing
- Session-protected patient dashboard
- Active and cancelled appointment views
- Chat-based appointment booking
- Available-slot checking and duplicate-slot protection
- Patient-specific booking queries
- Blue-to-black gradient header, touch ripple / press / swipe-to-close animations
- "My bookings" floating window with full appointment details and cancel
- "Edit profile" floating window (name and mobile number)
- Hospital admin console: registered patients, each patient's appointments and next appointment
- Medical history section (empty until records are added by an authorized care team)

## Run in VS Code (Windows PowerShell)

```powershell
python -m venv .venv
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:5000

If PowerShell activation is blocked, use Command Prompt:
`.venv\Scripts\activate.bat`

## Create a hospital admin
Admins are not created from the sign-up page (anyone could sign up as admin). Create one from the terminal:

```powershell
python create_admin.py admin@abchospital.com
```
Then log in at `/login` with that email; you are taken to `/admin`. Running the script with an existing email promotes that account to admin.
Set a real secret before deployment: `$env:SECRET_KEY = "long-random-text"`.

## Passwords and changing hospital staff
- **Change my password:** patients use *My profile -> Change password*; admins use *Change password* in the header. The current password is required.
- **Admin accounts tab** (admin console): add a new admin for a new employee, reset another admin's password, or remove an admin's access when they leave. You cannot remove your own access.
- **Nobody can log in as admin?** Run `python reset_admin_password.py` on the server, enter the admin email and a new password.
- Passwords are stored only as hashes, so nobody (including admins) can view an existing password; it can only be reset.

## Test
1. Create an account at `/signup`.
2. You will be taken to the patient dashboard.
3. Use the chatbot on the right. Enter a service, a future date as YYYY-MM-DD, choose an available time, then type YES.
4. Refresh the dashboard to see the appointment.
5. Log out and log in again to verify the booking is associated with the same patient.
6. Cancel an appointment from the dashboard; it will appear under past appointments.

## Backend flow
- `templates/signup.html` and `templates/login.html` submit forms to Flask.
- `app.py` validates credentials and stores a user ID in the Flask session.
- `database/db.py` creates the users, bookings and medical_records tables.
- `templates/dashboard.html` displays patient-specific data queried by `app.py`.
- `static/dashboard.js` sends chat messages to `POST /api/chat`.
- `chatbot/chatbot_logic.py` manages the booking conversation.
- `appointments/availability.py` checks free demo slots.
- `static/password.js` and `templates/_password_modal.html` are the change-password window.
- `auth_utils.py` holds `login_required` and `admin_required`.
- `admin/routes.py` is the admin console (patients list, patient details API).
- `static/ui.js` is shared touch effects + floating windows; `static/admin.js` powers the admin page.
- `appointments/booking.py` inserts the booking linked to the logged-in user's ID.

## GitHub
Create an empty GitHub repository, then run:

```bash
git init
git add .
git commit -m "Build ABC Hospital patient portal"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/abc-hospital-patient-portal.git
git push -u origin main
```

Replace the URL with your own GitHub repository URL.

## Important security notice
This is a learning prototype, not a production healthcare system. Do not enter real patient medical information. Before real deployment, add CSRF protection, secure production secrets/cookies, HTTPS, rate limiting, stronger validation, access-controlled clinician/admin workflows, audit logging, backups, and privacy/legal compliance appropriate to your location. The medical-history page currently displays records only if they have been added to the database by a trusted, authorized process; there is no patient self-entry or clinician UI yet. Appointment slots are simple shared demo slots, not a real hospital scheduling integration.
