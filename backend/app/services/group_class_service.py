"""Group classes: activity catalog, the session calendar, bookings with a
waitlist, and every notice that goes with them.

Who gets told what:
- A member: in-app notification for everything (booked, moved up from the
  waitlist, rescheduled, cancelled, reminders 24 h and 2 h before), plus an
  email for the ones that need them to act or show up (all but the booking
  confirmation, which they just saw on screen).
- An outside guest (no account): email only, each with the link to their
  booking page where they can check their spot or cancel it.
- The instructor: in-app when a class is assigned to them, rescheduled or
  cancelled, and 2 h before each class with how many people are coming.
"""

import uuid
from collections.abc import Iterable
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import LOCAL_TZ, local_today
from app.core.config import settings
from app.models.branch import Branch
from app.models.enums import ClassBookingStatus, ClassSessionStatus, UserRole
from app.models.group_class import ACTIVE_BOOKING_STATUSES, ClassBooking, ClassSession, ClassType
from app.models.gym import Gym
from app.models.subscription import MemberSubscription, grants_access_on
from app.models.user import User
from app.schemas.group_class import (
    ClassBookingRead,
    ClassPersonRead,
    ClassSessionCreate,
    ClassSessionRead,
    ClassSessionUpdate,
    ClassTypeCreate,
    ClassTypeUpdate,
    GuestInfo,
    MyClassBookingRead,
    PublicBookingRead,
    PublicClassSessionRead,
)
from app.services import email_service, notification_service
from app.services.db_helpers import ensure_unique, get_or_404


class ClassNotFoundError(Exception):
    pass


class ClassValidationError(Exception):
    pass


class ClassConflictError(Exception):
    pass


# Roles that can be put in charge of a class.
INSTRUCTOR_ROLES = (UserRole.INSTRUCTOR, UserRole.TRAINER)
# A spot that's actually taken (vs. waiting for one).
_SEAT_STATUSES = (ClassBookingStatus.CONFIRMED, ClassBookingStatus.ATTENDED, ClassBookingStatus.NO_SHOW)
_LIVE_STATUSES = (ClassBookingStatus.CONFIRMED, ClassBookingStatus.WAITLISTED)
# How far ahead the public page (and its booking form) reaches.
PUBLIC_WINDOW_DAYS = 14
# Widest range a single calendar query may ask for.
MAX_RANGE_DAYS = 62

_WEEKDAYS = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    """A naive datetime from the client is read as the gym's local time."""
    return dt.replace(tzinfo=LOCAL_TZ) if dt.tzinfo is None else dt


def format_class_time(dt: datetime) -> str:
    """"jueves 16/10 a las 18:00", in the gym's timezone."""
    local = dt.astimezone(LOCAL_TZ)
    return f"{_WEEKDAYS[local.weekday()]} {local:%d/%m} a las {local:%H:%M}"


def _session_label(session: ClassSession) -> str:
    where = f" ({session.branch.name})" if session.branch is not None else ""
    return f"{session.class_type.name}{where}, {format_class_time(session.starts_at)}"


def guest_booking_url(subdomain: str, token: str) -> str:
    return f"{settings.FRONTEND_URL}/clases/{subdomain}/reserva/{token}"


# --- Activity catalog -------------------------------------------------------


async def create_class_type(db: AsyncSession, gym_id: uuid.UUID, data: ClassTypeCreate) -> ClassType:
    await ensure_unique(
        db, ClassType, ClassConflictError, "Ya existe una actividad con ese nombre", gym_id=gym_id, name=data.name
    )
    class_type = ClassType(gym_id=gym_id, **data.model_dump())
    db.add(class_type)
    await db.flush()
    await db.refresh(class_type)
    return class_type


async def get_class_type(db: AsyncSession, gym_id: uuid.UUID, class_type_id: uuid.UUID) -> ClassType:
    return await get_or_404(
        db, ClassType, ClassNotFoundError, "Actividad no encontrada", id=class_type_id, gym_id=gym_id
    )


async def list_class_types(db: AsyncSession, gym_id: uuid.UUID, *, only_active: bool) -> list[ClassType]:
    query = select(ClassType).where(ClassType.gym_id == gym_id)
    if only_active:
        query = query.where(ClassType.is_active.is_(True))
    result = await db.execute(query.order_by(ClassType.name))
    return list(result.scalars().all())


async def update_class_type(
    db: AsyncSession, gym_id: uuid.UUID, class_type_id: uuid.UUID, data: ClassTypeUpdate
) -> ClassType:
    class_type = await get_class_type(db, gym_id, class_type_id)
    update_data = data.model_dump(exclude_unset=True)
    if "name" in update_data:
        await ensure_unique(
            db,
            ClassType,
            ClassConflictError,
            "Ya existe una actividad con ese nombre",
            exclude_id=class_type.id,
            gym_id=gym_id,
            name=update_data["name"],
        )
    for field, value in update_data.items():
        setattr(class_type, field, value)
    await db.flush()
    await db.refresh(class_type)
    return class_type


# --- Instructors ------------------------------------------------------------


def _is_instructor_role(roles: Iterable[UserRole]) -> bool:
    return any(role in INSTRUCTOR_ROLES for role in roles)


async def list_instructors(db: AsyncSession, gym_id: uuid.UUID) -> list[User]:
    result = await db.execute(
        select(User)
        .where(
            User.gym_id == gym_id,
            User.is_active.is_(True),
            or_(*(User.roles.any(role) for role in INSTRUCTOR_ROLES)),
        )
        .order_by(User.first_name, User.last_name)
    )
    return list(result.scalars().all())


async def _ensure_instructor(db: AsyncSession, gym_id: uuid.UUID, instructor_id: uuid.UUID | None) -> User | None:
    if instructor_id is None:
        return None
    user = await get_or_404(
        db, User, ClassValidationError, "Instructor no encontrado en este gimnasio", id=instructor_id, gym_id=gym_id
    )
    if not user.is_active or not _is_instructor_role(user.roles):
        raise ClassValidationError("La persona elegida no es instructor ni entrenador activo")
    return user


async def _ensure_branch(db: AsyncSession, gym_id: uuid.UUID, branch_id: uuid.UUID | None) -> None:
    if branch_id is not None:
        await get_or_404(
            db, Branch, ClassValidationError, "Sucursal no encontrada en este gimnasio", id=branch_id, gym_id=gym_id
        )


async def _ensure_instructor_free(
    db: AsyncSession,
    gym_id: uuid.UUID,
    instructor_id: uuid.UUID | None,
    starts_at: datetime,
    ends_at: datetime,
    *,
    exclude_ids: Iterable[uuid.UUID] = (),
) -> None:
    if instructor_id is None:
        return
    query = select(ClassSession.starts_at).where(
        ClassSession.gym_id == gym_id,
        ClassSession.instructor_id == instructor_id,
        ClassSession.status == ClassSessionStatus.SCHEDULED,
        ClassSession.starts_at < ends_at,
        ClassSession.ends_at > starts_at,
    )
    exclude = list(exclude_ids)
    if exclude:
        query = query.where(ClassSession.id.not_in(exclude))
    clash = (await db.execute(query.limit(1))).scalar_one_or_none()
    if clash is not None:
        raise ClassConflictError(f"El instructor ya tiene otra clase el {format_class_time(clash)}")


# --- Sessions ---------------------------------------------------------------


async def _counts(db: AsyncSession, session_ids: list[uuid.UUID]) -> dict[uuid.UUID, tuple[int, int]]:
    """session_id -> (spots taken, people waitlisted)."""
    if not session_ids:
        return {}
    result = await db.execute(
        select(ClassBooking.session_id, ClassBooking.status, func.count())
        .where(ClassBooking.session_id.in_(session_ids), ClassBooking.status.in_(ACTIVE_BOOKING_STATUSES))
        .group_by(ClassBooking.session_id, ClassBooking.status)
    )
    counts: dict[uuid.UUID, list[int]] = {}
    for session_id, status, count in result.all():
        entry = counts.setdefault(session_id, [0, 0])
        if status == ClassBookingStatus.WAITLISTED:
            entry[1] += count
        else:
            entry[0] += count
    return {k: (v[0], v[1]) for k, v in counts.items()}


async def _waitlist_position(db: AsyncSession, booking: ClassBooking) -> int | None:
    if booking.status != ClassBookingStatus.WAITLISTED:
        return None
    ahead = await db.execute(
        select(func.count()).where(
            ClassBooking.session_id == booking.session_id,
            ClassBooking.status == ClassBookingStatus.WAITLISTED,
            or_(
                ClassBooking.created_at < booking.created_at,
                and_(ClassBooking.created_at == booking.created_at, ClassBooking.id < booking.id),
            ),
        )
    )
    return ahead.scalar_one() + 1


def _session_read(
    session: ClassSession,
    counts: dict[uuid.UUID, tuple[int, int]],
    *,
    my_booking: ClassBooking | None = None,
    my_position: int | None = None,
) -> ClassSessionRead:
    booked, waitlisted = counts.get(session.id, (0, 0))
    return ClassSessionRead(
        id=session.id,
        class_type_id=session.class_type_id,
        class_type_name=session.class_type.name,
        class_type_color=session.class_type.color,
        allow_guests=session.class_type.allow_guests,
        branch_id=session.branch_id,
        branch_name=session.branch.name if session.branch is not None else None,
        instructor=(
            ClassPersonRead(id=session.instructor.id, full_name=session.instructor.full_name)
            if session.instructor is not None
            else None
        ),
        series_id=session.series_id,
        starts_at=session.starts_at,
        ends_at=session.ends_at,
        capacity=session.capacity,
        room=session.room,
        notes=session.notes,
        status=session.status,
        cancel_reason=session.cancel_reason,
        booked_count=booked,
        waitlist_count=waitlisted,
        my_booking_id=my_booking.id if my_booking is not None else None,
        my_booking_status=my_booking.status if my_booking is not None else None,
        my_waitlist_position=my_position,
    )


async def session_reads(
    db: AsyncSession, sessions: list[ClassSession], *, viewer: User | None = None
) -> list[ClassSessionRead]:
    counts = await _counts(db, [s.id for s in sessions])
    mine: dict[uuid.UUID, ClassBooking] = {}
    if viewer is not None and sessions:
        result = await db.execute(
            select(ClassBooking).where(
                ClassBooking.user_id == viewer.id,
                ClassBooking.session_id.in_([s.id for s in sessions]),
                ClassBooking.status != ClassBookingStatus.CANCELLED,
            )
        )
        mine = {b.session_id: b for b in result.scalars().all()}
    reads = []
    for session in sessions:
        booking = mine.get(session.id)
        position = await _waitlist_position(db, booking) if booking is not None else None
        reads.append(_session_read(session, counts, my_booking=booking, my_position=position))
    return reads


async def get_session(db: AsyncSession, gym_id: uuid.UUID, session_id: uuid.UUID) -> ClassSession:
    return await get_or_404(
        db, ClassSession, ClassNotFoundError, "Clase no encontrada", id=session_id, gym_id=gym_id
    )


async def list_sessions(
    db: AsyncSession,
    gym_id: uuid.UUID,
    *,
    start: datetime,
    end: datetime,
    branch_id: uuid.UUID | None = None,
    instructor_id: uuid.UUID | None = None,
    class_type_id: uuid.UUID | None = None,
    only_scheduled: bool = False,
) -> list[ClassSession]:
    """`branch_id` keeps that branch's classes plus the gym-wide ones (no
    branch set), which every location shares."""
    start, end = _aware(start), _aware(end)
    if end <= start:
        raise ClassValidationError("El rango de fechas es inválido")
    if end - start > timedelta(days=MAX_RANGE_DAYS):
        raise ClassValidationError(f"El rango no puede superar {MAX_RANGE_DAYS} días")
    query = select(ClassSession).where(
        ClassSession.gym_id == gym_id, ClassSession.starts_at >= start, ClassSession.starts_at < end
    )
    if branch_id is not None:
        query = query.where(or_(ClassSession.branch_id == branch_id, ClassSession.branch_id.is_(None)))
    if instructor_id is not None:
        query = query.where(ClassSession.instructor_id == instructor_id)
    if class_type_id is not None:
        query = query.where(ClassSession.class_type_id == class_type_id)
    if only_scheduled:
        query = query.where(ClassSession.status == ClassSessionStatus.SCHEDULED)
    result = await db.execute(query.order_by(ClassSession.starts_at))
    return list(result.scalars().unique().all())


async def create_sessions(db: AsyncSession, gym_id: uuid.UUID, data: ClassSessionCreate) -> list[ClassSession]:
    class_type = await get_class_type(db, gym_id, data.class_type_id)
    if not class_type.is_active:
        raise ClassValidationError("La actividad está desactivada")
    await _ensure_branch(db, gym_id, data.branch_id)
    instructor = await _ensure_instructor(db, gym_id, data.instructor_id)

    first_start = _aware(data.starts_at)
    if first_start <= _utcnow():
        raise ClassValidationError("La clase debe programarse en el futuro")
    duration = timedelta(minutes=data.duration_minutes or class_type.default_duration_minutes)
    capacity = data.capacity or class_type.default_capacity
    series_id = uuid.uuid4() if data.repeat_weeks > 0 else None

    sessions: list[ClassSession] = []
    for week in range(data.repeat_weeks + 1):
        # Step in local wall-clock time so an 18:00 class stays at 18:00
        # even across a DST change.
        starts_at = first_start.astimezone(LOCAL_TZ) + timedelta(weeks=week)
        await _ensure_instructor_free(db, gym_id, data.instructor_id, starts_at, starts_at + duration)
        session = ClassSession(
            gym_id=gym_id,
            class_type_id=class_type.id,
            branch_id=data.branch_id,
            instructor_id=data.instructor_id,
            series_id=series_id,
            starts_at=starts_at,
            ends_at=starts_at + duration,
            capacity=capacity,
            room=data.room,
            notes=data.notes,
            status=ClassSessionStatus.SCHEDULED,
        )
        db.add(session)
        sessions.append(session)
    await db.flush()
    for session in sessions:
        await db.refresh(session)

    if instructor is not None:
        first = sessions[0]
        extra = f" y {len(sessions) - 1} semana(s) más" if len(sessions) > 1 else ""
        await notification_service.create_notification(
            db,
            gym_id=gym_id,
            user_id=instructor.id,
            kind="class_assigned",
            title=f"Nueva clase asignada: {class_type.name}",
            body=f"Darás {_session_label(first)}{extra}.",
            related_id=first.id,
        )
    return sessions


async def update_session(
    db: AsyncSession, gym_id: uuid.UUID, session_id: uuid.UUID, data: ClassSessionUpdate
) -> ClassSession:
    session = await get_session(db, gym_id, session_id)
    if session.status == ClassSessionStatus.CANCELLED:
        raise ClassValidationError("No se puede editar una clase cancelada")
    if session.ends_at <= _utcnow():
        raise ClassValidationError("No se puede editar una clase que ya terminó")

    update_data = data.model_dump(exclude_unset=True)
    old_start = session.starts_at
    old_instructor_id = session.instructor_id
    old_capacity = session.capacity

    if "branch_id" in update_data:
        await _ensure_branch(db, gym_id, update_data["branch_id"])
        session.branch_id = update_data["branch_id"]
    new_instructor = None
    if "instructor_id" in update_data:
        new_instructor = await _ensure_instructor(db, gym_id, update_data["instructor_id"])
        session.instructor_id = update_data["instructor_id"]

    duration = session.ends_at - session.starts_at
    if update_data.get("duration_minutes"):
        duration = timedelta(minutes=update_data["duration_minutes"])
    if update_data.get("starts_at"):
        new_start = _aware(update_data["starts_at"])
        if new_start <= _utcnow():
            raise ClassValidationError("La clase debe quedar en el futuro")
        session.starts_at = new_start
    session.ends_at = session.starts_at + duration

    if update_data.get("capacity"):
        counts = await _counts(db, [session.id])
        taken = counts.get(session.id, (0, 0))[0]
        if update_data["capacity"] < taken:
            raise ClassValidationError(
                f"Ya hay {taken} persona(s) confirmadas; el cupo no puede ser menor"
            )
        session.capacity = update_data["capacity"]
    for field in ("room", "notes"):
        if field in update_data:
            setattr(session, field, update_data[field])

    await _ensure_instructor_free(
        db, gym_id, session.instructor_id, session.starts_at, session.ends_at, exclude_ids=[session.id]
    )
    await db.flush()
    await db.refresh(session)

    if session.starts_at != old_start:
        # New time, new reminders.
        bookings = await _live_bookings(db, session.id)
        for booking in bookings:
            booking.reminder_24h_sent_at = None
            booking.reminder_2h_sent_at = None
            _mark_reminders_already_covered(booking, session)
            await _notify_booking_holder(
                db,
                booking,
                kind="class_rescheduled",
                title=f"Cambio de horario: {session.class_type.name}",
                body=(
                    f"Tu clase de {session.class_type.name} pasó del {format_class_time(old_start)} "
                    f"al {format_class_time(session.starts_at)}. Si ya no puedes asistir, cancela tu lugar "
                    "para dejárselo a otra persona."
                ),
                email=True,
            )
        await db.flush()
        if session.instructor_id is not None and session.instructor_id == old_instructor_id:
            await notification_service.create_notification(
                db,
                gym_id=gym_id,
                user_id=session.instructor_id,
                kind="class_rescheduled",
                title=f"Cambio de horario: {session.class_type.name}",
                body=f"Tu clase ahora es el {format_class_time(session.starts_at)}.",
                related_id=session.id,
            )

    if new_instructor is not None and new_instructor.id != old_instructor_id:
        await notification_service.create_notification(
            db,
            gym_id=gym_id,
            user_id=new_instructor.id,
            kind="class_assigned",
            title=f"Nueva clase asignada: {session.class_type.name}",
            body=f"Darás {_session_label(session)}.",
            related_id=session.id,
        )
    if old_instructor_id is not None and session.instructor_id != old_instructor_id:
        await notification_service.create_notification(
            db,
            gym_id=gym_id,
            user_id=old_instructor_id,
            kind="class_unassigned",
            title=f"Ya no darás {session.class_type.name}",
            body=f"La clase del {format_class_time(session.starts_at)} fue asignada a otra persona.",
            related_id=session.id,
        )

    if session.capacity > old_capacity:
        await _promote_waitlist(db, session)
    return session


async def cancel_sessions(
    db: AsyncSession,
    gym_id: uuid.UUID,
    session_id: uuid.UUID,
    *,
    reason: str | None,
    include_following: bool,
    branch_scope: uuid.UUID | None = None,
) -> list[ClassSession]:
    session = await get_session(db, gym_id, session_id)
    targets = [session]
    if include_following and session.series_id is not None:
        query = select(ClassSession).where(
            ClassSession.gym_id == gym_id,
            ClassSession.series_id == session.series_id,
            ClassSession.starts_at > session.starts_at,
        )
        if branch_scope is not None:
            query = query.where(ClassSession.branch_id == branch_scope)
        result = await db.execute(query)
        targets += list(result.scalars().unique().all())

    now = _utcnow()
    cancelled = []
    for target in targets:
        if target.status == ClassSessionStatus.CANCELLED or target.starts_at <= now:
            continue
        target.status = ClassSessionStatus.CANCELLED
        target.cancel_reason = reason
        cancelled.append(target)
    if not cancelled:
        raise ClassValidationError("No hay clases futuras por cancelar")
    await db.flush()

    why = f" Motivo: {reason}" if reason else ""
    for target in cancelled:
        for booking in await _live_bookings(db, target.id):
            await _notify_booking_holder(
                db,
                booking,
                kind="class_cancelled",
                title=f"Clase cancelada: {target.class_type.name}",
                body=f"Se canceló la clase de {target.class_type.name} del {format_class_time(target.starts_at)}.{why}",
                email=True,
            )
        if target.instructor_id is not None:
            await notification_service.create_notification(
                db,
                gym_id=gym_id,
                user_id=target.instructor_id,
                kind="class_cancelled",
                title=f"Clase cancelada: {target.class_type.name}",
                body=f"Se canceló tu clase del {format_class_time(target.starts_at)}.{why}",
                related_id=target.id,
            )
    return cancelled


# --- Bookings ---------------------------------------------------------------


async def _live_bookings(db: AsyncSession, session_id: uuid.UUID) -> list[ClassBooking]:
    result = await db.execute(
        select(ClassBooking).where(ClassBooking.session_id == session_id, ClassBooking.status.in_(_LIVE_STATUSES))
    )
    return list(result.scalars().unique().all())


async def list_session_bookings(db: AsyncSession, gym_id: uuid.UUID, session_id: uuid.UUID) -> list[ClassBookingRead]:
    await get_session(db, gym_id, session_id)
    result = await db.execute(
        select(ClassBooking)
        .where(ClassBooking.session_id == session_id, ClassBooking.status != ClassBookingStatus.CANCELLED)
        .order_by(ClassBooking.created_at, ClassBooking.id)
    )
    bookings = list(result.scalars().unique().all())
    reads = []
    position = 0
    for booking in bookings:
        if booking.status == ClassBookingStatus.WAITLISTED:
            position += 1
        reads.append(
            ClassBookingRead(
                id=booking.id,
                session_id=booking.session_id,
                user_id=booking.user_id,
                display_name=booking.display_name,
                email=booking.contact_email,
                phone=booking.user.phone if booking.user is not None else booking.guest_phone,
                is_guest=booking.is_guest,
                status=booking.status,
                waitlist_position=position if booking.status == ClassBookingStatus.WAITLISTED else None,
                created_at=booking.created_at,
            )
        )
    # Seated people first, then the waitlist in order.
    reads.sort(key=lambda r: (r.status == ClassBookingStatus.WAITLISTED, r.waitlist_position or 0))
    return reads


def _mark_reminders_already_covered(booking: ClassBooking, session: ClassSession) -> None:
    """A booking made (or moved) inside a reminder window doesn't need that
    reminder: the person just saw the class on screen."""
    lead = session.starts_at - _utcnow()
    now = _utcnow()
    if lead <= timedelta(hours=24):
        booking.reminder_24h_sent_at = now
    if lead <= timedelta(hours=2):
        booking.reminder_2h_sent_at = now


async def _lock_session(db: AsyncSession, session_id: uuid.UUID) -> None:
    """Serializes concurrent bookings of the same session so two people can
    never both take the last spot."""
    await db.execute(select(ClassSession.id).where(ClassSession.id == session_id).with_for_update())


async def _place_booking(
    db: AsyncSession,
    session: ClassSession,
    *,
    user: User | None = None,
    guest: GuestInfo | None = None,
) -> ClassBooking:
    if session.status == ClassSessionStatus.CANCELLED:
        raise ClassValidationError("Esta clase fue cancelada")
    if session.starts_at <= _utcnow():
        raise ClassValidationError("La clase ya comenzó; no admite más inscripciones")

    await _lock_session(db, session.id)

    duplicate = select(ClassBooking.id).where(
        ClassBooking.session_id == session.id, ClassBooking.status != ClassBookingStatus.CANCELLED
    )
    if user is not None:
        duplicate = duplicate.where(ClassBooking.user_id == user.id)
    else:
        assert guest is not None
        duplicate = duplicate.where(func.lower(ClassBooking.guest_email) == guest.email.lower())
    if (await db.execute(duplicate)).first() is not None:
        raise ClassConflictError("Ya tienes un lugar (o estás en lista de espera) en esta clase")

    counts = await _counts(db, [session.id])
    taken = counts.get(session.id, (0, 0))[0]
    status = ClassBookingStatus.CONFIRMED if taken < session.capacity else ClassBookingStatus.WAITLISTED

    booking = ClassBooking(
        gym_id=session.gym_id,
        session_id=session.id,
        user_id=user.id if user is not None else None,
        guest_name=guest.name if guest is not None else None,
        guest_email=str(guest.email).lower() if guest is not None else None,
        guest_phone=guest.phone if guest is not None else None,
        status=status,
    )
    _mark_reminders_already_covered(booking, session)
    db.add(booking)
    await db.flush()
    await db.refresh(booking)
    return booking


async def _member_has_current_plan(db: AsyncSession, gym_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    result = await db.execute(
        select(MemberSubscription.id).where(
            MemberSubscription.gym_id == gym_id,
            MemberSubscription.user_id == user_id,
            grants_access_on(local_today()),
        )
    )
    return result.first() is not None


async def _confirm_new_booking(db: AsyncSession, booking: ClassBooking, *, gym: Gym | None = None) -> None:
    session = booking.session
    if booking.status == ClassBookingStatus.CONFIRMED:
        title = f"Lugar confirmado: {session.class_type.name}"
        body = f"Tienes lugar en {_session_label(session)}. Te recordaremos antes de la clase."
    else:
        position = await _waitlist_position(db, booking)
        title = f"En lista de espera: {session.class_type.name}"
        body = (
            f"La clase del {format_class_time(session.starts_at)} está llena. Estás en el puesto {position} "
            "de la lista de espera; si se libera un lugar te avisamos al instante."
        )
    # Members just saw this on screen — the in-app copy is enough. A guest
    # needs the email: it carries the only link back to their booking.
    await _notify_booking_holder(db, booking, kind="class_booked", title=title, body=body, email=False, gym=gym)


async def book_as_member(db: AsyncSession, gym_id: uuid.UUID, session_id: uuid.UUID, member: User) -> ClassBooking:
    session = await get_session(db, gym_id, session_id)
    if not session.class_type.allow_guests and not await _member_has_current_plan(db, gym_id, member.id):
        raise ClassValidationError("Necesitas una membresía vigente para reservar esta clase")
    booking = await _place_booking(db, session, user=member)
    await _confirm_new_booking(db, booking)
    return booking


async def book_by_staff(
    db: AsyncSession,
    gym_id: uuid.UUID,
    session_id: uuid.UUID,
    *,
    user_id: uuid.UUID | None,
    guest: GuestInfo | None,
) -> ClassBooking:
    if (user_id is None) == (guest is None):
        raise ClassValidationError("Indica un miembro o los datos de un invitado (solo uno)")
    session = await get_session(db, gym_id, session_id)
    member = None
    if user_id is not None:
        member = await get_or_404(
            db, User, ClassValidationError, "Miembro no encontrado en este gimnasio", id=user_id, gym_id=gym_id
        )
        if UserRole.MEMBER not in member.roles:
            raise ClassValidationError("Solo se puede inscribir a miembros o invitados")
    booking = await _place_booking(db, session, user=member, guest=guest)
    await _confirm_new_booking(db, booking)
    return booking


async def _promote_waitlist(db: AsyncSession, session: ClassSession) -> None:
    """Fills every free spot from the waitlist, first come first served, and
    tells each promoted person right away."""
    if session.status != ClassSessionStatus.SCHEDULED or session.starts_at <= _utcnow():
        return
    await _lock_session(db, session.id)
    counts = await _counts(db, [session.id])
    free = session.capacity - counts.get(session.id, (0, 0))[0]
    if free <= 0:
        return
    result = await db.execute(
        select(ClassBooking)
        .where(ClassBooking.session_id == session.id, ClassBooking.status == ClassBookingStatus.WAITLISTED)
        .order_by(ClassBooking.created_at, ClassBooking.id)
        .limit(free)
    )
    for booking in result.scalars().unique().all():
        booking.status = ClassBookingStatus.CONFIRMED
        _mark_reminders_already_covered(booking, session)
        await _notify_booking_holder(
            db,
            booking,
            kind="class_waitlist_promoted",
            title=f"¡Se liberó un lugar! {session.class_type.name}",
            body=(
                f"Pasaste de la lista de espera a confirmado en {_session_label(session)}. "
                "Si ya no puedes asistir, cancela tu lugar para dejárselo a otra persona."
            ),
            email=True,
        )
    await db.flush()


async def get_booking(db: AsyncSession, gym_id: uuid.UUID, booking_id: uuid.UUID) -> ClassBooking:
    return await get_or_404(
        db, ClassBooking, ClassNotFoundError, "Reserva no encontrada", id=booking_id, gym_id=gym_id
    )


async def cancel_booking(db: AsyncSession, booking: ClassBooking, *, by_staff: bool) -> ClassBooking:
    if booking.status not in _LIVE_STATUSES:
        raise ClassValidationError("Esta reserva ya no está activa")
    session = booking.session
    if session.starts_at <= _utcnow() and not by_staff:
        raise ClassValidationError("La clase ya comenzó; no se puede cancelar la reserva")
    held_a_seat = booking.status == ClassBookingStatus.CONFIRMED
    booking.status = ClassBookingStatus.CANCELLED
    await db.flush()
    if by_staff:
        await _notify_booking_holder(
            db,
            booking,
            kind="class_booking_cancelled",
            title=f"Reserva cancelada: {session.class_type.name}",
            body=f"El gimnasio canceló tu lugar en {_session_label(session)}.",
            email=True,
        )
    if held_a_seat:
        await _promote_waitlist(db, session)
    return booking


async def set_attendance(db: AsyncSession, booking: ClassBooking, status: ClassBookingStatus) -> ClassBooking:
    if status not in _SEAT_STATUSES:
        raise ClassValidationError("Estado de asistencia inválido")
    if booking.status not in _SEAT_STATUSES:
        raise ClassValidationError("Solo se toma asistencia a personas con lugar confirmado")
    # Attendance opens a bit before the class so the instructor can check
    # people in at the door.
    if booking.session.starts_at - timedelta(minutes=30) > _utcnow():
        raise ClassValidationError("La asistencia se toma desde 30 minutos antes de la clase")
    booking.status = status
    await db.flush()
    await db.refresh(booking)
    return booking


async def list_my_bookings(db: AsyncSession, gym_id: uuid.UUID, member: User) -> list[MyClassBookingRead]:
    """The member's live bookings for classes that haven't ended yet, soonest
    first — cancelled classes included, so they see why one disappeared."""
    result = await db.execute(
        select(ClassBooking)
        .join(ClassSession, ClassSession.id == ClassBooking.session_id)
        .where(
            ClassBooking.gym_id == gym_id,
            ClassBooking.user_id == member.id,
            ClassBooking.status.in_(_LIVE_STATUSES),
            ClassSession.ends_at > _utcnow(),
        )
        .order_by(ClassSession.starts_at)
    )
    bookings = list(result.scalars().unique().all())
    sessions = [b.session for b in bookings]
    counts = await _counts(db, [s.id for s in sessions])
    reads = []
    for booking in bookings:
        position = await _waitlist_position(db, booking)
        reads.append(
            MyClassBookingRead(
                id=booking.id,
                status=booking.status,
                waitlist_position=position,
                session=_session_read(booking.session, counts, my_booking=booking, my_position=position),
            )
        )
    return reads


# --- Notices ----------------------------------------------------------------


async def _notify_booking_holder(
    db: AsyncSession,
    booking: ClassBooking,
    *,
    kind: str,
    title: str,
    body: str,
    email: bool,
    dedup_key: str | None = None,
    gym: Gym | None = None,
) -> None:
    """In-app for a member (plus email when `email`), always email for a
    guest — with the link back to their booking page."""
    if booking.user_id is not None:
        await notification_service.create_notification(
            db,
            gym_id=booking.gym_id,
            user_id=booking.user_id,
            kind=kind,
            title=title,
            body=body,
            related_id=booking.session_id,
            dedup_key=dedup_key,
        )
        if email and booking.user is not None:
            email_service.queue_email(booking.user.email, title, f"Hola {booking.user.first_name},\n\n{body}\n")
        return

    if gym is None:
        gym = await db.get(Gym, booking.gym_id)
    link = guest_booking_url(gym.subdomain, booking.access_token) if gym is not None else ""
    gym_name = gym.name if gym is not None else "el gimnasio"
    email_service.queue_email(
        booking.guest_email,
        f"{title} — {gym_name}",
        f"Hola {booking.guest_name},\n\n{body}\n\nConsulta o cancela tu reserva aquí:\n{link}\n\n{gym_name}\n",
    )


async def send_class_reminders(db: AsyncSession) -> int:
    """Run by the scheduler every few minutes (with superadmin RLS context).
    Each booking gets at most one reminder per window (24 h and 2 h before);
    the sent_at columns make reruns no-ops."""
    now = _utcnow()
    in_2h = now + timedelta(hours=2)
    result = await db.execute(
        select(ClassBooking)
        .join(ClassSession, ClassSession.id == ClassBooking.session_id)
        .where(
            ClassBooking.status == ClassBookingStatus.CONFIRMED,
            ClassSession.status == ClassSessionStatus.SCHEDULED,
            ClassSession.starts_at > now,
            ClassSession.starts_at <= now + timedelta(hours=24),
            or_(
                ClassBooking.reminder_24h_sent_at.is_(None),
                and_(ClassBooking.reminder_2h_sent_at.is_(None), ClassSession.starts_at <= in_2h),
            ),
        )
    )
    sent = 0
    for booking in result.scalars().unique().all():
        session = booking.session
        if session.starts_at <= in_2h:
            bucket = "2h"
            title = f"Tu clase empieza pronto: {session.class_type.name}"
            booking.reminder_2h_sent_at = now
            booking.reminder_24h_sent_at = booking.reminder_24h_sent_at or now
        else:
            bucket = "24h"
            title = f"Recordatorio: {session.class_type.name}"
            booking.reminder_24h_sent_at = now
        room = f" en {session.room}" if session.room else ""
        await _notify_booking_holder(
            db,
            booking,
            kind="class_reminder",
            title=title,
            body=(
                f"Te esperamos el {format_class_time(session.starts_at)}{room}. "
                "Si no vas a poder ir, cancela tu lugar para dejárselo a alguien de la lista de espera."
            ),
            email=True,
            dedup_key=f"class-reminder:{booking.id}:{bucket}",
        )
        sent += 1

    instructor_sessions = await db.execute(
        select(ClassSession).where(
            ClassSession.status == ClassSessionStatus.SCHEDULED,
            ClassSession.instructor_id.is_not(None),
            ClassSession.starts_at > now,
            ClassSession.starts_at <= in_2h,
        )
    )
    upcoming = list(instructor_sessions.scalars().unique().all())
    counts = await _counts(db, [s.id for s in upcoming])
    for session in upcoming:
        booked, waitlisted = counts.get(session.id, (0, 0))
        waiting = f" y {waitlisted} en lista de espera" if waitlisted else ""
        notification = await notification_service.create_notification(
            db,
            gym_id=session.gym_id,
            user_id=session.instructor_id,
            kind="class_reminder",
            title=f"Das {session.class_type.name} pronto",
            body=f"Tu clase es el {format_class_time(session.starts_at)}: {booked}/{session.capacity} inscritos{waiting}.",
            related_id=session.id,
            dedup_key=f"class-instructor-reminder:{session.id}:{session.starts_at.isoformat()}",
        )
        if notification is not None:
            sent += 1

    await db.flush()
    return sent


# --- Public page (no account) -----------------------------------------------


def _public_session_read(session: ClassSession, counts: dict[uuid.UUID, tuple[int, int]]) -> PublicClassSessionRead:
    booked, waitlisted = counts.get(session.id, (0, 0))
    return PublicClassSessionRead(
        id=session.id,
        class_type_name=session.class_type.name,
        class_type_color=session.class_type.color,
        description=session.class_type.description,
        branch_name=session.branch.name if session.branch is not None else None,
        instructor_name=session.instructor.full_name if session.instructor is not None else None,
        starts_at=session.starts_at,
        ends_at=session.ends_at,
        room=session.room,
        capacity=session.capacity,
        spots_left=max(0, session.capacity - booked),
        waitlist_count=waitlisted,
    )


async def list_public_sessions(db: AsyncSession, gym: Gym) -> list[PublicClassSessionRead]:
    now = _utcnow()
    result = await db.execute(
        select(ClassSession)
        .join(ClassType, ClassType.id == ClassSession.class_type_id)
        .where(
            ClassSession.gym_id == gym.id,
            ClassSession.status == ClassSessionStatus.SCHEDULED,
            ClassSession.starts_at > now,
            ClassSession.starts_at <= now + timedelta(days=PUBLIC_WINDOW_DAYS),
            ClassType.allow_guests.is_(True),
            ClassType.is_active.is_(True),
        )
        .order_by(ClassSession.starts_at)
    )
    sessions = list(result.scalars().unique().all())
    counts = await _counts(db, [s.id for s in sessions])
    return [_public_session_read(s, counts) for s in sessions]


async def book_as_guest(db: AsyncSession, gym: Gym, session_id: uuid.UUID, guest: GuestInfo) -> ClassBooking:
    session = await get_session(db, gym.id, session_id)
    if not session.class_type.allow_guests or not session.class_type.is_active:
        raise ClassValidationError("Esta clase no admite inscripciones externas")
    if session.starts_at > _utcnow() + timedelta(days=PUBLIC_WINDOW_DAYS):
        raise ClassValidationError("Las inscripciones para esta clase aún no están abiertas")
    booking = await _place_booking(db, session, guest=guest)
    await _confirm_new_booking(db, booking, gym=gym)
    return booking


async def get_booking_by_token(db: AsyncSession, gym: Gym, token: str) -> ClassBooking:
    return await get_or_404(
        db, ClassBooking, ClassNotFoundError, "Reserva no encontrada", access_token=token, gym_id=gym.id
    )


async def public_booking_read(db: AsyncSession, gym: Gym, booking: ClassBooking) -> PublicBookingRead:
    counts = await _counts(db, [booking.session_id])
    return PublicBookingRead(
        access_token=booking.access_token,
        status=booking.status,
        waitlist_position=await _waitlist_position(db, booking),
        guest_name=booking.display_name,
        gym_name=gym.name,
        session=_public_session_read(booking.session, counts),
        session_cancelled=booking.session.status == ClassSessionStatus.CANCELLED,
    )

