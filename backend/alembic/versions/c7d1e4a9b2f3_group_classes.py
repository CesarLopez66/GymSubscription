"""group classes

Revision ID: c7d1e4a9b2f3
Revises: e5b8f2a9c3d7
Create Date: 2026-10-15 00:00:00.000000

Group classes (pilates, spinning, ...): the activity catalog
(``class_types``), each occurrence on the calendar (``class_sessions``) and
the spots people hold in them (``class_bookings`` — a member or an outside
guest with no account). Also adds the INSTRUCTOR staff role for whoever
teaches them. Every table is tenant-scoped with the same RLS policy as the
rest of the schema.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c7d1e4a9b2f3"
down_revision: Union[str, None] = "e5b8f2a9c3d7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLES = ("class_types", "class_sessions", "class_bookings")


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    ]


def upgrade() -> None:
    # Not used anywhere else in this migration, so it's safe inside the
    # same transaction (see e2a7c9f4d1b6).
    op.execute("ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'INSTRUCTOR'")

    op.create_table(
        "class_types",
        *_timestamps(),
        sa.Column("gym_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("color", sa.String(length=7), nullable=True),
        sa.Column("default_capacity", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("default_duration_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("allow_guests", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.UniqueConstraint("gym_id", "name", name="uq_class_types_gym_id_name"),
    )
    op.create_index("ix_class_types_gym_id", "class_types", ["gym_id"])

    op.create_table(
        "class_sessions",
        *_timestamps(),
        sa.Column("gym_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "class_type_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("class_types.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("branches.id", ondelete="SET NULL"), nullable=True),
        sa.Column("instructor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("series_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("capacity", sa.Integer(), nullable=False),
        sa.Column("room", sa.String(length=100), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "status",
            sa.Enum("SCHEDULED", "CANCELLED", name="class_session_status"),
            nullable=False,
            server_default="SCHEDULED",
        ),
        sa.Column("cancel_reason", sa.Text(), nullable=True),
    )
    op.create_index("ix_class_sessions_gym_id", "class_sessions", ["gym_id"])
    op.create_index("ix_class_sessions_class_type_id", "class_sessions", ["class_type_id"])
    op.create_index("ix_class_sessions_branch_id", "class_sessions", ["branch_id"])
    op.create_index("ix_class_sessions_instructor_id", "class_sessions", ["instructor_id"])
    op.create_index("ix_class_sessions_series_id", "class_sessions", ["series_id"])
    op.create_index("ix_class_sessions_gym_id_starts_at", "class_sessions", ["gym_id", "starts_at"])

    op.create_table(
        "class_bookings",
        *_timestamps(),
        sa.Column("gym_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("class_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
        sa.Column("guest_name", sa.String(length=150), nullable=True),
        sa.Column("guest_email", sa.String(length=255), nullable=True),
        sa.Column("guest_phone", sa.String(length=30), nullable=True),
        sa.Column(
            "status",
            sa.Enum("CONFIRMED", "WAITLISTED", "CANCELLED", "ATTENDED", "NO_SHOW", name="class_booking_status"),
            nullable=False,
        ),
        sa.Column("access_token", sa.String(length=64), nullable=False),
        sa.Column("reminder_24h_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reminder_2h_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "user_id IS NOT NULL OR (guest_name IS NOT NULL AND guest_email IS NOT NULL)",
            name="ck_class_bookings_member_or_guest",
        ),
    )
    op.create_index("ix_class_bookings_gym_id", "class_bookings", ["gym_id"])
    op.create_index("ix_class_bookings_session_id", "class_bookings", ["session_id"])
    op.create_index("ix_class_bookings_user_id", "class_bookings", ["user_id"])
    op.create_index("ix_class_bookings_access_token", "class_bookings", ["access_token"], unique=True)
    op.create_index(
        "uq_class_bookings_session_user_active",
        "class_bookings",
        ["session_id", "user_id"],
        unique=True,
        postgresql_where=sa.text("user_id IS NOT NULL AND status <> 'CANCELLED'"),
    )
    op.create_index(
        "uq_class_bookings_session_guest_active",
        "class_bookings",
        ["session_id", sa.text("lower(guest_email)")],
        unique=True,
        postgresql_where=sa.text("guest_email IS NOT NULL AND status <> 'CANCELLED'"),
    )

    for table in _TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"""
            CREATE POLICY tenant_isolation ON {table}
            USING (
                current_setting('app.is_superadmin', true) = 'true'
                OR gym_id = nullif(current_setting('app.current_gym_id', true), '')::uuid
            )
            WITH CHECK (
                current_setting('app.is_superadmin', true) = 'true'
                OR gym_id = nullif(current_setting('app.current_gym_id', true), '')::uuid
            )
            """
        )


def downgrade() -> None:
    for table in reversed(_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.drop_table(table)
    sa.Enum(name="class_booking_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="class_session_status").drop(op.get_bind(), checkfirst=True)
    # INSTRUCTOR stays in user_role — see e2a7c9f4d1b6 for why enum values
    # aren't dropped in a downgrade.
