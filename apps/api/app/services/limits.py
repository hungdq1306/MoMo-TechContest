"""Gioi han concurrency va rate limit in-memory cho cac endpoint goi AI (T-06).

Gioi han da biet (docs/10-security-privacy.md): trang thai nam trong bo nho cua MOT tien trinh ASGI;
chay nhieu worker/replica thi moi tien trinh co bo dem rieng -> can store chung hoac gioi han o reverse proxy.
"""

from __future__ import annotations

import asyncio
import math
import time
from collections import deque
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

from fastapi import Request

from app.errors import ApiException
from app.schemas.common import ApiErrorCode

WINDOW_SECONDS = 60.0
MAX_TRACKED_CLIENTS = 10_000
BUSY_RETRY_AFTER_SECONDS = 5


class SlidingWindowRateLimiter:
    """Dem so request trong cua so truot 60s theo client key."""

    def __init__(
        self,
        max_requests: int,
        window_seconds: float = WINDOW_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_requests = max_requests
        self.window = window_seconds
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}

    def check(self, key: str) -> int | None:
        """Ghi nhan mot request; tra None neu cho phep, hoac so giay can cho neu vuot nguong."""
        if self.max_requests <= 0:
            return None
        now = self._clock()
        hits = self._hits.get(key)
        if hits is None:
            if len(self._hits) >= MAX_TRACKED_CLIENTS:
                self._prune(now)
            hits = self._hits.setdefault(key, deque())
        while hits and now - hits[0] >= self.window:
            hits.popleft()
        if len(hits) >= self.max_requests:
            return max(1, math.ceil(self.window - (now - hits[0])))
        hits.append(now)
        return None

    def _prune(self, now: float) -> None:
        stale = [k for k, h in self._hits.items() if not h or now - h[-1] >= self.window]
        for k in stale:
            del self._hits[k]
        if len(self._hits) >= MAX_TRACKED_CLIENTS:  # van day: bo key cu nhat
            oldest = min(self._hits, key=lambda k: self._hits[k][-1])
            del self._hits[oldest]


class AnalysisGuard:
    """Ket hop rate limit theo client va semaphore concurrency cho luot goi AI."""

    def __init__(self, *, max_concurrent: int, max_per_minute: int, trust_proxy_headers: bool) -> None:
        self.max_concurrent = max(1, max_concurrent)
        self._active = 0
        self._lock = asyncio.Lock()
        self.limiter = SlidingWindowRateLimiter(max_per_minute)
        self.trust_proxy_headers = trust_proxy_headers

    def client_key(self, request: Request) -> str:
        if self.trust_proxy_headers:
            # Proxy tin cay (1 hop) NOI IP that vao cuoi; cac phan tu dau do client tu gui -> co the gia.
            forwarded = request.headers.get("x-forwarded-for", "")
            hops = [h.strip() for h in forwarded.split(",") if h.strip()]
            if hops:
                return hops[-1][:64]
        return request.client.host if request.client else "unknown"

    @asynccontextmanager
    async def slot(self, request: Request) -> AsyncIterator[None]:
        retry_after = self.limiter.check(self.client_key(request))
        if retry_after is not None:
            raise ApiException(
                status_code=429,
                code=ApiErrorCode.RATE_LIMITED,
                message=(
                    f"Ban da gui qua nhieu yeu cau phan tich trong {int(self.limiter.window)} giay. "
                    f"Vui long thu lai sau {retry_after} giay."
                ),
                retryable=True,
                headers={"Retry-After": str(retry_after)},
            )
        async with self._lock:
            if self._active >= self.max_concurrent:
                busy = True
            else:
                busy = False
                self._active += 1
        if busy:
            raise ApiException(
                status_code=429,
                code=ApiErrorCode.RATE_LIMITED,
                message="He thong dang xu ly nhieu yeu cau phan tich cung luc. Vui long thu lai sau vai giay.",
                retryable=True,
                headers={"Retry-After": str(BUSY_RETRY_AFTER_SECONDS)},
            )
        try:
            yield
        finally:
            async with self._lock:
                self._active -= 1

    @property
    def active(self) -> int:
        return self._active
