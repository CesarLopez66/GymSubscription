"""Integration tests for group classes (group_class_service): capacity and
waitlist, who may book, guest sign-up and the reminder job. Needs a real
Postgres, same as test_scheduler.py — skipped when it isn't reachable."""

import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import func, select, text

from app.core.database import AsyncSessionLocal, set_rls_context
from app.core.security import hash_password
from app.models.enums import ClassBookingStatus, SaaSPlanTier, SubscriptionStatus, UserRole
from app.models.group_class import ClassBooking, ClassSession, ClassType
from app.models.gym import Gym
from app.models.membership import Membership
from app.models.notification import Notification
from app.models.subscription import MemberSubscription
from app.models.user import User
from app.schemas.group_class import ClassSessionCreate, GuestInfo
from app.services import group_class_service
from app.services.group_class_service import ClassConflictError, ClassValidationError


async def _db_reachable() -> bool:
    try:
        async with AsyncSessionLocal() as db:
            await db.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.fixture
async def require_db():
    if not await _db_reachable():
        pytest.skip("Postgres is not reachable at settings.DATABASE_URL; skipping tests")


def _user(gym_id: uuid.UUID, name: str, roles: list[UserRole]) -> User:
    return User(
        gym_id=gym_id,
        email=f"{name}-{uuid.uuid4().hex[:6]}@example.com",
        password_hash=hash_password("Passw0rd!123"),
        roles=roles,
        first_name=name.capitalize(),
        last_name="Test",
    )


@pytest.fixture
async def gym_with_class(require_db):
    """A gym with one instructor, three members with a current plan, one
    without, and a members-only Pilates class tomorrow with 2 spots."""
    suffix = uuid.uuid4().hex[:8]
    async with AsyncSessionLocal() as db, db.begin():
        await set_rls_context(db, gym_id=None, is_superadmin=True)
        gym = Gym(
            name=f"Classes Gym {suffix}",
            subdomain=f"classes-gym-{suffix}",
            contact_email=f"gym-{suffix}@example.com",
            plan_tier=SaaSPlanTier.FREE,
        )
        db.add(gym)
        await db.flush()

        instructor = _user(gym.id, "instructor", [UserRole.INSTRUCTOR])
        members = [_user(gym.id, f"member{i}", [UserRole.MEMBER]) for i in range(3)]
        no_plan = _user(gym.id, "noplan", [UserRole.MEMBER])
        plan = Membership(gym_id=gym.id, name="Monthly", price=Decimal("100.00"), duration_days=30)
        db.add_all([instructor, *members, no_plan, plan])
        await db.flush()
        for member in members:
            db.add(
                MemberSubscription(
                    gym_id=gym.id,
                    user_id=member.id,
                    membership_id=plan.id,
                    start_date=date.today() - timedelta(days=5),
                    end_date=date.today() + timedelta(days=25),
                    status=SubscriptionStatus.ACTIVE,
                )
            )
        class_type = ClassType(gym_id=gym.id, name="Pilates", default_capacity=2, default_duration_minutes=50)
        db.add(class_type)
        await db.flush()

        sessions = await group_class_service.create_sessions(
            db,
            gym.id,
            ClassSessionCreate(
                class_type_id=class_type.id,
                instructor_id=instructor.id,
                starts_at=datetime.now(timezone.utc) + timedelta(days=1),
                repeat_weeks=1,
            ),
        )
        ctx = {
            "gym_id": gym.id,
            "subdomain": gym.subdomain,
            "class_type_id": class_type.id,
            "session_id": sessions[0].id,
            "series": [s.id for s in sessions],
            "instructor_id": instructor.id,
            "member_ids": [m.id for m in members],
            "no_plan_id": no_plan.id,
        }

    yield ctx

    async with AsyncSessionLocal() as db, db.begin():
        await set_rls_context(db, gym_id=None, is_superadmin=True)
        existing = (await db.execute(select(Gym).where(Gym.id == ctx["gym_id"]))).scalar_one_or_none()
        if existing is not None:
            await db.delete(existing)


async def _tenant_db(db, gym_id):
    await set_rls_context(db, gym_id=gym_id, is_superadmin=False)


async def _member(db, user_id) -> User:
    return (await db.execute(select(User).where(User.id == user_id))).scalar_one()


class TestGroupClasses:
    async def test_weekly_series_creates_sessions_and_notifies_instructor(self, gym_with_class):
        ctx = gym_with_class
        assert len(ctx["series"]) == 2
        async with AsyncSessionLocal() as db, db.begin():
            await _tenant_db(db, ctx["gym_id"])
            sessions = (
                await db.execute(select(ClassSession).where(ClassSession.id.in_(ctx["series"])))
            ).scalars().unique().all()
            assert sessions[0].series_id is not None and sessions[0].series_id == sessions[1].series_id
            assert {s.capacity for s in sessions} == {2}
            notified = await db.execute(
                select(func.count()).where(
                    Notification.user_id == ctx["instructor_id"], Notification.kind == "class_assigned"
                )
            )
            assert notified.scalar_one() == 1

    async def test_capacity_fills_then_waitlist_promotes_on_cancel(self, gym_with_class):
        ctx = gym_with_class
        async with AsyncSessionLocal() as db, db.begin():
            await _tenant_db(db, ctx["gym_id"])
            bookings = []
            for member_id in ctx["member_ids"]:
                member = await _member(db, member_id)
                bookings.append(
                    await group_class_service.book_as_member(db, ctx["gym_id"], ctx["session_id"], member)
                )
            assert [b.status for b in bookings] == [
                ClassBookingStatus.CONFIRMED,
                ClassBookingStatus.CONFIRMED,
                ClassBookingStatus.WAITLISTED,
            ]

            await group_class_service.cancel_booking(db, bookings[0], by_staff=False)
            await db.refresh(bookings[2])
            assert bookings[2].status == ClassBookingStatus.CONFIRMED
            promoted = await db.execute(
                select(func.count()).where(
                    Notification.user_id == ctx["member_ids"][2], Notification.kind == "class_waitlist_promoted"
                )
            )
            assert promoted.scalar_one() == 1

    async def test_double_booking_is_rejected(self, gym_with_class):
        ctx = gym_with_class
        async with AsyncSessionLocal() as db, db.begin():
            await _tenant_db(db, ctx["gym_id"])
            member = await _member(db, ctx["member_ids"][0])
            await group_class_service.book_as_member(db, ctx["gym_id"], ctx["session_id"], member)
            with pytest.raises(ClassConflictError):
                await group_class_service.book_as_member(db, ctx["gym_id"], ctx["session_id"], member)

    async def test_member_without_plan_needs_open_class(self, gym_with_class):
        ctx = gym_with_class
        async with AsyncSessionLocal() as db, db.begin():
            await _tenant_db(db, ctx["gym_id"])
            member = await _member(db, ctx["no_plan_id"])
            with pytest.raises(ClassValidationError):
                await group_class_service.book_as_member(db, ctx["gym_id"], ctx["session_id"], member)

            class_type = (
                await db.execute(select(ClassType).where(ClassType.id == ctx["class_type_id"]))
            ).scalar_one()
            class_type.allow_guests = True
            await db.flush()
            booking = await group_class_service.book_as_member(db, ctx["gym_id"], ctx["session_id"], member)
            assert booking.status == ClassBookingStatus.CONFIRMED

    async def test_guest_booking_only_on_open_classes(self, gym_with_class):
        ctx = gym_with_class
        guest = GuestInfo(name="Ana Externa", email="Ana@Example.com")
        async with AsyncSessionLocal() as db, db.begin():
            await _tenant_db(db, ctx["gym_id"])
            gym = (await db.execute(select(Gym).where(Gym.id == ctx["gym_id"]))).scalar_one()
            with pytest.raises(ClassValidationError):
                await group_class_service.book_as_guest(db, gym, ctx["session_id"], guest)

            class_type = (
                await db.execute(select(ClassType).where(ClassType.id == ctx["class_type_id"]))
            ).scalar_one()
            class_type.allow_guests = True
            await db.flush()
            booking = await group_class_service.book_as_guest(db, gym, ctx["session_id"], guest)
            assert booking.guest_email == "ana@example.com"
            assert (await group_class_service.get_booking_by_token(db, gym, booking.access_token)).id == booking.id
            # Same email (any casing) can't take a second spot.
            with pytest.raises(ClassConflictError):
                await group_class_service.book_as_guest(
                    db, gym, ctx["session_id"], GuestInfo(name="Ana", email="ANA@example.com")
                )

    async def test_cancel_series_cancels_following_sessions(self, gym_with_class):
        ctx = gym_with_class
        async with AsyncSessionLocal() as db, db.begin():
            await _tenant_db(db, ctx["gym_id"])
            cancelled = await group_class_service.cancel_sessions(
                db, ctx["gym_id"], ctx["session_id"], reason="Feriado", include_following=True
            )
            assert {s.id for s in cancelled} == set(ctx["series"])
            with pytest.raises(ClassValidationError):
                member = await _member(db, ctx["member_ids"][0])
                await group_class_service.book_as_member(db, ctx["gym_id"], ctx["session_id"], member)

    async def test_reminders_sent_once_per_window(self, gym_with_class):
        ctx = gym_with_class
        async with AsyncSessionLocal() as db, db.begin():
            await _tenant_db(db, ctx["gym_id"])
            member = await _member(db, ctx["member_ids"][0])
            booking = await group_class_service.book_as_member(db, ctx["gym_id"], ctx["session_id"], member)
            # Booked a day ahead — inside the 24 h window, so that reminder is
            # already covered by the confirmation.
            assert booking.reminder_24h_sent_at is not None
            booking.reminder_24h_sent_at = None
            booking_id = booking.id

        for _ in range(2):
            async with AsyncSessionLocal() as db, db.begin():
                await set_rls_context(db, gym_id=None, is_superadmin=True)
                await group_class_service.send_class_reminders(db)

        async with AsyncSessionLocal() as db, db.begin():
            await set_rls_context(db, gym_id=None, is_superadmin=True)
            booking = (await db.execute(select(ClassBooking).where(ClassBooking.id == booking_id))).scalar_one()
            assert booking.reminder_24h_sent_at is not None
            assert booking.reminder_2h_sent_at is None
            reminders = await db.execute(
                select(func.count()).where(
                    Notification.user_id == ctx["member_ids"][0], Notification.kind == "class_reminder"
                )
            )
            assert reminders.scalar_one() == 1
