"""Outgoing email. SMTP when configured (SMTP_HOST set); otherwise the
message is written to the log, which is enough for local development but
means nothing actually reaches the user — set the SMTP_* variables for any
real deployment."""

import asyncio
import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)


def is_configured() -> bool:
    return bool(settings.SMTP_HOST)


def _send_sync(to: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as smtp:
        if settings.SMTP_STARTTLS:
            smtp.starttls()
        if settings.SMTP_USER:
            smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        smtp.send_message(message)


async def send_email(to: str, subject: str, body: str) -> bool:
    """Returns whether it was actually handed to an SMTP server. Never
    raises: a delivery failure is logged, not surfaced to the requester."""
    if not is_configured():
        logger.info("SMTP no configurado — correo para %s no enviado.\nAsunto: %s\n%s", to, subject, body)
        return False
    try:
        await asyncio.to_thread(_send_sync, to, subject, body)
        return True
    except (OSError, smtplib.SMTPException):
        logger.exception("No se pudo enviar el correo a %s", to)
        return False


# Strong references to in-flight sends: asyncio only keeps weak references
# to tasks, so an un-awaited one could be garbage-collected mid-send.
_pending_sends: set[asyncio.Task] = set()


def queue_email(to: str | None, subject: str, body: str) -> None:
    """Fire-and-forget send_email, for notices that go to many people at once
    (a cancelled class) or that shouldn't hold the request open while SMTP
    answers. A missing address is silently skipped."""
    if not to:
        return
    task = asyncio.create_task(send_email(to, subject, body))
    _pending_sends.add(task)
    task.add_done_callback(_pending_sends.discard)
