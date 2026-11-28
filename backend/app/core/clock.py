"""The gym's local calendar.

Server and database both run in UTC, but every business rule here is about
the gym's own calendar day: a membership "ending today" must stay valid
until local midnight, not until 20:00 in Bolivia (UTC-4) when UTC already
rolls over. Anything that asks "what day is it" goes through local_today();
anything that buckets timestamps by day converts with local_day_sql().
"""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func
from sqlalchemy.sql.elements import ColumnElement

from app.core.config import settings

LOCAL_TZ = ZoneInfo(settings.APP_TIMEZONE)


def local_now() -> datetime:
    return datetime.now(LOCAL_TZ)


def local_today() -> date:
    return local_now().date()


def local_day_sql(column: ColumnElement) -> ColumnElement:
    """Truncates a timestamptz column to the local calendar day (a naive
    timestamp at local midnight), for GROUP BY day in the gym's timezone."""
    return func.date_trunc("day", func.timezone(settings.APP_TIMEZONE, column))
