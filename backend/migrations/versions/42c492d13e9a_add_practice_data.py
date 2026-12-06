"""Store mock interview and retry details on the interview session."""

from alembic import op
import sqlalchemy as sa

revision = '42c492d13e9a'
down_revision = 'dc28bc07701f'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('interview_session', sa.Column('practice_data', sa.JSON(), nullable=True))


def downgrade():
    op.drop_column('interview_session', 'practice_data')
