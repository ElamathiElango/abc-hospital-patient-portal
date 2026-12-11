from datetime import date, datetime
from appointments.availability import available_slots
from appointments.booking import create_booking

class ChatbotSession:
    def __init__(self, user_id):
        self.user_id = user_id
        self.step = "menu"
        self.details = {}

    def handle(self, message):
        text = message.strip()
        lower = text.lower()

        if lower in {"restart", "start over", "reset", "menu"}:
            self.__init__(self.user_id)
            return {"reply": "Sure. I can help you book an appointment. What service do you need?"}

        if self.step == "menu":
            self.details["service"] = text
            self.step = "date"
            return {"reply": "Which date would you prefer? Please use YYYY-MM-DD (for example, 2026-12-15)."}

        if self.step == "date":
            try:
                chosen = datetime.strptime(text, "%Y-%m-%d").date()
                if chosen < date.today():
                    return {"reply": "That date is in the past. Please choose today or a future date."}
            except ValueError:
                return {"reply": "Please enter the date as YYYY-MM-DD."}
            self.details["appointment_date"] = text
            self.slots = available_slots(text)
            if not self.slots:
                return {"reply": "No slots are available on that date. Please enter another date."}
            self.step = "time"
            return {"reply": "Available times: " + ", ".join(self.slots) + ". Which time would you like?"}

        if self.step == "time":
            if text not in self.slots:
                return {"reply": "Please choose one of these times: " + ", ".join(self.slots)}
            self.details["appointment_time"] = text
            self.step = "confirm"
            return {"reply": (
                f"Please confirm:\nService: {self.details['service']}\n"
                f"Date: {self.details['appointment_date']}\nTime: {text}\n\n"
                "Type YES to confirm or NO to restart."
            )}

        if self.step == "confirm":
            if lower == "yes":
                try:
                    booking = create_booking(self.user_id, self.details)
                except ValueError as exc:
                    self.step = "date"
                    return {"reply": str(exc) + " Please enter another date."}
                self.__init__(self.user_id)
                return {"reply": f"Your appointment is confirmed! Booking ID: #{booking['id']}. You can see it on your dashboard.", "booking": booking}
            if lower == "no":
                self.__init__(self.user_id)
                return {"reply": "No problem. What service would you like to book?"}
            return {"reply": "Please type YES to confirm or NO to restart."}

        self.__init__(self.user_id)
        return {"reply": "What service would you like to book?"}
