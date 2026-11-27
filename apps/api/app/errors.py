"""Xu ly loi thong nhat, request_id va gioi han kich thuoc body HTTP."""

from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import get_settings
from app.schemas.common import ApiError, ApiErrorCode, ApiErrorDetail, FieldError

REQUEST_ID_HEADER = "X-Request-ID"


class ApiException(Exception):
    """Ngoai le nghiep vu hoac trang thai API chuan hoa theo ApiError."""

    def __init__(
        self,
        *,
        status_code: int,
        code: ApiErrorCode,
        message: str,
        field_errors: list[FieldError] | None = None,
        retryable: bool = False,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.field_errors = field_errors or []
        self.retryable = retryable


def get_request_id(request: Request) -> str:
    """Lay request_id da gan cho request hien tai hoac sinh moi neu thieu."""
    existing = getattr(request.state, "request_id", None)
    if isinstance(existing, str) and existing:
        return existing
    generated = f"req_{uuid4().hex[:16]}"
    request.state.request_id = generated
    return generated


def build_error_response(
    *,
    request: Request,
    status_code: int,
    code: ApiErrorCode,
    message: str,
    field_errors: list[FieldError] | None = None,
    retryable: bool = False,
) -> JSONResponse:
    """Tao JSONResponse mang dung error envelope va header X-Request-ID."""
    req_id = get_request_id(request)
    payload = ApiError(
        request_id=req_id,
        error=ApiErrorDetail(
            code=code,
            message=message,
            field_errors=field_errors or [],
            retryable=retryable,
        ),
    )
    return JSONResponse(
        status_code=status_code,
        content=payload.model_dump(mode="json"),
        headers={REQUEST_ID_HEADER: req_id},
    )


class RequestIdMiddleware(BaseHTTPMiddleware):
    """Gan request_id cho moi request va phan hoi."""

    async def dispatch(self, request: Request, call_next):
        incoming = request.headers.get(REQUEST_ID_HEADER, "").strip()
        if incoming and len(incoming) <= 64 and incoming.replace("-", "").replace("_", "").isalnum():
            request.state.request_id = incoming
        else:
            request.state.request_id = f"req_{uuid4().hex[:16]}"
        response = await call_next(request)
        response.headers[REQUEST_ID_HEADER] = request.state.request_id
        return response


class BodySizeLimitMiddleware:
    """Pure ASGI middleware kiem tra gioi han tong body (mac dinh 10 MiB) truoc khi parse JSON."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        settings = get_settings()
        max_bytes = settings.max_request_bytes
        headers = {k.lower(): v for k, v in scope.get("headers", [])}
        req_id = headers.get(b"x-request-id", b"").decode("ascii", errors="ignore").strip()
        if not (req_id and len(req_id) <= 64 and req_id.replace("-", "").replace("_", "").isalnum()):
            req_id = f"req_{uuid4().hex[:16]}"

        # Fast-path check Content-Length header
        content_length_raw = headers.get(b"content-length")
        if content_length_raw is not None:
            try:
                content_length = int(content_length_raw.decode("ascii"))
            except ValueError:
                content_length = -1
            if content_length > max_bytes:
                await self._send_413(send, req_id, max_bytes)
                return

        # Stream-safe check for chunked or unannounced payload sizes on /api/*
        path: str = scope.get("path", "")
        method: str = scope.get("method", "GET")
        if path.startswith("/api/") and method in {"POST", "PUT", "PATCH"}:
            collected = bytearray()
            more_body = True
            while more_body:
                message = await receive()
                if message["type"] == "http.disconnect":
                    return
                if message["type"] == "http.request":
                    chunk = message.get("body", b"")
                    collected.extend(chunk)
                    if len(collected) > max_bytes:
                        await self._send_413(send, req_id, max_bytes)
                        return
                    more_body = message.get("more_body", False)
                else:
                    more_body = False

            body_bytes = bytes(collected)
            sent = False

            async def replay_receive():
                nonlocal sent
                if not sent:
                    sent = True
                    return {"type": "http.request", "body": body_bytes, "more_body": False}
                return {"type": "http.disconnect"}

            await self.app(scope, replay_receive, send)
            return

        await self.app(scope, receive, send)

    @staticmethod
    async def _send_413(send, req_id: str, max_bytes: int) -> None:
        payload = ApiError(
            request_id=req_id,
            error=ApiErrorDetail(
                code=ApiErrorCode.PAYLOAD_TOO_LARGE,
                message=f"Kich thuoc HTTP body vuot gioi han cho phep ({max_bytes} bytes).",
                field_errors=[],
                retryable=False,
            ),
        ).model_dump_json().encode("utf-8")
        await send(
            {
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"x-request-id", req_id.encode("ascii")),
                ],
            }
        )
        await send({"type": "http.response.body", "body": payload})


def register_exception_handlers(app: FastAPI) -> None:
    """Dang ky toan bo exception handler de khong co phan hoi loi lech chuan ApiError."""

    @app.exception_handler(ApiException)
    async def handle_api_exception(request: Request, exc: ApiException) -> JSONResponse:
        return build_error_response(
            request=request,
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
            field_errors=exc.field_errors,
            retryable=exc.retryable,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        field_errors: list[FieldError] = []
        for err in exc.errors():
            loc_parts = [str(part) for part in err.get("loc", [])]
            field_errors.append(
                FieldError(
                    field=".".join(loc_parts) if loc_parts else "body",
                    message=str(err.get("msg", "Du lieu khong hop le.")),
                    code=str(err.get("type", "validation_error")),
                )
            )
        return build_error_response(
            request=request,
            status_code=422,
            code=ApiErrorCode.VALIDATION_ERROR,
            message="Du lieu dau vao khong hop le theo hop dong API.",
            field_errors=field_errors,
            retryable=False,
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        code = ApiErrorCode.NOT_FOUND if exc.status_code == 404 else ApiErrorCode.VALIDATION_ERROR
        return build_error_response(
            request=request,
            status_code=exc.status_code,
            code=code,
            message=str(exc.detail or "Yeu cau khong hop le."),
            retryable=False,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, _exc: Exception) -> JSONResponse:
        return build_error_response(
            request=request,
            status_code=500,
            code=ApiErrorCode.INTERNAL_ERROR,
            message="Loi he thong noi bo; khong the xu ly yeu cau luc nay.",
            retryable=True,
        )
