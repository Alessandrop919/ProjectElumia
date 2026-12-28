import asyncio
import json
from decimal import Decimal
from typing import Any

import httpx
import pytest
from pydantic import ValidationError

from api.config import OffSettings
from api.schemas.errors import ApiError, ExternalServiceUnavailableError
from api.services.open_food_facts import (
    BARCODE_CACHE_MAX,
    MAX_RESPONSE_BYTES,
    NormalizedOffFood,
    OpenFoodFactsClient,
    canonical_barcode_key,
    normalize_off_product,
    off_barcode_candidates,
    validate_barcode,
)

UA = "TestAgent/1.0"
GOOD = {
    "energy-kcal_100g": 100,
    "proteins_100g": 5,
    "carbohydrates_100g": 10.005,
    "fat_100g": "2",
}


def product(
    code: Any = "12345678", name: str = "Oats", nutriments: Any = None, **extra: Any
):
    return {
        "code": code,
        "product_name": name,
        "brands": " , Acme, Other",
        "nutriments": GOOD if nutriments is None else nutriments,
        **extra,
    }


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make_client(handler, clock: Clock | None = None, **kw: Any):
    calls: list[httpx.Request] = []

    def wrapped(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return handler(request)

    client = OpenFoodFactsClient(
        user_agent=UA,
        transport=httpx.MockTransport(wrapped),
        clock=clock or Clock(),
        **kw,
    )
    return client, calls


def ok(product_obj: Any, code: str = "x") -> httpx.Response:
    return httpx.Response(200, json={"status": 1, "code": code, "product": product_obj})


# ---------------------------------------------------------------- settings / helpers


def test_off_settings_defaults_and_normalization():
    assert OffSettings(
        off_base_url="https://world.openfoodfacts.net/"
    ).off_base_url == ("https://world.openfoodfacts.net")
    assert OffSettings().off_base_url == "https://world.openfoodfacts.org"
    assert OffSettings(
        off_base_url="https://world.openfoodfacts.org:443"
    ).off_base_url.endswith(".org")


@pytest.mark.parametrize(
    "url",
    [
        "http://world.openfoodfacts.org",
        "https://evil.example.com",
        "https://user:pw@world.openfoodfacts.org",
        "https://world.openfoodfacts.org:8443",
        "https://world.openfoodfacts.org/api",
        "https://world.openfoodfacts.org?x=1",
        "https://world.openfoodfacts.org/#f",
        "https://world.openfoodfacts.org.evil.com",
    ],
)
def test_off_settings_rejects_bad_origin(url):
    with pytest.raises(ValidationError):
        OffSettings(off_base_url=url)


def test_barcode_helpers():
    assert validate_barcode(" 12345678 ") == "12345678"
    for bad in ["1234567", "abc", "123456789", "123456789012345", ""]:
        with pytest.raises(ApiError) as exc:
            validate_barcode(bad)
        assert exc.value.status_code == 422
    assert canonical_barcode_key("123456789012") == "0123456789012"
    assert canonical_barcode_key("12345678") == "12345678"
    assert off_barcode_candidates("123456789012") == ("123456789012", "0123456789012")
    assert off_barcode_candidates("0123456789012") == ("0123456789012", "123456789012")
    assert off_barcode_candidates("1234567890123") == ("1234567890123",)
    assert off_barcode_candidates("12345678") == ("12345678",)
    assert off_barcode_candidates("12345678901234") == ("12345678901234",)


def test_503_error_shape():
    err = ExternalServiceUnavailableError()
    assert err.status_code == 503 and err.code == "external_service_unavailable"
    assert err.message == "External food catalog service is temporarily unavailable."


# ------------------------------------------------------------------- normalization


def test_normalize_complete_product():
    food = normalize_off_product(product())
    assert isinstance(food, NormalizedOffFood)
    assert food.barcode == "12345678" and food.off_code == "12345678"
    assert food.brand == "Acme"
    assert food.carbs_g_per_100g == Decimal("10.01")  # ROUND_HALF_UP
    assert food.fat_g_per_100g == Decimal("2.00")
    assert food.image_url is None


_VALID_IMAGE_URL = (
    "https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.633.200.jpg"
)
_EXACT_500_IMAGE_URL = "https://images.openfoodfacts.org/" + "a" * (
    500 - len("https://images.openfoodfacts.org/")
)


@pytest.mark.parametrize("url", [_VALID_IMAGE_URL, _EXACT_500_IMAGE_URL])
def test_normalize_accepts_valid_image_url(url: str):
    assert len(_EXACT_500_IMAGE_URL) == 500
    food = normalize_off_product(product(image_front_small_url=url))
    assert isinstance(food, NormalizedOffFood)
    assert food.image_url == url


@pytest.mark.parametrize(
    "bad_url",
    [
        None,
        "",
        123,
        True,
        [_VALID_IMAGE_URL],
        _EXACT_500_IMAGE_URL + "a",  # 501 chars
        "http://images.openfoodfacts.org/a.jpg",
        "HTTPS://images.openfoodfacts.org/a.jpg",
        "https://world.openfoodfacts.org/a.jpg",
        "https://static.images.openfoodfacts.org/a.jpg",
        "https://images.openfoodfacts.org.evil.com/a.jpg",
        "https://IMAGES.OPENFOODFACTS.ORG/a.jpg",
        "https://images.openfoodfacts.org:443/a.jpg",
        "https://images.openfoodfacts.org:8443/a.jpg",
        "https://user@images.openfoodfacts.org/a.jpg",
        "https://user:pass@images.openfoodfacts.org/a.jpg",
        "https://images.openfoodfacts.org/a.jpg?foo=1",
        "https://images.openfoodfacts.org/a.jpg?",
        "https://images.openfoodfacts.org/a.jpg#frag",
        "https://images.openfoodfacts.org/a.jpg#",
        "https://images.openfoodfacts.org/",
        "https://images.openfoodfacts.org",
        " https://images.openfoodfacts.org/a.jpg",
        "https://images.openfoodfacts.org/a.jpg ",
        "https://images.openfoodfacts.org/a b.jpg",
        "https://images.openfoodfacts.org/a\n.jpg",
        "https://images.openfoodfacts.org/a\x00.jpg",
        "https://images.openfoodfacts.org/a\\b.jpg",
    ],
)
def test_normalize_drops_invalid_image_url_but_keeps_food(bad_url: Any):
    food = normalize_off_product(product(image_front_small_url=bad_url))
    assert isinstance(food, NormalizedOffFood)
    assert food.name == "Oats"
    assert food.kcal_per_100g == Decimal("100.00")
    assert food.image_url is None


def test_normalize_non_gtin_code_has_no_barcode():
    food = normalize_off_product(product(code="PLU-42"))
    assert isinstance(food, NormalizedOffFood)
    assert food.off_code == "PLU-42" and food.barcode is None
    assert normalize_off_product(product(code=123456789012)).barcode == "123456789012"


@pytest.mark.parametrize("code", [True, None, "", "a" * 65, "ab\x01c", 1.5, ["1"]])
def test_normalize_bad_code_not_complete(code):
    assert not isinstance(normalize_off_product(product(code=code)), NormalizedOffFood)


def test_normalize_kj_fallback():
    n = {**GOOD}
    del n["energy-kcal_100g"]
    n["energy-kj_100g"] = 418.4
    assert normalize_off_product(product(nutriments=n)).kcal_per_100g == Decimal(
        "100.00"
    )
    del n["energy-kj_100g"]
    n["energy_100g"] = 418.4
    assert not isinstance(
        normalize_off_product(product(nutriments=n)), NormalizedOffFood
    )
    n["energy_unit"] = "kJ"
    assert normalize_off_product(product(nutriments=n)).kcal_per_100g == Decimal(
        "100.00"
    )


@pytest.mark.parametrize(
    "patch",
    [
        {"energy-kcal_100g": True},
        {"energy-kcal_100g": "NaN"},
        {"energy-kcal_100g": float("nan")},
        {"energy-kcal_100g": "Infinity"},
        {"energy-kcal_100g": ""},
        {"energy-kcal_100g": 1200.01},
        {"energy-kcal_100g": -1},
        {"proteins_100g": None},
        {"proteins_100g": True},
        {"carbohydrates_100g": 100.005},
        {"fat_100g": "1e999"},
        {"fat_100g": [1]},
    ],
)
def test_normalize_rejects_bad_numbers(patch):
    n = {**GOOD, **patch}
    result = normalize_off_product(product(nutriments=n))
    assert not isinstance(result, NormalizedOffFood)
    assert result is not None and result.name == "Oats"  # stub for prefill


@pytest.mark.parametrize("missing", ["proteins_100g", "carbohydrates_100g", "fat_100g"])
def test_normalize_never_zero_fills_macros(missing):
    n = {k: v for k, v in GOOD.items() if k != missing}
    assert not isinstance(
        normalize_off_product(product(nutriments=n)), NormalizedOffFood
    )


def test_normalize_name_and_brand_cleanup():
    food = normalize_off_product(
        {
            **product(),
            "product_name": "  " + "x" * 130,
            "brands": "\x01, " + "b" * 90 + " ,z",
        }
    )
    assert len(food.name) == 120 and len(food.brand) == 80
    assert normalize_off_product({**product(), "product_name": " \x01 "}) is None
    assert normalize_off_product({**product(), "brands": None}).brand is None
    assert normalize_off_product("nope") is None


# ------------------------------------------------------------------------ barcode


async def test_barcode_request_shape_and_cache():
    client, calls = make_client(lambda r: ok(product("12345678")))
    entry = await client.lookup_barcode("12345678")
    assert entry.food and entry.food.name == "Oats"
    req = calls[0]
    assert req.url.host == "world.openfoodfacts.org" and req.url.scheme == "https"
    assert req.url.path == "/api/v2/product/12345678"
    assert (
        req.url.params["fields"]
        == "code,product_name,brands,nutriments,image_front_small_url"
    )
    assert req.headers["user-agent"] == UA
    await client.lookup_barcode("12345678")
    assert len(calls) == 1
    await client.aclose()


async def test_barcode_ttl_positive_and_negative():
    clock = Clock()
    state = {"found": False}

    def handler(r):
        return ok(product("12345678")) if state["found"] else httpx.Response(404)

    client, calls = make_client(handler, clock)
    assert (await client.lookup_barcode("12345678")).food is None
    clock.now += 899
    await client.lookup_barcode("12345678")
    assert len(calls) == 1
    clock.now += 2
    state["found"] = True
    assert (await client.lookup_barcode("12345678")).food is not None
    assert len(calls) == 2
    clock.now += 86399
    await client.lookup_barcode("12345678")
    assert len(calls) == 2
    clock.now += 2
    await client.lookup_barcode("12345678")
    assert len(calls) == 3


async def test_alias_retry_on_not_found():
    def handler(r):
        if r.url.path.endswith("/123456789012"):
            return httpx.Response(404)
        return ok(product("0123456789012"))

    client, calls = make_client(handler)
    entry = await client.lookup_barcode("123456789012")
    assert entry.food.off_code == "0123456789012"
    assert [c.url.path.rsplit("/", 1)[1] for c in calls] == [
        "123456789012",
        "0123456789012",
    ]
    # the 13-digit spelling shares the canonical cache key
    await client.lookup_barcode("0123456789012")
    assert len(calls) == 2


async def test_alias_retry_on_status0_and_13_to_12():
    def handler(r):
        if r.url.path.endswith("/0123456789012"):
            return httpx.Response(200, json={"status": 0})
        return ok(product("123456789012"))

    client, calls = make_client(handler)
    assert (
        await client.lookup_barcode("0123456789012")
    ).food.off_code == "123456789012"
    assert len(calls) == 2


async def test_alias_retry_on_stub_and_prefill_fallback():
    stub = product("123456789012", nutriments={"proteins_100g": 1})

    def handler(r):
        if r.url.path.endswith("/123456789012"):
            return ok(stub)
        return httpx.Response(404)

    client, calls = make_client(handler)
    entry = await client.lookup_barcode("123456789012")
    assert entry.food is None
    assert entry.prefill_name == "Oats" and entry.prefill_brand == "Acme"
    assert len(calls) == 2
    await client.lookup_barcode("123456789012")
    assert len(calls) == 2  # negative cached


async def test_alias_stub_then_complete_returns_complete():
    def handler(r):
        if r.url.path.endswith("/123456789012"):
            return ok(product("123456789012", nutriments={}))
        return ok(product("0123456789012"))

    client, _ = make_client(handler)
    assert (await client.lookup_barcode("123456789012")).food is not None


async def test_non_aliasable_single_call():
    client, calls = make_client(lambda r: httpx.Response(404))
    entry = await client.lookup_barcode("1234567890123")
    assert entry.food is None and entry.prefill_name is None and len(calls) == 1


async def test_invalid_barcode_makes_no_request():
    client, calls = make_client(lambda r: httpx.Response(404))
    with pytest.raises(ApiError):
        await client.lookup_barcode("abc")
    assert not calls


# ------------------------------------------------------------------------ failures


def _timeout(r):
    raise httpx.ReadTimeout("slow")


def _connect(r):
    raise httpx.ConnectError("down")


@pytest.mark.parametrize(
    "handler",
    [
        _timeout,
        _connect,
        lambda r: httpx.Response(301, headers={"location": "https://evil.example/"}),
        lambda r: httpx.Response(302, headers={"location": "https://evil.example/"}),
        lambda r: httpx.Response(429),
        lambda r: httpx.Response(500),
        lambda r: httpx.Response(503),
        lambda r: httpx.Response(403),
        lambda r: httpx.Response(200, content=b"not json"),
        lambda r: httpx.Response(200, content=b"[" * 200_000),
        lambda r: httpx.Response(200, content=b"x" * (MAX_RESPONSE_BYTES + 1)),
        lambda r: httpx.Response(200, json=[1, 2]),
    ],
)
async def test_upstream_failures_raise_503(handler):
    client, calls = make_client(handler)
    with pytest.raises(ExternalServiceUnavailableError):
        await client.lookup_barcode("12345678")
    with pytest.raises(ExternalServiceUnavailableError):
        await client.search("oats", 5)
    assert len(calls) == 2  # no redirect following


async def test_body_exactly_at_cap_is_accepted():
    body = json.dumps({"status": 0}).encode()
    body += b" " * (MAX_RESPONSE_BYTES - len(body))
    client, _ = make_client(lambda r: httpx.Response(200, content=body))
    assert (await client.lookup_barcode("12345678")).food is None


# -------------------------------------------------------------------------- search


async def test_search_request_filter_dedupe_limit_and_cache():
    items = [
        product("11111111", "A"),
        product("11111111", "A dup"),
        product("22222222", "Bad", nutriments={}),
        product("PLU1", "Plu"),
        "junk",
        product("33333333", "C"),
    ]
    client, calls = make_client(lambda r: httpx.Response(200, json={"products": items}))
    foods = await client.search("  Oat   MILK ", 2)
    assert [f.off_code for f in foods] == ["11111111", "PLU1"]
    q = calls[0].url.params
    assert calls[0].url.path == "/cgi/search.pl"
    assert q["search_terms"] == "oat milk" and q["page_size"] == "20"
    assert (
        q["json"] == "1"
        and q["fields"] == "code,product_name,brands,nutriments,image_front_small_url"
    )
    assert (await client.search("oat milk", 2)) == foods
    assert len(calls) == 1
    await client.search("oat milk", 3)
    assert len(calls) == 2
    await client.search("oat milk", 30)
    assert calls[-1].url.params["page_size"] == "40"


async def test_search_products_not_list_raises():
    client, _ = make_client(lambda r: httpx.Response(200, json={"products": "x"}))
    with pytest.raises(ExternalServiceUnavailableError):
        await client.search("a", 5)


# ------------------------------------------------------------------ rate / caches


async def test_search_rate_guard_9_per_minute():
    clock = Clock()
    client, calls = make_client(
        lambda r: httpx.Response(200, json={"products": []}), clock
    )
    for i in range(9):
        await client.search(f"q{i}", 5)
    with pytest.raises(ExternalServiceUnavailableError):
        await client.search("q9", 5)
    assert len(calls) == 9
    await client.search("q0", 5)  # cache hit consumes nothing
    clock.now += 61
    await client.search("q9", 5)
    assert len(calls) == 10


async def test_product_rate_guard_90_per_minute_separate_from_search():
    client, calls = make_client(lambda r: httpx.Response(404))
    for i in range(90):
        await client.lookup_barcode(f"{10000000 + i}")
    with pytest.raises(ExternalServiceUnavailableError):
        await client.lookup_barcode("20000000")
    assert len(calls) == 90
    client2, _ = make_client(lambda r: httpx.Response(200, json={"products": []}))
    await client2.search("ok", 5)


async def test_alias_retry_counts_two_product_tokens():
    client, calls = make_client(lambda r: httpx.Response(404))
    await client.lookup_barcode("123456789012")
    assert len(client._product_calls) == 2 and len(calls) == 2


async def test_singleflight_consumes_one_token_and_prunes_locks():
    gate = asyncio.Event()

    class SlowTransport(httpx.AsyncBaseTransport):
        n = 0

        async def handle_async_request(self, request):
            SlowTransport.n += 1
            await gate.wait()
            return ok(product("12345678"))

    client = OpenFoodFactsClient(
        user_agent=UA, transport=SlowTransport(), clock=Clock()
    )
    tasks = [asyncio.create_task(client.lookup_barcode("12345678")) for _ in range(5)]
    await asyncio.sleep(0.05)
    assert len(client._inflight_locks) == 1
    gate.set()
    results = await asyncio.gather(*tasks)
    assert all(r.food for r in results)
    assert SlowTransport.n == 1 and len(client._product_calls) == 1
    assert client._inflight_locks == {}


async def test_singleflight_search_and_lock_cleanup_on_error():
    client, calls = make_client(lambda r: httpx.Response(500))
    results = await asyncio.gather(
        *[client.search("a", 5) for _ in range(3)], return_exceptions=True
    )
    assert all(isinstance(r, ExternalServiceUnavailableError) for r in results)
    assert client._inflight_locks == {}
    assert len(calls) == 3  # failures are not cached; each waiter retried
    assert len(client._search_calls) == 3


async def test_barcode_cache_lru_bound():
    client, _ = make_client(lambda r: httpx.Response(404))
    for i in range(BARCODE_CACHE_MAX + 5):
        client._barcode_cache.put(f"k{i}", i, 10**9)
    assert len(client._barcode_cache) == BARCODE_CACHE_MAX
    hit, _ = client._barcode_cache.get("k0", 0)
    assert not hit


def test_client_rejects_bad_origin_and_from_settings():
    with pytest.raises(ValueError):
        OpenFoodFactsClient(base_url="https://evil.example", user_agent=UA)
    client = OpenFoodFactsClient.from_settings(OffSettings())
    assert client._http.follow_redirects is False
    assert str(client._http.base_url).startswith("https://world.openfoodfacts.org")
