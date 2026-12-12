import asyncio
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any
from uuid import UUID

import httpx
import jwt

from api.config import Settings
from api.schemas.errors import AuthServiceUnavailableError, UnauthorizedError


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    """Verified identity extracted from a Supabase ES256 JWT."""

    user_id: UUID
    role: str
    aud: str
    raw_claims: dict[str, Any]


class JWKSClient:
    """Bounded async ES256 JWKS verifier with singleflight lock, TTL, and unknown-kid cooldown."""

    def __init__(
        self,
        *,
        jwks_url: str,
        issuer: str,
        audience: str = "authenticated",
        cache_ttl_seconds: int = 600,
        unknown_kid_cooldown_seconds: int = 60,
        http_timeout_seconds: float = 5.0,
        http_client: httpx.AsyncClient | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._jwks_url = jwks_url
        self._issuer = issuer
        self._audience = audience
        self._cache_ttl_seconds = cache_ttl_seconds
        self._unknown_kid_cooldown_seconds = unknown_kid_cooldown_seconds
        self._clock = clock

        self._owns_client = http_client is None
        self._http_client = (
            http_client
            if http_client is not None
            else httpx.AsyncClient(timeout=http_timeout_seconds, transport=transport)
        )

        self._lock = asyncio.Lock()
        self._jwk_set: jwt.PyJWKSet | None = None
        self._fetched_at: float | None = None
        self._last_unknown_kid_refetch_at: float | None = None

    @classmethod
    def from_settings(
        cls,
        settings: Settings,
        *,
        http_client: httpx.AsyncClient | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> "JWKSClient":
        return cls(
            jwks_url=settings.jwks_url,
            issuer=settings.supabase_jwt_issuer,
            audience=settings.supabase_jwt_audience,
            cache_ttl_seconds=settings.jwks_cache_ttl_seconds,
            unknown_kid_cooldown_seconds=settings.jwks_unknown_kid_cooldown_seconds,
            http_client=http_client,
            transport=transport,
            clock=clock,
        )

    async def aclose(self) -> None:
        if self._owns_client:
            await self._http_client.aclose()

    async def verify_token(self, token: str) -> AuthenticatedUser:
        """Verify an ES256 Bearer JWT and return the authenticated user claims."""
        try:
            header = jwt.get_unverified_header(token)
        except jwt.InvalidTokenError as exc:
            raise UnauthorizedError("Invalid authentication token.") from exc

        if header.get("alg") != "ES256":
            raise UnauthorizedError("Unsupported token signing algorithm.")

        kid = header.get("kid")
        if not isinstance(kid, str) or not kid.strip():
            raise UnauthorizedError("Token header is missing a valid key ID.")

        signing_key = await self._get_signing_key(kid)

        try:
            claims: dict[str, Any] = jwt.decode(
                token,
                key=signing_key.key,
                algorithms=["ES256"],
                issuer=self._issuer,
                audience=self._audience,
                leeway=30,
                options={
                    "require": ["exp", "nbf", "sub"],
                    "verify_signature": True,
                    "verify_exp": True,
                    "verify_nbf": True,
                    "verify_iss": True,
                    "verify_aud": True,
                },
            )
        except jwt.InvalidTokenError as exc:
            raise UnauthorizedError("Invalid or expired authentication token.") from exc

        role = claims.get("role")
        if role != "authenticated":
            raise UnauthorizedError("Insufficient token role.")

        sub = claims.get("sub")
        if not isinstance(sub, str):
            raise UnauthorizedError("Invalid token subject.")
        try:
            user_id = UUID(sub)
        except ValueError as exc:
            raise UnauthorizedError("Invalid token subject.") from exc

        raw_aud = claims.get("aud")
        aud = self._audience if isinstance(raw_aud, list) else str(raw_aud)

        return AuthenticatedUser(
            user_id=user_id,
            role=role,
            aud=aud,
            raw_claims=claims,
        )

    async def _get_signing_key(self, kid: str) -> jwt.PyJWK:
        now = self._clock()
        jwk_set = self._jwk_set
        fetched_at = self._fetched_at
        if (
            jwk_set is not None
            and fetched_at is not None
            and (now - fetched_at) < self._cache_ttl_seconds
        ):
            key = self._find_key(jwk_set, kid)
            if key is not None:
                return key

        async with self._lock:
            now = self._clock()
            cache_fresh = (
                self._jwk_set is not None
                and self._fetched_at is not None
                and (now - self._fetched_at) < self._cache_ttl_seconds
            )
            if cache_fresh:
                assert self._jwk_set is not None
                key = self._find_key(self._jwk_set, kid)
                if key is not None:
                    return key

                if (
                    self._last_unknown_kid_refetch_at is not None
                    and (now - self._last_unknown_kid_refetch_at)
                    < self._unknown_kid_cooldown_seconds
                ):
                    raise UnauthorizedError("Unknown token signing key.")

                self._last_unknown_kid_refetch_at = now
                await self._refresh_jwks()
            else:
                await self._refresh_jwks()

            assert self._jwk_set is not None
            key = self._find_key(self._jwk_set, kid)
            if key is None:
                raise UnauthorizedError("Unknown token signing key.")
            return key

    async def _refresh_jwks(self) -> None:
        try:
            response = await self._http_client.get(self._jwks_url)
        except httpx.HTTPError as exc:
            raise AuthServiceUnavailableError(
                "Failed to fetch JWKS from authentication service."
            ) from exc

        if response.status_code != 200:
            raise AuthServiceUnavailableError(
                "Authentication service returned an unexpected JWKS status."
            )

        try:
            payload = response.json()
            if not isinstance(payload, dict) or not isinstance(
                payload.get("keys"), list
            ):
                raise TypeError("JWKS payload missing 'keys' list.")
            jwk_set = jwt.PyJWKSet.from_dict(payload)
        except (
            ValueError,
            KeyError,
            TypeError,
            jwt.PyJWKSetError,
            jwt.PyJWKError,
        ) as exc:
            raise AuthServiceUnavailableError(
                "Authentication service returned a malformed JWKS payload."
            ) from exc

        self._jwk_set = jwk_set
        self._fetched_at = self._clock()

    @staticmethod
    def _find_key(jwk_set: jwt.PyJWKSet, kid: str) -> jwt.PyJWK | None:
        try:
            return jwk_set[kid]
        except KeyError:
            return None
