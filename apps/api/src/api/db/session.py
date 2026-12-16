import json
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import Depends, Request
from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool

from api.auth.dependencies import get_current_user
from api.auth.jwks import AuthenticatedUser
from api.config import Settings


def create_db_pool(settings: Settings) -> AsyncConnectionPool:
    """Build a bounded psycopg async pool configured for Supavisor & statement timeouts."""
    return AsyncConnectionPool(
        conninfo=settings.database_url,
        open=False,
        min_size=settings.db_pool_min_size,
        max_size=settings.db_pool_max_size,
        timeout=settings.db_pool_timeout_seconds,
        kwargs={
            "prepare_threshold": None,
            "options": "-c statement_timeout=5000",
        },
    )


async def get_authenticated_db(
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AsyncIterator[AsyncConnection[Any]]:
    """Checkout a pooled connection inside a transaction scoped with PostgreSQL RLS claims."""
    pool: AsyncConnectionPool = request.app.state.db_pool
    claims_json = json.dumps(
        {
            "sub": str(user.user_id),
            "role": "authenticated",
            "aud": user.aud,
        }
    )

    async with pool.connection() as conn, conn.transaction():
        await conn.execute(
            "SELECT pg_catalog.set_config('request.jwt.claims', %s, true), "
            "pg_catalog.set_config('request.jwt.claim.sub', %s, true)",
            (claims_json, str(user.user_id)),
        )
        await conn.execute("SET LOCAL ROLE authenticated")
        yield conn


# Function scope commits before the response is sent, so a failed commit reaches the
# client as an error instead of a success. Routes must use this alias.
AuthenticatedDb = Annotated[
    AsyncConnection[Any], Depends(get_authenticated_db, scope="function")
]
