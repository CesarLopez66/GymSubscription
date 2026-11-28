import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.enums import ClassBookingStatus, ClassSessionStatus

_HEX_COLOR = r"^#[0-9a-fA-F]{6}$"


# --- Activity catalog -------------------------------------------------------


class ClassTypeBase(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None
    color: str | None = Field(default=None, pattern=_HEX_COLOR)
    default_capacity: int = Field(default=15, ge=1, le=500)
    default_duration_minutes: int = Field(default=60, ge=10, le=480)
    allow_guests: bool = False


class ClassTypeCreate(ClassTypeBase):
    is_active: bool = True


class ClassTypeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None
    color: str | None = Field(default=None, pattern=_HEX_COLOR)
    default_capacity: int | None = Field(default=None, ge=1, le=500)
    default_duration_minutes: int | None = Field(default=None, ge=10, le=480)
    allow_guests: bool | None = None
    is_active: bool | None = None


class ClassTypeRead(ClassTypeBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    is_active: bool
    created_at: datetime


# --- Sessions ---------------------------------------------------------------


class ClassSessionCreate(BaseModel):
    class_type_id: uuid.UUID
    branch_id: uuid.UUID | None = None
    instructor_id: uuid.UUID | None = None
    starts_at: datetime
    # Falls back to the activity's default duration/capacity.
    duration_minutes: int | None = Field(default=None, ge=10, le=480)
    capacity: int | None = Field(default=None, ge=1, le=500)
    room: str | None = Field(default=None, max_length=100)
    notes: str | None = None
    # How many extra weekly occurrences to create after the first one (0 =
    # a one-off class). All of them share one series_id.
    repeat_weeks: int = Field(default=0, ge=0, le=26)


class ClassSessionUpdate(BaseModel):
    instructor_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    starts_at: datetime | None = None
    duration_minutes: int | None = Field(default=None, ge=10, le=480)
    capacity: int | None = Field(default=None, ge=1, le=500)
    room: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class ClassSessionCancel(BaseModel):
    reason: str | None = Field(default=None, max_length=500)
    # Also cancel every later session of the same weekly series.
    include_following: bool = False


class ClassPersonRead(BaseModel):
    id: uuid.UUID
    full_name: str


class ClassSessionRead(BaseModel):
    id: uuid.UUID
    class_type_id: uuid.UUID
    class_type_name: str
    class_type_color: str | None
    allow_guests: bool
    branch_id: uuid.UUID | None
    branch_name: str | None
    instructor: ClassPersonRead | None
    series_id: uuid.UUID | None
    starts_at: datetime
    ends_at: datetime
    capacity: int
    room: str | None
    notes: str | None
    status: ClassSessionStatus
    cancel_reason: str | None
    booked_count: int
    waitlist_count: int
    # Only filled for a member viewing the calendar: their own live booking
    # in this session, if any.
    my_booking_id: uuid.UUID | None = None
    my_booking_status: ClassBookingStatus | None = None
    my_waitlist_position: int | None = None


# --- Bookings ---------------------------------------------------------------


class GuestInfo(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)


class StaffBookingCreate(BaseModel):
    """Staff adds someone to a session by hand: either an existing member or
    a walk-in guest."""

    user_id: uuid.UUID | None = None
    guest: GuestInfo | None = None


class AttendanceUpdate(BaseModel):
    status: ClassBookingStatus


class ClassBookingRead(BaseModel):
    id: uuid.UUID
    session_id: uuid.UUID
    user_id: uuid.UUID | None
    display_name: str
    email: str | None
    phone: str | None
    is_guest: bool
    status: ClassBookingStatus
    waitlist_position: int | None = None
    created_at: datetime


class MyClassBookingRead(BaseModel):
    """A booking as its owner sees it, with the session it belongs to."""

    id: uuid.UUID
    status: ClassBookingStatus
    waitlist_position: int | None
    session: ClassSessionRead


# --- Public (no account) ----------------------------------------------------


class PublicClassSessionRead(BaseModel):
    id: uuid.UUID
    class_type_name: str
    class_type_color: str | None
    description: str | None
    branch_name: str | None
    instructor_name: str | None
    starts_at: datetime
    ends_at: datetime
    room: str | None
    capacity: int
    spots_left: int
    waitlist_count: int


class PublicClassScheduleRead(BaseModel):
    gym_name: str
    primary_color: str | None
    secondary_color: str | None
    sessions: list[PublicClassSessionRead]


class PublicBookingRead(BaseModel):
    access_token: str
    status: ClassBookingStatus
    waitlist_position: int | None
    guest_name: str
    gym_name: str
    session: PublicClassSessionRead
    session_cancelled: bool
