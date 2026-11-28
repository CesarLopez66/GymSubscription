import uuid
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import local_today
from app.deps.pagination import PaginationParams, paginate
from app.models.enums import PaymentStatus, PaymentType, SubscriptionStatus
from app.models.payment import Payment
from app.models.subscription import MemberSubscription
from app.models.user import User
from app.schemas.subscription import SubscriptionCreate, SubscriptionUpdate
from app.services import promotion_service
from app.services.checkin_service import invalidate_checkin_cache
from app.services.db_helpers import get_or_404
from app.services.membership_service import get_membership


class SubscriptionNotFoundError(Exception):
    pass


class InvalidSubscriptionMemberError(Exception):
    pass


class MembershipInactiveError(Exception):
    pass


class PaymentAmountMismatchError(Exception):
    pass


async def _latest_valid_end(
    db: AsyncSession, gym_id: uuid.UUID, user_id: uuid.UUID
) -> date | None:
    """End date of the member's furthest-reaching subscription that still
    grants (or will grant) access — ACTIVE/PENDING and not yet over."""
    result = await db.execute(
        select(func.max(MemberSubscription.end_date)).where(
            MemberSubscription.gym_id == gym_id,
            MemberSubscription.user_id == user_id,
            MemberSubscription.status.in_([SubscriptionStatus.ACTIVE, SubscriptionStatus.PENDING]),
            MemberSubscription.end_date >= local_today(),
        )
    )
    return result.scalar_one_or_none()


async def create_subscription_row(
    db: AsyncSession,
    gym_id: uuid.UUID,
    user_id: uuid.UUID,
    membership_id: uuid.UUID,
    start_date: date,
    *,
    branch_id: uuid.UUID | None = None,
) -> MemberSubscription:
    """The MemberSubscription insert, with no payment attached — shared
    by the admin-recorded flow below (which creates a COMPLETED Payment in
    the same call) and payment_service.approve_payment (which is approving a
    Payment that already exists as a member-submitted claim)."""
    membership = await get_membership(db, gym_id, membership_id)
    if not membership.is_active:
        raise MembershipInactiveError(
            f"El plan '{membership.name}' está desactivado y no admite nuevas suscripciones"
        )

    # Renewing (or switching plans) while a subscription is still running
    # queues the new one right after it instead of cancelling it: paying
    # early must never cost the member the days they already paid for.
    latest_end = await _latest_valid_end(db, gym_id, user_id)
    if latest_end is not None and start_date <= latest_end:
        start_date = latest_end + timedelta(days=1)

    end_date = start_date + timedelta(days=membership.duration_days)
    status = SubscriptionStatus.ACTIVE if start_date <= local_today() else SubscriptionStatus.PENDING

    subscription = MemberSubscription(
        gym_id=gym_id,
        user_id=user_id,
        membership_id=membership_id,
        branch_id=branch_id,
        start_date=start_date,
        end_date=end_date,
        status=status,
    )
    db.add(subscription)
    await db.flush()
    await db.refresh(subscription)
    await invalidate_checkin_cache(gym_id, user_id)
    return subscription


async def create_subscription(
    db: AsyncSession, gym_id: uuid.UUID, processed_by_id: uuid.UUID, data: SubscriptionCreate
) -> MemberSubscription:
    member_result = await db.execute(
        select(User).where(User.id == data.user_id, User.gym_id == gym_id)
    )
    if member_result.scalar_one_or_none() is None:
        raise InvalidSubscriptionMemberError("Miembro no encontrado en este gimnasio")

    membership = await get_membership(db, gym_id, data.membership_id)
    if not membership.is_active:
        raise MembershipInactiveError(
            f"El plan '{membership.name}' está desactivado y no admite nuevas suscripciones"
        )

    promotion = await promotion_service.get_applicable_promotion(db, gym_id, data.membership_id)
    expected_amount = promotion_service.apply_discount(membership.price, promotion)
    if data.payment_amount != expected_amount:
        raise PaymentAmountMismatchError(
            f"El monto a cobrar debe ser exactamente {expected_amount} "
            f"({'con la promoción aplicada' if promotion else 'precio del plan'})"
        )

    subscription = await create_subscription_row(
        db, gym_id, data.user_id, data.membership_id, data.start_date, branch_id=data.branch_id
    )

    payment = Payment(
        gym_id=gym_id,
        user_id=data.user_id,
        subscription_id=subscription.id,
        branch_id=data.branch_id,
        processed_by_id=processed_by_id,
        payment_type=PaymentType.MEMBERSHIP,
        payment_method=data.payment_method,
        status=PaymentStatus.COMPLETED,
        amount=data.payment_amount,
        description=f"Suscripción a {membership.name}",
    )
    db.add(payment)
    await db.flush()

    return subscription


async def get_subscription(
    db: AsyncSession, gym_id: uuid.UUID, subscription_id: uuid.UUID
) -> MemberSubscription:
    return await get_or_404(
        db,
        MemberSubscription,
        SubscriptionNotFoundError,
        "Suscripción no encontrada",
        id=subscription_id,
        gym_id=gym_id,
    )
    return subscription


async def list_subscriptions(
    db: AsyncSession,
    gym_id: uuid.UUID,
    pagination: PaginationParams,
    *,
    user_id: uuid.UUID | None = None,
    branch_id: uuid.UUID | None = None,
) -> tuple[list[MemberSubscription], int]:
    base_query = select(MemberSubscription).where(MemberSubscription.gym_id == gym_id)
    if user_id is not None:
        base_query = base_query.where(MemberSubscription.user_id == user_id)
    if branch_id is not None:
        base_query = base_query.where(MemberSubscription.branch_id == branch_id)

    return await paginate(
        db,
        base_query,
        MemberSubscription.created_at.desc(),
        MemberSubscription.id,
        pagination=pagination,
    )


async def update_subscription(
    db: AsyncSession, gym_id: uuid.UUID, subscription_id: uuid.UUID, data: SubscriptionUpdate
) -> MemberSubscription:
    subscription = await get_subscription(db, gym_id, subscription_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(subscription, field, value)
    await db.flush()
    await db.refresh(subscription)
    await invalidate_checkin_cache(gym_id, subscription.user_id)
    return subscription
