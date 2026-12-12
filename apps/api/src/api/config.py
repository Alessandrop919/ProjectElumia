from pydantic_settings import BaseSettings, SettingsConfigDict


class CorsSettings(BaseSettings):
    """Lightweight CORS settings read at ASGI application construction."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    cors_origins: list[str] = []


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
