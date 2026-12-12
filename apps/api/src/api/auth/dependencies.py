from fastapi import Request

from api.auth.jwks import AuthenticatedUser, JWKSClient
from api.schemas.errors import AuthServiceUnavailableError, UnauthorizedError


async def get_current_user(request: Request) -> AuthenticatedUser:
    """FastAPI dependency that validates the Bearer ES256 JWT before any DB checkout."""
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        raise UnauthorizedError("Missing Authorization header.")

    parts = auth_header.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise UnauthorizedError("Malformed Authorization header.")

    token = parts[1].strip()
    jwks_client: JWKSClient | None = getattr(request.app.state, "jwks_client", None)
    if jwks_client is None:
        raise AuthServiceUnavailableError("JWKS client is not initialized.")

    return await jwks_client.verify_token(token)
