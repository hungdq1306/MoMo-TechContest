"""Bounded public product-page acquisition. No arbitrary URL proxy or browser execution.

Structured data priority: JSON-LD Product -> schema.org microdata Product -> Open Graph product
meta (Sapo/Bizweb pages such as nhanam.vn ship microdata + Open Graph, not JSON-LD Product).

DNS is validated and the selected numeric address is pinned for the TLS connection,
while the original allowlisted hostname is used for SNI/certificate verification.
"""
from __future__ import annotations

import base64
import http.client
import ipaddress
import json
import re
import socket
import ssl
import time
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from html import unescape
from html.parser import HTMLParser
from io import BytesIO
from urllib.parse import urljoin, urlsplit, urlunsplit

from app.config import Settings
from app.schemas.analyze import ImageAttachment, ProductInput
from app.schemas.common import MAX_SAFE_INT_JS, EvidenceRef, EvidenceSource
from app.schemas.ingestion import AcquiredImage, ProductUrlRequest, ProductUrlResult, ProductUrlVariant

# Allowlist co dinh (AGENTS.md muc 3, ngoai le product-url). Them host = them test tren markup that da luoc.
PLATFORM_BY_HOST = {
    "nhanam.vn": "nhanam", "www.nhanam.vn": "nhanam",
    "tiki.vn": "tiki",
    "www.dienmayxanh.com": "dienmayxanh", "dienmayxanh.com": "dienmayxanh",
    "www.thegioididong.com": "thegioididong", "thegioididong.com": "thegioididong",
    "fptshop.com.vn": "fptshop", "www.fptshop.com.vn": "fptshop",
}
PAGE_HOSTS = frozenset(PLATFORM_BY_HOST)
IMAGE_HOSTS = PAGE_HOSTS | frozenset({
    "bizweb.dktcdn.net",          # Nha Nam (Sapo/Bizweb)
    "salt.tikicdn.com",           # Tiki
    "cdn.tgdd.vn", "cdnv2.tgdd.vn",  # Dien May Xanh / The Gioi Di Dong
    "cdn2.fptshop.com.vn",        # FPT Shop
})
_TIKI_ID = re.compile(r"-p(\d+)\.html$")


def identity_key(url: str) -> str:
    """Khoa so khop trang san pham. Tiki doi slug theo thoi gian nhung giu ma -p<id>.html."""
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    if PLATFORM_BY_HOST.get(host) == "tiki":
        match = _TIKI_ID.search(parts.path)
        if match:
            return f"tiki:p{match.group(1)}"
    return urlunsplit(("https", host, parts.path.rstrip("/") or "/", "", ""))


class AcquisitionError(Exception):
    def __init__(self, reason: str):
        self.reason = reason


def safe_url(value: str, *, image: bool = False) -> str:
    if any(ord(c) < 33 or ord(c) == 127 for c in value) or "\\" in value:
        raise AcquisitionError("INVALID_URL")
    try:
        p = urlsplit(value)
        if p.scheme != "https" or p.username is not None or p.password is not None or p.port not in (None, 443):
            raise AcquisitionError("URL_POLICY_REJECTED")
        host = (p.hostname or "").lower()
    except ValueError:
        raise AcquisitionError("INVALID_URL") from None
    if host not in (IMAGE_HOSTS if image else PAGE_HOSTS):
        raise AcquisitionError("UNSUPPORTED_HOST")
    # Query parameters are not required for the supported product identity. Image
    # resize queries are dropped too, preventing token/session propagation.
    return urlunsplit(("https", host, p.path or "/", "", ""))


def public_addresses(host: str) -> list[str]:
    addresses = list(dict.fromkeys(item[4][0] for item in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)))
    if not addresses or any(not ipaddress.ip_address(ip).is_global for ip in addresses):
        raise AcquisitionError("NON_PUBLIC_DESTINATION")
    return addresses


def fetch_public(url: str, settings: Settings, deadline: float, *, image: bool = False) -> tuple[str, int, str, bytes]:
    """Manual redirects, pinned DNS, bounded decoded bytes (compression rejected)."""
    current = safe_url(url, image=image)
    limit = settings.url_image_max_bytes if image else settings.url_html_max_bytes
    for hop in range(settings.url_max_redirects + 1):
        if time.monotonic() >= deadline:
            raise AcquisitionError("ACQUISITION_TIMEOUT")
        p = urlsplit(current)
        try:
            addresses = public_addresses(p.hostname or "")
            remaining = min(settings.url_fetch_timeout_seconds, deadline - time.monotonic())
            if remaining <= 0:
                raise AcquisitionError("ACQUISITION_TIMEOUT")
            connection = http.client.HTTPSConnection(p.hostname, timeout=remaining, context=ssl.create_default_context())
            # HTTPSConnection.connect wraps this socket with server_hostname=self.host.
            # Numeric address is not resolved again and HTTP Host/SNI stay canonical.
            connection._create_connection = lambda address, timeout, source_address=None: socket.create_connection(
                (addresses[0], 443), timeout, source_address)
            try:
                connection.request("GET", p.path or "/", headers={
                    "User-Agent": "CanMua/0.1 ProductPreview", "Accept-Encoding": "identity",
                    "Accept": "image/png,image/jpeg,image/webp" if image else "text/html",
                })
                response = connection.getresponse()
                if response.status in (301, 302, 303, 307, 308):
                    if hop == settings.url_max_redirects:
                        raise AcquisitionError("REDIRECT_LIMIT")
                    current = safe_url(urljoin(current, response.getheader("Location", "")), image=image)
                    continue
                mime = response.getheader("Content-Type", "").split(";")[0].strip().lower()
                if response.status != 200:
                    return current, response.status, mime, b""
                if response.getheader("Content-Encoding", "identity").lower() != "identity":
                    raise AcquisitionError("UNSUPPORTED_COMPRESSION")
                chunks, count = [], 0
                while True:
                    remaining = min(settings.url_fetch_timeout_seconds, deadline - time.monotonic())
                    if remaining <= 0:
                        raise AcquisitionError("ACQUISITION_TIMEOUT")
                    if connection.sock:
                        connection.sock.settimeout(remaining)
                    chunk = response.read1(min(65536, limit + 1 - count))
                    if not chunk:
                        break
                    chunks.append(chunk)
                    count += len(chunk)
                    if count > limit:
                        raise AcquisitionError("BODY_TOO_LARGE")
                return current, response.status, mime, b"".join(chunks)
            finally:
                connection.close()
        except AcquisitionError:
            raise
        except (TimeoutError, socket.timeout):
            raise AcquisitionError("FETCH_TIMEOUT") from None
        except socket.gaierror:
            raise AcquisitionError("DNS_UNAVAILABLE") from None
        except (OSError, http.client.HTTPException):
            raise AcquisitionError("FETCH_UNAVAILABLE") from None
    raise AcquisitionError("REDIRECT_LIMIT")


VOID_TAGS = frozenset({"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
                       "param", "source", "track", "wbr"})
MAX_MICRODATA_SCOPES = 200
MAX_VALUES_PER_PROP = 10


class PageParser(HTMLParser):
    """Collects JSON-LD documents, Open Graph meta and schema.org microdata (attribute values only)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.documents: list[str] = []
        self.in_json = False
        self.in_title = False
        self.title = ""
        self.buffer: list[str] = []
        self.meta: dict[str, list[str]] = {}
        # Microdata: scopes[i] = {"type": itemtype, "props": {name: [str | {"scope": j}]}}
        self.scopes: list[dict] = []
        self.scope_stack: list[int] = []
        self.elements: list[tuple[str, int | None]] = []

    def _add(self, store: dict, key: str, value) -> None:
        values = store.setdefault(key, [])
        if len(values) < MAX_VALUES_PER_PROP:
            values.append(value)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and attrs.get("type", "").lower() == "application/ld+json":
            self.in_json = True
            self.buffer = []
        if tag == "title":
            self.in_title = True
        if tag == "meta":
            name = (attrs.get("property") or attrs.get("name") or "").lower()
            if name.startswith(("og:", "product:")) and len(self.meta) < 50:
                self._add(self.meta, name, attrs.get("content") or "")
        current = self.scope_stack[-1] if self.scope_stack else None
        itemprop = (attrs.get("itemprop") or "").strip()
        opened = None
        if "itemscope" in attrs and len(self.scopes) < MAX_MICRODATA_SCOPES:
            opened = len(self.scopes)
            self.scopes.append({"type": (attrs.get("itemtype") or "").strip(), "props": {}})
            if itemprop and current is not None:
                self._add(self.scopes[current]["props"], itemprop, {"scope": opened})
            self.scope_stack.append(opened)
        elif itemprop and current is not None:
            value = attrs.get("href") if tag in ("link", "a") else attrs.get("content")
            if value is not None:
                self._add(self.scopes[current]["props"], itemprop, value)
        if tag in VOID_TAGS:
            if opened is not None:
                self.scope_stack.pop()
        else:
            self.elements.append((tag, opened))

    def handle_data(self, data):
        if self.in_json:
            self.buffer.append(data)
        if self.in_title:
            self.title += data

    def handle_endtag(self, tag):
        if tag == "script" and self.in_json:
            if len(self.documents) < 20:
                self.documents.append("".join(self.buffer))
            self.in_json = False
        if tag == "title":
            self.in_title = False
        if tag in VOID_TAGS:
            return
        # Close the nearest matching open element (and any unclosed children inside it).
        for index in range(len(self.elements) - 1, -1, -1):
            if self.elements[index][0] == tag:
                for _, scope in self.elements[index:]:
                    if scope is not None and self.scope_stack:
                        self.scope_stack.pop()
                del self.elements[index:]
                break


def _first(values) -> str | None:
    for value in values or []:
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _vnd_amount_text(value: str | None) -> str | None:
    """'208000' / '208.000' / '1,250,000' / '208000.00' -> integer text; anything else unchanged.

    Only used for VND from microdata/Open Graph, where pages often print thousand separators;
    Decimal('208.000') would otherwise silently read as 208 VND.
    """
    if value is None:
        return None
    s = value.strip().replace("\u00a0", "").replace(" ", "")
    if re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+", s):
        return re.sub(r"[.,]", "", s)
    return s


def _https_image(value: str) -> str:
    # Sapo/Bizweb microdata prints http:// for CDN images that are served over HTTPS too.
    return "https://" + value[len("http://"):] if value.lower().startswith("http://") else value


def _offer_from(price, currency) -> dict:
    currency = (currency or "").strip().upper() or None
    if currency == "VND":
        price = _vnd_amount_text(price)
    return {"@type": "Offer", "price": price, "priceCurrency": currency}


def microdata_products(parser: PageParser) -> list[dict]:
    """schema.org/Product microdata scopes as JSON-LD-shaped dicts for the shared mapping below."""
    products = []
    for scope in parser.scopes:
        if not re.search(r"schema\.org/Product$", scope["type"], re.I):
            continue
        props = scope["props"]
        offers = []
        for ref in props.get("offers", []):
            if isinstance(ref, dict) and ref.get("scope") is not None:
                offer = parser.scopes[ref["scope"]]
                if re.search(r"schema\.org/(Aggregate)?Offer$", offer["type"], re.I):
                    o = offer["props"]
                    if re.search(r"AggregateOffer$", offer["type"], re.I):
                        offers.append({"@type": "AggregateOffer", "lowPrice": _first(o.get("lowPrice")),
                                       "highPrice": _first(o.get("highPrice")), "priceCurrency": _first(o.get("priceCurrency"))})
                    else:
                        offers.append(_offer_from(_first(o.get("price")), _first(o.get("priceCurrency"))))
        products.append({
            "@type": "Product",
            "url": _first(props.get("url")),
            "name": _first(props.get("name")),
            "description": _first(props.get("description")),
            "sku": _first(props.get("sku")),
            "image": [_https_image(v) for v in props.get("image", []) if isinstance(v, str)],
            "offers": offers[0] if len(offers) == 1 else offers,
        })
    return products


def opengraph_product(meta: dict[str, list[str]]) -> dict | None:
    if (_first(meta.get("og:type")) or "").lower() != "product":
        return None
    price = _first(meta.get("og:price:amount")) or _first(meta.get("product:price:amount"))
    currency = _first(meta.get("og:price:currency")) or _first(meta.get("product:price:currency"))
    images = [*meta.get("og:image:secure_url", []), *meta.get("og:image", [])]
    return {
        "@type": "Product",
        "url": _first(meta.get("og:url")),
        "name": _first(meta.get("og:title")),
        "description": _first(meta.get("og:description")),
        "image": [_https_image(v) for v in images if v],
        "offers": _offer_from(price, currency) if price else {},
    }


def flatten_jsonld(value):
    if isinstance(value, list):
        for item in value:
            yield from flatten_jsonld(item)
    elif isinstance(value, dict):
        yield value
        for key in ("@graph", "mainEntity"):
            yield from flatten_jsonld(value.get(key))


def has_type(item: dict, kind: str) -> bool:
    value = item.get("@type", [])
    return kind in (value if isinstance(value, list) else [value])


def text(value, limit=1000) -> str | None:
    if not isinstance(value, str):
        return None
    # Strip markup as text, never render source HTML in the client.
    class Plain(HTMLParser):
        def __init__(self):
            super().__init__(); self.parts = []
        def handle_data(self, data):
            self.parts.append(data)
    parser = Plain(); parser.feed(value[:20000])
    return " ".join(unescape(" ".join(parser.parts)).split())[:limit] or None


def vnd_price(value, currency) -> int | None:
    if currency != "VND" or isinstance(value, bool) or value is None:
        return None
    try:
        amount = Decimal(str(value))
        if amount.is_finite() and amount == amount.to_integral_value() and 0 <= amount <= MAX_SAFE_INT_JS:
            return int(amount)
    except (InvalidOperation, ValueError):
        pass
    return None


def image_urls(value) -> list[str]:
    if isinstance(value, str):
        cleaned = value.strip()
        return [cleaned] if cleaned else []
    if isinstance(value, dict):
        return image_urls(value.get("contentUrl") or value.get("url"))
    if isinstance(value, list):
        return [url for item in value[:10] for url in image_urls(item)]
    return []


def normalize_page(html: str, result: ProductUrlResult) -> ProductUrlResult:
    parser = PageParser(); parser.feed(html)
    if any(marker in parser.title.lower() for marker in ("just a moment", "captcha", "access denied", "đăng nhập", "login")) or "cf-chl-" in html:
        result.status, result.reason = "blocked", "SOURCE_CHALLENGE"
        return result
    products = []
    for document in parser.documents:
        try:
            products += [item for item in flatten_jsonld(json.loads(document, parse_float=Decimal))
                         if has_type(item, "Product") or has_type(item, "ProductGroup")]
        except (ValueError, RecursionError):
            continue
    current = (result.resolved_url or "").rstrip("/")

    current_key = identity_key(current)

    def same_page(identity) -> bool:
        try:
            return identity_key(safe_url(urljoin(current, identity))) == current_key
        except AcquisitionError:
            return False

    def match(candidates: list[dict]) -> list[dict]:
        found = []
        for item in candidates:
            identity = item.get("url") or item.get("@id")
            if isinstance(identity, str):
                if same_page(identity):
                    found.append(item)
            elif len(candidates) == 1:
                found.append(item)
        return found

    method = "JSON-LD"
    matches = match(products)
    og = opengraph_product(parser.meta)
    og_same_page = og is not None and (og["url"] is None or same_page(og["url"]))
    if not products:  # Fallback only when the page has no JSON-LD Product at all (ambiguity stays ambiguity).
        micro = microdata_products(parser)
        if micro:
            method, products, matches = "microdata", micro, match(micro)
            if len(matches) == 1 and og_same_page:
                matches[0]["image"] = [*matches[0]["image"], *og["image"]]
        elif og is not None:
            method, products, matches = "Open Graph", [og], match([og])
    if len(matches) != 1:
        result.reason = "AMBIGUOUS_PRODUCT" if products else "NO_PRODUCT_DATA"
        return result
    product = matches[0]
    og_url = _first(parser.meta.get("og:url"))
    meta_same_page = og_url is None or same_page(og_url)
    result.product_name = text(product.get("name"), 300)
    result.description = text(product.get("description"), 6000) or (
        text(_first(parser.meta.get("og:description")), 6000) if meta_same_page else None
    )
    result.sku = text(product.get("sku"), 100)
    result.variant = "; ".join(filter(None, [text(product.get("size"), 100), text(product.get("color"), 100)])) or None
    offers = product.get("offers", {})
    if isinstance(offers, list):
        offers = offers[0] if len(offers) == 1 else {"@type": "AggregateOffer"}
    if not isinstance(offers, dict):
        offers = {}
    result.currency = text(offers.get("priceCurrency"), 8)
    raw_variants = product.get("hasVariant") if isinstance(product.get("hasVariant"), list) else []
    # Nhom phien ban (The Gioi Di Dong): chi xet phien ban CUNG trang (khac nhau o ?code=mau).
    page_variants = [v for v in raw_variants[:20] if isinstance(v, dict) and isinstance(v.get("url"), str) and same_page(v["url"])]
    variant_prices = set()
    for v in page_variants:
        v_offer = v.get("offers") if isinstance(v.get("offers"), dict) else {}
        variant_prices.add(vnd_price(v_offer.get("price"), text(v_offer.get("priceCurrency"), 8)))
    if has_type(product, "ProductGroup") and page_variants and len(variant_prices) == 1 and None not in variant_prices:
        # Moi phien ban cua trang nay cung mot gia -> gia khong mo ho; van liet ke phien ban de nguoi dung chon.
        result.currency = "VND"
        result.listed_price_vnd = variant_prices.pop()
        result.raw_price = str(result.listed_price_vnd)
        result.price_kind = "list"
    elif has_type(offers, "AggregateOffer") or has_type(product, "ProductGroup"):
        result.price_kind = "range"
        result.raw_price = str(offers.get("lowPrice", "")) + " — " + str(offers.get("highPrice", ""))
    else:
        raw_price = offers.get("price")
        result.raw_price = str(raw_price)[:100] if raw_price is not None else None
        result.currency = text(offers.get("priceCurrency"), 8)
        result.listed_price_vnd = vnd_price(raw_price, result.currency)
        result.price_kind = "list" if result.listed_price_vnd is not None else "unknown"
    lower_name = (result.product_name or "").lower()
    if "đặt cọc" in lower_name or "deposit" in lower_name:
        result.price_kind, result.listed_price_vnd = "deposit", None
    if "/tháng" in lower_name or "mỗi tháng" in lower_name:
        result.price_kind, result.listed_price_vnd = "per_installment", None
    for variant in (page_variants or raw_variants)[:20]:
        if isinstance(variant, dict) and text(variant.get("name"), 300):
            # Variant identity is displayed but never silently selected.
            v_offer = variant.get("offers") if isinstance(variant.get("offers"), dict) else {}
            result.variants.append(ProductUrlVariant(
                label=text(variant.get("name"), 300), sku=text(variant.get("sku"), 100),
                listed_price_vnd=vnd_price(v_offer.get("price"), text(v_offer.get("priceCurrency"), 8))))
    rating = product.get("aggregateRating") if isinstance(product.get("aggregateRating"), dict) else {}
    try:
        best = Decimal(str(rating.get("bestRating") or 5))
        value = Decimal(str(rating.get("ratingValue"))) if rating.get("ratingValue") is not None else None
        if value is not None and value.is_finite() and best > 0 and 0 <= value <= best:
            result.rating_value = float(round(value * 5 / best, 2))
            count = rating.get("ratingCount") or rating.get("reviewCount")
            result.rating_count = int(count) if str(count).isdigit() else None
    except (InvalidOperation, ValueError):
        pass
    image_candidates = image_urls(product.get("image"))
    for v in page_variants:
        image_candidates += image_urls(v.get("image"))
    if not image_candidates and meta_same_page:
        image_candidates = [
            _https_image(v.strip())
            for v in (*parser.meta.get("og:image:secure_url", []), *parser.meta.get("og:image", []))
            if isinstance(v, str) and v.strip()
        ]
    seen = set()
    for candidate in image_candidates:
        try:
            url = safe_url(urljoin(current, candidate), image=True)
        except AcquisitionError:
            result.warnings.append("Ảnh ngoài phạm vi nguồn được hỗ trợ đã bị bỏ qua.")
            continue
        if identity_key(url) == current_key:
            continue
        if url not in seen and len(result.images) < 3:
            seen.add(url)
            result.images.append(AcquiredImage(source_url=url, source_id=f"url_img_{len(seen)}", state="discovered"))
    source_id = "url_product_page"
    result.sources = [EvidenceSource(source_id=source_id, source_type="reference_url", label=f"Trang sản phẩm đã tải ({method})", reference_url=current)]
    result.sources.extend(EvidenceSource(source_id=item.source_id, source_type="reference_url",
        label=f"URL ảnh trong {method}, chưa tải ảnh", reference_url=item.source_url) for item in result.images)
    for field in ("product_name", "description", "sku", "variant", "listed_price_vnd", "rating_value"):
        if getattr(result, field) is not None:
            result.field_evidence[field] = [EvidenceRef(source_id=source_id, provenance="observed", note=f"{method} do trang cung cấp; chưa được người dùng xác nhận.")]
    result.method = {"JSON-LD": "public_jsonld", "microdata": "public_microdata", "Open Graph": "public_opengraph"}[method]
    result.missing_information = ["Phí vận chuyển và giảm giá có điều kiện chưa được xác nhận."]
    result.missing_information.append(
        "Chỉ có điểm đánh giá tổng hợp do trang công bố; chưa đọc nội dung đánh giá hay xác minh người bán."
        if result.rating_value is not None else "Trang không công bố điểm đánh giá; chưa xác minh người bán.")
    if not result.description:
        result.missing_information.append("Nguồn chưa cung cấp mô tả hoặc thông số sản phẩm.")
    if not result.images:
        result.missing_information.append("Chưa tìm thấy ảnh sản phẩm hợp lệ trong dữ liệu có cấu trúc.")
    if result.listed_price_vnd is None:
        result.missing_information.append("Chưa có giá VND duy nhất; hãy chọn phiên bản và nhập giá thực trả.")
    if result.variants:
        result.missing_information.append("Chưa chọn biến thể sản phẩm.")
    result.warnings.append("Giá trang là giá niêm yết/offer, không phải tổng thanh toán. Hãy kiểm tra và xác nhận trước khi tính.")
    return result


def validated_image(data: bytes, mime: str, max_pixels: int) -> None:
    """Optional real decoder; fail closed when unavailable, never trust just MIME."""
    expected = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP"}
    if mime not in expected:
        raise AcquisitionError("IMAGE_MIME_UNSUPPORTED")
    try:
        from PIL import Image
    except ImportError:
        raise AcquisitionError("IMAGE_DECODER_UNAVAILABLE") from None
    try:
        with Image.open(BytesIO(data)) as image:
            if image.format != expected[mime] or min(image.size) < 100 or image.width * image.height > max_pixels:
                raise AcquisitionError("IMAGE_INVALID_DIMENSIONS_OR_TYPE")
            image.verify()
        with Image.open(BytesIO(data)) as image:
            image.load()
    except AcquisitionError:
        raise
    except Exception:
        raise AcquisitionError("IMAGE_DECODE_FAILED") from None


def acquire_product(payload: ProductUrlRequest, request_id: str, settings: Settings, *, fetch=fetch_public) -> ProductUrlResult:
    result = ProductUrlResult(request_id=request_id, input_revision=payload.input_revision,
                              original_url=payload.url, status="partial", captured_at=datetime.now(timezone.utc))
    try:
        url = safe_url(payload.url.strip())
    except AcquisitionError as exc:
        result.status = "unsupported" if exc.reason == "UNSUPPORTED_HOST" else "blocked"
        result.reason = exc.reason
        return result
    result.platform = PLATFORM_BY_HOST.get(urlsplit(url).hostname or "")
    result.adapter_version = f"{result.platform}-structured.v2"
    result.resolved_url = url
    deadline = time.monotonic() + settings.url_acquisition_budget_seconds
    try:
        final, status, mime, data = fetch(url, settings, deadline)
        result.http_status = status
        result.resolved_url = safe_url(final)
        if status != 200:
            result.status = "not_found" if status in (404, 410) else "blocked" if status in (401, 403, 429) else "error"
            result.reason = f"SOURCE_HTTP_{status}"
            return result
        if mime not in ("text/html", "application/xhtml+xml"):
            raise AcquisitionError("NOT_HTML")
        normalize_page(data.decode("utf-8", errors="replace"), result)
        if not result.product_name or result.status == "blocked":
            return result
        attachments = []
        for index, item in enumerate(result.images):
            try:
                _, code, image_mime, image_data = fetch(item.source_url, settings, deadline, image=True)
                if code != 200:
                    raise AcquisitionError(f"IMAGE_HTTP_{code}")
                if len(image_data) > settings.url_image_max_bytes:
                    raise AcquisitionError("IMAGE_TOO_LARGE")
                validated_image(image_data, image_mime, settings.url_image_max_pixels)
                attachments.append(ImageAttachment(image_id=f"url_img_{index+1}", mime_type=image_mime,
                                                   data_base64=base64.b64encode(image_data).decode("ascii")))
                item.state = "downloaded"
                source = next(s for s in result.sources if s.source_id == item.source_id)
                source.source_type = "uploaded_image"
                source.label = "Ảnh sản phẩm đã tải và giải mã"
                source.image_id = f"url_img_{index+1}"
            except AcquisitionError as exc:
                item.state, item.reason = "unavailable", exc.reason
        # Only acquired facts, no gold labels or financial profile, enter the existing AI path.
        facts = {"name": result.product_name, "description": result.description, "variant": result.variant,
                 "rating_value_of_5": result.rating_value, "rating_count": result.rating_count,
                 "sku": result.sku, "raw_price": result.raw_price, "currency": result.currency,
                 "price_kind": result.price_kind, "listed_price_vnd": result.listed_price_vnd,
                 "source_url": result.resolved_url, "captured_at": result.captured_at.isoformat()}
        result.analysis_input = ProductInput(input_revision=payload.input_revision, text=json.dumps(facts, ensure_ascii=False),
                                            reference_url=result.resolved_url,
                                            images=attachments)
        result.status = "ready_for_confirmation" if result.listed_price_vnd is not None and not result.variants and all(i.state == "downloaded" for i in result.images) else "partial"
        result.captured_at = datetime.now(timezone.utc)
    except AcquisitionError as exc:
        result.status, result.reason = "error", exc.reason
    except (ValueError, RecursionError):
        result.status, result.reason = "partial", "SOURCE_PARSE_FAILED"
    return result
