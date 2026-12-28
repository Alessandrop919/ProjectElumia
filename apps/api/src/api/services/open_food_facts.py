"""Open Food Facts proxy client (ADR-0004).

shortcut: in-process per-worker LRU/TTL cache and sliding-window rate guard without
distributed coordination; upgrade trigger: horizontal scaling of apps/api beyond a single
active replica causes aggregated per-IP traffic to approach Open Food Facts rate limits.
"""

import asyncio
import json
import re
import time
from collections import OrderedDict, deque
from collections.abc import Callable
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Self
from urllib.parse import urlsplit

import httpx

from api.config import OffSettings, validate_off_origin
from api.schemas.errors import ApiError, ExternalServiceUnavailableError

BARCODE_RE = re.compile(r"^([0-9]{8}|[0-9]{12,14})$")
_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")
_FIELDS = "code,product_name,brands,nutriments,image_front_small_url"
_IMAGE_URL_MAX_LENGTH = 500
_IMAGE_URL_HOST = "images.openfoodfacts.org"
_IMAGE_URL_PATH_RE = re.compile(r"^/[A-Za-z0-9/._~%!$&'()*+,;=:@-]+$")

MAX_RESPONSE_BYTES = 524_288
BARCODE_CACHE_MAX = 1024
SEARCH_CACHE_MAX = 512
PRODUCT_RATE_LIMIT = 90
SEARCH_RATE_LIMIT = 9
RATE_WINDOW_SECONDS = 60.0
KJ_PER_KCAL = Decimal("4.184")
_TWO_PLACES = Decimal("0.01")
_MAX_KCAL = Decimal(1200)
_MAX_MACRO = Decimal(100)
_PARSE_ABS_LIMIT = Decimal(1000000)


# --------------------------------------------------------------------------- barcodes


def validate_barcode(raw: str) -> str:
    barcode = raw.strip() if isinstance(raw, str) else ""
    if not BARCODE_RE.fullmatch(barcode):
        raise ApiError(
            status_code=422,
            code="validation_error",
            message="Barcode must be 8, 12, 13, or 14 digits.",
            details=[
                {
                    "loc": ["path", "barcode"],
                    "msg": "Invalid barcode.",
                    "type": "value_error",
                }
            ],
        )
    return barcode


def canonical_barcode_key(barcode: str) -> str:
    return "0" + barcode if len(barcode) == 12 else barcode


def off_barcode_candidates(barcode: str) -> tuple[str, ...]:
    if len(barcode) == 12:
        return (barcode, "0" + barcode)
    if len(barcode) == 13 and barcode.startswith("0"):
        return (barcode, barcode[1:])
    return (barcode,)


# ------------------------------------------------------------------------ normalization


@dataclass(frozen=True)
class NormalizedOffFood:
    off_code: str
    barcode: str | None
    name: str
    brand: str | None
    kcal_per_100g: Decimal
    protein_g_per_100g: Decimal
    carbs_g_per_100g: Decimal
    fat_g_per_100g: Decimal
    image_url: str | None = None


@dataclass(frozen=True)
class BarcodeLookupCacheEntry:
    food: NormalizedOffFood | None
    prefill_name: str | None
    prefill_brand: str | None
    expires_at: float


def _parse_finite_decimal(value: Any) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, str):
        value = value.strip()
        if not value:
            return None
    elif not isinstance(value, int | float):
        return None
    try:
        parsed = Decimal(str(value))
    except InvalidOperation:
        return None
    if not parsed.is_finite() or abs(parsed) > _PARSE_ABS_LIMIT:
        return None
    return parsed


def _quantized(value: Decimal | None, upper: Decimal) -> Decimal | None:
    if value is None:
        return None
    rounded = value.quantize(_TWO_PLACES, rounding=ROUND_HALF_UP)
    if rounded < 0 or rounded > upper:
        return None
    return rounded


def _clean_text(value: Any, max_len: int) -> str:
    if not isinstance(value, str):
        return ""
    return _CONTROL_RE.sub("", value).strip()[:max_len].rstrip()


def _extract_brand(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    for token in value.split(","):
        cleaned = _clean_text(token, 80)
        if cleaned:
            return cleaned
    return None


def _validate_image_url(value: Any) -> str | None:
    """Allow only strict https://images.openfoodfacts.org/<path> URLs up to 500 chars."""
    if not isinstance(value, str):
        return None
    if (
        not value
        or len(value) > _IMAGE_URL_MAX_LENGTH
        or _CONTROL_RE.search(value)
        or any(ch.isspace() for ch in value)
        or not value.startswith("https://")
        or "?" in value
        or "#" in value
    ):
        return None
    try:
        parts = urlsplit(value)
    except ValueError:
        return None
    if (
        parts.scheme != "https"
        or parts.netloc != _IMAGE_URL_HOST
        or parts.hostname != _IMAGE_URL_HOST
        or parts.username is not None
        or parts.password is not None
        or parts.query
        or parts.fragment
        or not _IMAGE_URL_PATH_RE.fullmatch(parts.path)
    ):
        return None
    return value


def _parse_off_code(raw_code: Any) -> str | None:
    if isinstance(raw_code, bool) or not isinstance(raw_code, str | int):
        return None
    off_code = str(raw_code).strip()
    if not 1 <= len(off_code) <= 64 or _CONTROL_RE.search(off_code):
        return None
    return off_code


def _parse_kcal(nutriments: dict[str, Any]) -> Decimal | None:
    kcal = _parse_finite_decimal(nutriments.get("energy-kcal_100g"))
    if kcal is not None:
        return kcal
    kj = _parse_finite_decimal(nutriments.get("energy-kj_100g"))
    if kj is None and str(nutriments.get("energy_unit", "")).strip().lower() == "kj":
        kj = _parse_finite_decimal(nutriments.get("energy_100g"))
    if kj is None:
        return None
    return kj / KJ_PER_KCAL


def _nutrition(nutriments: Any) -> tuple[Decimal, Decimal, Decimal, Decimal] | None:
    if not isinstance(nutriments, dict):
        return None
    kcal = _quantized(_parse_kcal(nutriments), _MAX_KCAL)
    protein = _quantized(
        _parse_finite_decimal(nutriments.get("proteins_100g")), _MAX_MACRO
    )
    carbs = _quantized(
        _parse_finite_decimal(nutriments.get("carbohydrates_100g")), _MAX_MACRO
    )
    fat = _quantized(_parse_finite_decimal(nutriments.get("fat_100g")), _MAX_MACRO)
    if kcal is None or protein is None or carbs is None or fat is None:
        return None
    return kcal, protein, carbs, fat


@dataclass(frozen=True)
class _Stub:
    name: str
    brand: str | None


def normalize_off_product(
    product: Any, *, default_code: str | None = None
) -> NormalizedOffFood | _Stub | None:
    """Return a complete food, a name/brand stub (incomplete nutrition), or None (unusable)."""
    if not isinstance(product, dict):
        return None
    name = _clean_text(product.get("product_name"), 120)
    if not name:
        return None
    brand = _extract_brand(product.get("brands"))
    raw_code = product.get("code", default_code)
    off_code = _parse_off_code(raw_code)
    nutrition = _nutrition(product.get("nutriments"))
    if off_code is None or nutrition is None:
        return _Stub(name, brand)
    kcal, protein, carbs, fat = nutrition
    return NormalizedOffFood(
        off_code=off_code,
        barcode=off_code if BARCODE_RE.fullmatch(off_code) else None,
        name=name,
        brand=brand,
        kcal_per_100g=kcal,
        protein_g_per_100g=protein,
        carbs_g_per_100g=carbs,
        fat_g_per_100g=fat,
        image_url=_validate_image_url(product.get("image_front_small_url")),
    )


# ------------------------------------------------------------------------------ client


class _TtlCache:
    def __init__(self, max_entries: int) -> None:
        self._max = max_entries
        self._data: OrderedDict[Any, tuple[Any, float]] = OrderedDict()

    def get(self, key: Any, now: float) -> tuple[bool, Any]:
        item = self._data.get(key)
        if item is None:
            return False, None
        value, expires_at = item
        if expires_at <= now:
            del self._data[key]
            return False, None
        self._data.move_to_end(key)
        return True, value

    def put(self, key: Any, value: Any, expires_at: float) -> None:
        self._data[key] = (value, expires_at)
        self._data.move_to_end(key)
        while len(self._data) > self._max:
            self._data.popitem(last=False)

    def __len__(self) -> int:
        return len(self._data)


class _NotFound:
    pass


class OpenFoodFactsClient:
    def __init__(
        self,
        *,
        base_url: str = "https://world.openfoodfacts.org",
        user_agent: str,
        connect_timeout: float = 3.0,
        read_timeout: float = 5.0,
        barcode_ttl: float = 86400,
        negative_ttl: float = 900,
        search_ttl: float = 900,
        transport: httpx.AsyncBaseTransport | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._barcode_ttl = barcode_ttl
        self._negative_ttl = negative_ttl
        self._search_ttl = search_ttl
        self._clock = clock
        self._barcode_cache = _TtlCache(BARCODE_CACHE_MAX)
        self._search_cache = _TtlCache(SEARCH_CACHE_MAX)
        self._inflight_locks: dict[str, tuple[asyncio.Lock, int]] = {}
        self._product_calls: deque[float] = deque()
        self._search_calls: deque[float] = deque()
        self._http = httpx.AsyncClient(
            base_url=validate_off_origin(base_url),
            follow_redirects=False,
            headers={"User-Agent": user_agent, "Accept": "application/json"},
            timeout=httpx.Timeout(
                connect=connect_timeout,
                read=read_timeout,
                write=read_timeout,
                pool=connect_timeout,
            ),
            transport=transport,
        )

    @classmethod
    def from_settings(
        cls,
        settings: OffSettings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> Self:
        return cls(
            base_url=settings.off_base_url,
            user_agent=settings.off_user_agent,
            connect_timeout=settings.off_connect_timeout_seconds,
            read_timeout=settings.off_read_timeout_seconds,
            barcode_ttl=settings.off_barcode_cache_ttl_seconds,
            negative_ttl=settings.off_negative_cache_ttl_seconds,
            search_ttl=settings.off_search_cache_ttl_seconds,
            transport=transport,
            clock=clock,
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    # -- singleflight ----------------------------------------------------------------

    async def _with_lock(self, key: str, check: Callable[[], Any], produce: Any) -> Any:
        lock, count = self._inflight_locks.get(key) or (asyncio.Lock(), 0)
        self._inflight_locks[key] = (lock, count + 1)
        try:
            async with lock:
                hit = check()
                if hit is not None:
                    return hit
                return await produce()
        finally:
            lock, count = self._inflight_locks[key]
            if count <= 1:
                del self._inflight_locks[key]
            else:
                self._inflight_locks[key] = (lock, count - 1)

    # -- rate guard & HTTP -----------------------------------------------------------

    def _consume_rate(self, calls: deque[float], limit: int) -> None:
        now = self._clock()
        while calls and calls[0] <= now - RATE_WINDOW_SECONDS:
            calls.popleft()
        if len(calls) >= limit:
            raise ExternalServiceUnavailableError()
        calls.append(now)

    async def _get_json(self, path: str, params: dict[str, Any]) -> tuple[int, Any]:
        """Return (status, parsed_json_or_None); raises 503 on every unsafe outcome."""
        try:
            async with self._http.stream("GET", path, params=params) as response:
                status = response.status_code
                if status == 404:
                    return 404, None
                if status != 200:
                    raise ExternalServiceUnavailableError()
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > MAX_RESPONSE_BYTES:
                        raise ExternalServiceUnavailableError()
        except ExternalServiceUnavailableError:
            raise
        except httpx.HTTPError as exc:
            raise ExternalServiceUnavailableError() from exc
        try:
            return 200, json.loads(bytes(body))
        except (ValueError, UnicodeDecodeError, RecursionError) as exc:
            raise ExternalServiceUnavailableError() from exc

    # -- barcode lookup --------------------------------------------------------------

    async def lookup_barcode(self, barcode: str) -> BarcodeLookupCacheEntry:
        barcode = validate_barcode(barcode)
        key = canonical_barcode_key(barcode)

        def check() -> BarcodeLookupCacheEntry | None:
            hit, value = self._barcode_cache.get(key, self._clock())
            return value if hit else None

        async def produce() -> BarcodeLookupCacheEntry:
            stub: _Stub | None = None
            food: NormalizedOffFood | None = None
            for candidate in off_barcode_candidates(barcode):
                self._consume_rate(self._product_calls, PRODUCT_RATE_LIMIT)
                result = await self._fetch_candidate(candidate)
                if isinstance(result, NormalizedOffFood):
                    food = result
                    break
                if isinstance(result, _Stub) and stub is None:
                    stub = result
            ttl = self._barcode_ttl if food is not None else self._negative_ttl
            entry = BarcodeLookupCacheEntry(
                food=food,
                prefill_name=None if food or stub is None else stub.name,
                prefill_brand=None if food or stub is None else stub.brand,
                expires_at=self._clock() + ttl,
            )
            self._barcode_cache.put(key, entry, entry.expires_at)
            return entry

        return await self._with_lock(f"b:{key}", check, produce)

    async def _fetch_candidate(
        self, candidate: str
    ) -> NormalizedOffFood | _Stub | _NotFound:
        status, data = await self._get_json(
            f"/api/v2/product/{candidate}", {"fields": _FIELDS}
        )
        if status == 404:
            return _NotFound()
        if not isinstance(data, dict):
            raise ExternalServiceUnavailableError()
        if data.get("status") != 1:
            return _NotFound()
        normalized = normalize_off_product(data.get("product"), default_code=candidate)
        return normalized if normalized is not None else _NotFound()

    # -- text search -----------------------------------------------------------------

    async def search(self, q: str, limit: int) -> tuple[NormalizedOffFood, ...]:
        norm_q = " ".join(q.strip().lower().split())
        key = (norm_q, limit)

        def check() -> tuple[NormalizedOffFood, ...] | None:
            hit, value = self._search_cache.get(key, self._clock())
            return value if hit else None

        async def produce() -> tuple[NormalizedOffFood, ...]:
            self._consume_rate(self._search_calls, SEARCH_RATE_LIMIT)
            fetch_size = min(max(limit * 2, 20), 40)
            status, data = await self._get_json(
                "/cgi/search.pl",
                {
                    "search_terms": norm_q,
                    "search_simple": 1,
                    "action": "process",
                    "json": 1,
                    "page": 1,
                    "page_size": fetch_size,
                    "fields": _FIELDS,
                },
            )
            if status != 200 or not isinstance(data, dict):
                raise ExternalServiceUnavailableError()
            products = data.get("products")
            if not isinstance(products, list):
                raise ExternalServiceUnavailableError()
            foods: list[NormalizedOffFood] = []
            seen: set[str] = set()
            for product in products:
                normalized = normalize_off_product(product)
                if (
                    not isinstance(normalized, NormalizedOffFood)
                    or normalized.off_code in seen
                ):
                    continue
                seen.add(normalized.off_code)
                foods.append(normalized)
                if len(foods) >= limit:
                    break
            result = tuple(foods)
            self._search_cache.put(key, result, self._clock() + self._search_ttl)
            return result

        return await self._with_lock(f"s:{norm_q}:{limit}", check, produce)
