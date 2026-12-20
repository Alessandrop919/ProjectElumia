from typing import Any

from pydantic import BaseModel


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: list[Any] | dict[str, Any] | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail


class ApiError(Exception):
    """Base typed domain exception mapped to a canonical ErrorResponse."""

    def __init__(
        self,
        *,
        status_code: int,
        code: str,
        message: str,
        details: list[Any] | dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details

    def to_response_model(self) -> ErrorResponse:
        return ErrorResponse(
            error=ErrorDetail(
                code=self.code,
                message=self.message,
                details=self.details,
            )
        )


class UnauthorizedError(ApiError):
    """Raised when a Bearer token is missing, malformed, expired, or invalid."""

    def __init__(
        self,
        message: str = "Authentication credentials are invalid or missing.",
        details: list[Any] | dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            status_code=401,
            code="unauthorized",
            message=message,
            details=details,
        )


class ForbiddenError(ApiError):
    """Raised when an authenticated user attempts a forbidden action."""

    def __init__(
        self,
        message: str = "You do not have permission to perform this action.",
        details: list[Any] | dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            status_code=403,
            code="forbidden",
            message=message,
            details=details,
        )


class NotFoundError(ApiError):
    """Raised when a requested resource does not exist or is not accessible."""

    def __init__(
        self,
        message: str = "The requested resource was not found.",
        details: list[Any] | dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            status_code=404,
            code="not_found",
            message=message,
            details=details,
        )


class ConflictError(ApiError):
    """Raised when a request conflicts with existing resource state or constraints."""

    def __init__(
        self,
        message: str = "The request conflicts with existing resource state.",
        details: list[Any] | dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            status_code=409,
            code="conflict",
            message=message,
            details=details,
        )


class AuthServiceUnavailableError(ApiError):
    """Raised when the upstream Supabase JWKS endpoint cannot be reached or parsed."""

    def __init__(
        self,
        message: str = "Authentication service is temporarily unavailable.",
        details: list[Any] | dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            status_code=503,
            code="auth_service_unavailable",
            message=message,
            details=details,
        )


class ExternalServiceUnavailableError(ApiError):
    """Raised when the Open Food Facts upstream cannot serve a request safely."""

    def __init__(
        self,
        message: str = "External food catalog service is temporarily unavailable.",
        details: list[Any] | dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            status_code=503,
            code="external_service_unavailable",
            message=message,
            details=details,
        )
