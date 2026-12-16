import os
from datetime import datetime
from zoneinfo import ZoneInfo

TZ = ZoneInfo(os.getenv("HOSPITAL_TZ", "Asia/Kolkata"))


def now() -> datetime:
    """Hospital-local wall-clock time, stored as naive datetimes everywhere."""
    return datetime.now(TZ).replace(tzinfo=None, microsecond=0)


def today():
    return now().date()
