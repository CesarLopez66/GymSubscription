import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.deps.auth import get_current_active_user, get_effective_branch_id, get_tenant_gym_id, require_role
from app.models.enums import UserRole
from app.models.group_class import ClassBooking, ClassSession
from app.models.user import User
from app.schemas.group_class import (
    AttendanceUpdate,
    ClassBookingRead,
    ClassPersonRead,
    ClassSessionCancel,
    ClassSessionCreate,
    ClassSessionRead,
    ClassSessionUpdate,
    ClassTypeCreate,
    ClassTypeRead,
    ClassTypeUpdate,
    MyClassBookingRead,
    StaffBookingCreate,
)
from app.services import group_class_service
from app.services.group_class_service import ClassConflictError, ClassNotFoundError, ClassValidationError

router = APIRouter(prefix="/classes", tags=["classes"])

require_gym_admin = require_role([UserRole.GYM_ADMIN])
# Who schedules, edits and cancels classes. A BRANCH_MANAGER only within
# their own branch (see _ensure_can_manage).
require_manager = require_role([UserRole.GYM_ADMIN, UserRole.BRANCH_MANAGER])
# Who may open a class's roster / take attendance at all; whether it's
# *this* class is checked per session in _ensure_can_run.
require_staff = require_role(
    [UserRole.GYM_ADMIN, UserRole.BRANCH_MANAGER, UserRole.INSTRUCTOR, UserRole.TRAINER]
)
require_member = require_role([UserRole.MEMBER])


def _http(exc: Exception) -> HTTPException:
    if isinstance(exc, ClassNotFoundError):
        return HTTPException(status.HTTP_404_NOT_FOUND, str(exc))
    if isinstance(exc, ClassConflictError):
        return HTTPException(status.HTTP_409_CONFLICT, str(exc))
    return HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))


_ERRORS = (ClassNotFoundError, ClassConflictError, ClassValidationError)


def _ensure_can_manage(user: User, session: ClassSession, effective_branch: uuid.UUID | None) -> None:
    if UserRole.GYM_ADMIN in user.roles:
        return
    if UserRole.BRANCH_MANAGER in user.roles and session.branch_id == effective_branch:
        return
    # 404, not 403: a scoped manager can't probe other branches' classes.
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Clase no encontrada")


def _ensure_can_run(user: User, session: ClassSession, effective_branch: uuid.UUID | None) -> None:
    """The class's own instructor, or someone who could manage it."""
    if session.instructor_id == user.id:
        return
    _ensure_can_manage(user, session, effective_branch)


# --- Activity catalog -------------------------------------------------------


@router.get("/types", response_model=list[ClassTypeRead])
async def list_class_types(
    include_inactive: bool = False,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    current_user: User = Depends(get_current_active_user),
) -> list[ClassTypeRead]:
    only_active = not (include_inactive and UserRole.GYM_ADMIN in current_user.roles)
    types = await group_class_service.list_class_types(db, gym_id, only_active=only_active)
    return [ClassTypeRead.model_validate(t) for t in types]


@router.post("/types", response_model=ClassTypeRead, status_code=status.HTTP_201_CREATED)
async def create_class_type(
    payload: ClassTypeCreate,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    _: User = Depends(require_gym_admin),
) -> ClassTypeRead:
    try:
        class_type = await group_class_service.create_class_type(db, gym_id, payload)
    except _ERRORS as exc:
        raise _http(exc) from exc
    return ClassTypeRead.model_validate(class_type)


@router.patch("/types/{class_type_id}", response_model=ClassTypeRead)
async def update_class_type(
    class_type_id: uuid.UUID,
    payload: ClassTypeUpdate,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    _: User = Depends(require_gym_admin),
) -> ClassTypeRead:
    try:
        class_type = await group_class_service.update_class_type(db, gym_id, class_type_id, payload)
    except _ERRORS as exc:
        raise _http(exc) from exc
    return ClassTypeRead.model_validate(class_type)


@router.get("/instructors", response_model=list[ClassPersonRead])
async def list_instructors(
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    _: User = Depends(require_manager),
) -> list[ClassPersonRead]:
    users = await group_class_service.list_instructors(db, gym_id)
    return [ClassPersonRead(id=u.id, full_name=u.full_name) for u in users]


# --- Calendar ---------------------------------------------------------------


@router.get("/sessions", response_model=list[ClassSessionRead])
async def list_sessions(
    start: datetime,
    end: datetime,
    branch_id: uuid.UUID | None = None,
    instructor_id: uuid.UUID | None = None,
    class_type_id: uuid.UUID | None = None,
    mine: bool = Query(default=False, description="Solo las clases que doy yo"),
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    effective_branch: uuid.UUID | None = Depends(get_effective_branch_id),
    current_user: User = Depends(get_current_active_user),
) -> list[ClassSessionRead]:
    is_member = UserRole.MEMBER in current_user.roles
    try:
        sessions = await group_class_service.list_sessions(
            db,
            gym_id,
            start=start,
            end=end,
            branch_id=effective_branch if effective_branch is not None else branch_id,
            instructor_id=current_user.id if mine else instructor_id,
            class_type_id=class_type_id,
        )
    except _ERRORS as exc:
        raise _http(exc) from exc
    return await group_class_service.session_reads(db, sessions, viewer=current_user if is_member else None)


@router.post("/sessions", response_model=list[ClassSessionRead], status_code=status.HTTP_201_CREATED)
async def create_sessions(
    payload: ClassSessionCreate,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    effective_branch: uuid.UUID | None = Depends(get_effective_branch_id),
    _: User = Depends(require_manager),
) -> list[ClassSessionRead]:
    if effective_branch is not None:
        payload = payload.model_copy(update={"branch_id": effective_branch})
    try:
        sessions = await group_class_service.create_sessions(db, gym_id, payload)
    except _ERRORS as exc:
        raise _http(exc) from exc
    return await group_class_service.session_reads(db, sessions)


async def _load_session(db: AsyncSession, gym_id: uuid.UUID, session_id: uuid.UUID) -> ClassSession:
    try:
        return await group_class_service.get_session(db, gym_id, session_id)
    except ClassNotFoundError as exc:
        raise _http(exc) from exc


@router.patch("/sessions/{session_id}", response_model=ClassSessionRead)
async def update_session(
    session_id: uuid.UUID,
    payload: ClassSessionUpdate,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    effective_branch: uuid.UUID | None = Depends(get_effective_branch_id),
    current_user: User = Depends(require_manager),
) -> ClassSessionRead:
    session = await _load_session(db, gym_id, session_id)
    _ensure_can_manage(current_user, session, effective_branch)
    if effective_branch is not None:
        payload = payload.model_copy(update={"branch_id": effective_branch})
    try:
        session = await group_class_service.update_session(db, gym_id, session_id, payload)
    except _ERRORS as exc:
        raise _http(exc) from exc
    return (await group_class_service.session_reads(db, [session]))[0]


@router.post("/sessions/{session_id}/cancel", response_model=list[ClassSessionRead])
async def cancel_session(
    session_id: uuid.UUID,
    payload: ClassSessionCancel,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    effective_branch: uuid.UUID | None = Depends(get_effective_branch_id),
    current_user: User = Depends(require_manager),
) -> list[ClassSessionRead]:
    session = await _load_session(db, gym_id, session_id)
    _ensure_can_manage(current_user, session, effective_branch)
    try:
        cancelled = await group_class_service.cancel_sessions(
            db,
            gym_id,
            session_id,
            reason=payload.reason,
            include_following=payload.include_following,
            branch_scope=effective_branch,
        )
    except _ERRORS as exc:
        raise _http(exc) from exc
    return await group_class_service.session_reads(db, cancelled)


# --- Roster & attendance ----------------------------------------------------


@router.get("/sessions/{session_id}/bookings", response_model=list[ClassBookingRead])
async def list_session_bookings(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    effective_branch: uuid.UUID | None = Depends(get_effective_branch_id),
    current_user: User = Depends(require_staff),
) -> list[ClassBookingRead]:
    session = await _load_session(db, gym_id, session_id)
    _ensure_can_run(current_user, session, effective_branch)
    return await group_class_service.list_session_bookings(db, gym_id, session_id)


@router.post(
    "/sessions/{session_id}/bookings", response_model=ClassBookingRead, status_code=status.HTTP_201_CREATED
)
async def add_booking(
    session_id: uuid.UUID,
    payload: StaffBookingCreate,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    effective_branch: uuid.UUID | None = Depends(get_effective_branch_id),
    current_user: User = Depends(require_staff),
) -> ClassBookingRead:
    """Staff signs someone up by hand — a member at the front desk, or a
    walk-in guest."""
    session = await _load_session(db, gym_id, session_id)
    _ensure_can_run(current_user, session, effective_branch)
    try:
        booking = await group_class_service.book_by_staff(
            db, gym_id, session_id, user_id=payload.user_id, guest=payload.guest
        )
    except _ERRORS as exc:
        raise _http(exc) from exc
    roster = await group_class_service.list_session_bookings(db, gym_id, session_id)
    return next(r for r in roster if r.id == booking.id)


async def _load_booking(db: AsyncSession, gym_id: uuid.UUID, booking_id: uuid.UUID) -> ClassBooking:
    try:
        return await group_class_service.get_booking(db, gym_id, booking_id)
    except ClassNotFoundError as exc:
        raise _http(exc) from exc


@router.post("/bookings/{booking_id}/attendance", status_code=status.HTTP_204_NO_CONTENT)
async def set_attendance(
    booking_id: uuid.UUID,
    payload: AttendanceUpdate,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    effective_branch: uuid.UUID | None = Depends(get_effective_branch_id),
    current_user: User = Depends(require_staff),
) -> None:
    booking = await _load_booking(db, gym_id, booking_id)
    _ensure_can_run(current_user, booking.session, effective_branch)
    try:
        await group_class_service.set_attendance(db, booking, payload.status)
    except _ERRORS as exc:
        raise _http(exc) from exc


@router.post("/bookings/{booking_id}/cancel", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_booking(
    booking_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    effective_branch: uuid.UUID | None = Depends(get_effective_branch_id),
    current_user: User = Depends(get_current_active_user),
) -> None:
    """A member cancels their own spot; staff can drop anyone from a class
    they run."""
    booking = await _load_booking(db, gym_id, booking_id)
    own = booking.user_id == current_user.id
    if not own:
        if UserRole.MEMBER in current_user.roles:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Reserva no encontrada")
        _ensure_can_run(current_user, booking.session, effective_branch)
    try:
        await group_class_service.cancel_booking(db, booking, by_staff=not own)
    except _ERRORS as exc:
        raise _http(exc) from exc


# --- Member self-service ----------------------------------------------------


@router.post("/sessions/{session_id}/book", response_model=ClassSessionRead, status_code=status.HTTP_201_CREATED)
async def book_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    current_user: User = Depends(require_member),
) -> ClassSessionRead:
    try:
        booking = await group_class_service.book_as_member(db, gym_id, session_id, current_user)
    except _ERRORS as exc:
        raise _http(exc) from exc
    return (await group_class_service.session_reads(db, [booking.session], viewer=current_user))[0]


@router.get("/my-bookings", response_model=list[MyClassBookingRead])
async def my_bookings(
    db: AsyncSession = Depends(get_db),
    gym_id: uuid.UUID = Depends(get_tenant_gym_id),
    current_user: User = Depends(require_member),
) -> list[MyClassBookingRead]:
    return await group_class_service.list_my_bookings(db, gym_id, current_user)
