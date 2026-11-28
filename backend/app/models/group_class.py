import secrets
import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, Enum, ForeignKey, Index, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.enums import ClassBookingStatus, ClassSessionStatus

# Statuses that hold (or wait for) a spot. CANCELLED frees it; ATTENDED and
# NO_SHOW are the after-the-fact outcome of a CONFIRMED booking and still
# count as "this person was on the list".
ACTIVE_BOOKING_STATUSES = (
    ClassBookingStatus.CONFIRMED,
    ClassBookingStatus.WAITLISTED,
    ClassBookingStatus.ATTENDED,
    ClassBookingStatus.NO_SHOW,
)


class ClassType(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A kind of group activity the gym offers (Pilates, Spinning, ...).
    Sessions copy its defaults (capacity, duration) when scheduled, so
    editing a type never silently changes classes already on the calendar."""

    __tablename__ = "class_types"
    __table_args__ = (UniqueConstraint("gym_id", "name", name="uq_class_types_gym_id_name"),)

    gym_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Hex "#rrggbb" used to tell activities apart on the calendar.
    color: Mapped[str | None] = mapped_column(String(7), nullable=True)
    default_capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=15)
    default_duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    # Whether people without a gym account (or members without a current
    # plan) can sign up through the public classes page.
    allow_guests: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class ClassSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """One concrete occurrence of a class on the calendar. A weekly class is
    stored as one row per week sharing a `series_id`, instead of a
    recurrence rule: every session can then be moved, re-staffed or
    cancelled on its own, and listing a week is a plain range query."""

    __tablename__ = "class_sessions"
    __table_args__ = (Index("ix_class_sessions_gym_id_starts_at", "gym_id", "starts_at"),)

    gym_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    class_type_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("class_types.id", ondelete="CASCADE"), nullable=False, index=True
    )
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True, index=True
    )
    instructor_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    series_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True, index=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    room: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[ClassSessionStatus] = mapped_column(
        Enum(ClassSessionStatus, name="class_session_status"),
        nullable=False,
        default=ClassSessionStatus.SCHEDULED,
    )
    cancel_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    class_type: Mapped[ClassType] = relationship(lazy="joined")
    instructor: Mapped["User | None"] = relationship(lazy="joined")
    branch: Mapped["Branch | None"] = relationship(lazy="joined")


class ClassBooking(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A spot (or a place in the waitlist) in one session, held either by a
    member (`user_id`) or by an outside guest (`guest_*`, no account)."""

    __tablename__ = "class_bookings"
    __table_args__ = (
        CheckConstraint(
            "user_id IS NOT NULL OR (guest_name IS NOT NULL AND guest_email IS NOT NULL)",
            name="ck_class_bookings_member_or_guest",
        ),
        # One live booking per person per session; a cancelled one doesn't
        # block booking again.
        Index(
            "uq_class_bookings_session_user_active",
            "session_id",
            "user_id",
            unique=True,
            postgresql_where=text("user_id IS NOT NULL AND status <> 'CANCELLED'"),
        ),
        Index(
            "uq_class_bookings_session_guest_active",
            "session_id",
            text("lower(guest_email)"),
            unique=True,
            postgresql_where=text("guest_email IS NOT NULL AND status <> 'CANCELLED'"),
        ),
    )

    gym_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("class_sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    guest_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    guest_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    guest_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    status: Mapped[ClassBookingStatus] = mapped_column(
        Enum(ClassBookingStatus, name="class_booking_status"), nullable=False
    )
    # Secret in the guest's confirmation email link: lets them view and
    # cancel their spot without an account.
    access_token: Mapped[str] = mapped_column(
        String(64), unique=True, index=True, nullable=False, default=lambda: secrets.token_urlsafe(32)
    )
    reminder_24h_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reminder_2h_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    session: Mapped[ClassSession] = relationship(lazy="joined")
    user: Mapped["User | None"] = relationship(lazy="joined")

    @property
    def display_name(self) -> str:
        if self.user is not None:
            return self.user.full_name
        return self.guest_name or "Invitado"

    @property
    def contact_email(self) -> str | None:
        return self.user.email if self.user is not None else self.guest_email

    @property
    def is_guest(self) -> bool:
        return self.user_id is None
