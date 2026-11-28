"""Unauthenticated class sign-up for people outside the gym. The gym is
picked by its subdomain in the URL and becomes this request's RLS tenant,
so nothing here can reach another gym's rows. A guest's own booking is
reached only through the secret token in their confirmation email."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db, set_rls_context
from app.deps.rate_limit import rate_limit
from app.models.gym import Gym
from app.schemas.group_class import GuestInfo, PublicBookingRead, PublicClassScheduleRead
from app.services import group_class_service
from app.services.group_class_service import ClassConflictError, ClassNotFoundError, ClassValidationError
from app.services.gym_service import BLOCKED_GYM_STATUSES

router = APIRouter(prefix="/public/classes", tags=["public-classes"])

_booking_rate_limit = rate_limit("public_class_booking", settings.RATE_LIMIT_PUBLIC_CLASS_BOOKING)


async def _gym_by_subdomain(subdomain: str, db: AsyncSession = Depends(get_db)) -> Gym:
    result = await db.execute(select(Gym).where(Gym.subdomain == subdomain.lower()))
    gym = result.scalar_one_or_none()
    if gym is None or gym.status in BLOCKED_GYM_STATUSES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gimnasio no encontrado")
    await set_rls_context(db, gym_id=gym.id, is_superadmin=False)
    return gym


def _http(exc: Exception) -> HTTPException:
    if isinstance(exc, ClassNotFoundError):
        return HTTPException(status.HTTP_404_NOT_FOUND, str(exc))
    if isinstance(exc, ClassConflictError):
        return HTTPException(status.HTTP_409_CONFLICT, str(exc))
    return HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))


@router.get("/{subdomain}", response_model=PublicClassScheduleRead)
async def public_schedule(
    gym: Gym = Depends(_gym_by_subdomain), db: AsyncSession = Depends(get_db)
) -> PublicClassScheduleRead:
    return PublicClassScheduleRead(
        gym_name=gym.name,
        primary_color=gym.primary_color,
        secondary_color=gym.secondary_color,
        sessions=await group_class_service.list_public_sessions(db, gym),
    )


@router.post(
    "/{subdomain}/sessions/{session_id}/book",
    response_model=PublicBookingRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(_booking_rate_limit)],
)
async def public_book(
    session_id: uuid.UUID,
    payload: GuestInfo,
    gym: Gym = Depends(_gym_by_subdomain),
    db: AsyncSession = Depends(get_db),
) -> PublicBookingRead:
    try:
        booking = await group_class_service.book_as_guest(db, gym, session_id, payload)
    except (ClassNotFoundError, ClassConflictError, ClassValidationError) as exc:
        raise _http(exc) from exc
    return await group_class_service.public_booking_read(db, gym, booking)


@router.get("/{subdomain}/bookings/{token}", response_model=PublicBookingRead)
async def public_booking(
    token: str, gym: Gym = Depends(_gym_by_subdomain), db: AsyncSession = Depends(get_db)
) -> PublicBookingRead:
    try:
        booking = await group_class_service.get_booking_by_token(db, gym, token)
    except ClassNotFoundError as exc:
        raise _http(exc) from exc
    return await group_class_service.public_booking_read(db, gym, booking)


@router.post("/{subdomain}/bookings/{token}/cancel", response_model=PublicBookingRead)
async def public_cancel(
    token: str, gym: Gym = Depends(_gym_by_subdomain), db: AsyncSession = Depends(get_db)
) -> PublicBookingRead:
    try:
        booking = await group_class_service.get_booking_by_token(db, gym, token)
        await group_class_service.cancel_booking(db, booking, by_staff=False)
    except (ClassNotFoundError, ClassConflictError, ClassValidationError) as exc:
        raise _http(exc) from exc
    return await group_class_service.public_booking_read(db, gym, booking)
