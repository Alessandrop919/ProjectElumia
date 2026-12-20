from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

OFF_ALLOWED_HOSTS = frozenset({"world.openfoodfacts.org", "world.openfoodfacts.net"})


def validate_off_origin(value: str) -> str:
    """Return a normalized strict HTTPS Open Food Facts root origin or raise ValueError."""
    try:
        parts = urlsplit(value.strip())
        port = parts.port
    except ValueError as exc:
        raise ValueError("off_base_url is not a valid URL.") from exc
    if (
        parts.scheme != "https"
        or parts.hostname not in OFF_ALLOWED_HOSTS
        or parts.username is not None
        or parts.password is not None
        or port not in {None, 443}
        or parts.path not in {"", "/"}
        or parts.query
        or parts.fragment
    ):
        raise ValueError(
            "off_base_url must be a root https origin on world.openfoodfacts.org "
            "or world.openfoodfacts.net."
        )
    return f"https://{parts.hostname}"


class CorsSettings(BaseSettings):
    """Lightweight CORS settings read at ASGI application construction."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    cors_origins: list[str] = []


class OffSettings(BaseSettings):
    """Standalone Open Food Facts client settings; every field has a safe default."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    off_base_url: str = "https://world.openfoodfacts.org"
    off_user_agent: str = (
        "ProjectElumia/0.1 (+https://github.com/Alessandrop919/ProjectElumia)"
    )
    off_connect_timeout_seconds: float = 3.0
    off_read_timeout_seconds: float = 5.0
    off_barcode_cache_ttl_seconds: int = 86400
    off_negative_cache_ttl_seconds: int = 900
    off_search_cache_ttl_seconds: int = 900

    @field_validator("off_base_url")
    @classmethod
    def _validate_base_url(cls, value: str) -> str:
        return validate_off_origin(value)


class Settings(BaseSettings):
    """Full runtime settings loaded lazily inside FastAPI lifespan."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    supabase_url: str
    supabase_jwt_issuer: str
    supabase_jwt_audience: str = "authenticated"
    jwks_cache_ttl_seconds: int = 600
    jwks_unknown_kid_cooldown_seconds: int = 60
    db_pool_min_size: int = 1
    db_pool_max_size: int = 10
    db_pool_timeout_seconds: float = 5.0

    @property
    def jwks_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
