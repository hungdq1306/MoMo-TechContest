"""Cac kieu du lieu va rang buoc dung chung cho API contract v0.1."""

from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, Field

MAX_SAFE_INT_JS = 9_007_199_254_740_991

NonNegativeMoneyVnd = Annotated[int, Field(ge=0, le=MAX_SAFE_INT_JS)]
PositiveMoneyVnd = Annotated[int, Field(gt=0, le=MAX_SAFE_INT_JS)]
SignedMoneyVnd = Annotated[int, Field(ge=-MAX_SAFE_INT_JS, le=MAX_SAFE_INT_JS)]


class AnalysisStatus(StrEnum):
    """Trang thai ket qua phan tich san pham va nhu cau."""

    READY = "ready"
    NEEDS_CONFIRMATION = "needs_confirmation"
    NEEDS_MORE_DATA = "needs_more_data"


class PlanStatus(StrEnum):
    """Trang thai tung phuong an thanh toan trong ket qua mo phong."""

    READY = "ready"
    INCOMPLETE_TERMS = "incomplete_terms"
    UNSUPPORTED_TERMS = "unsupported_terms"
    NOT_APPLICABLE = "not_applicable"


class SimulationOverallStatus(StrEnum):
    """Trang thai tong the cua bao cao mo phong dong tien."""

    READY = "ready"
    NEEDS_CONFIRMATION = "needs_confirmation"
    INCOMPLETE_TERMS = "incomplete_terms"
    UNSUPPORTED_TERMS = "unsupported_terms"


class ProvenanceKind(StrEnum):
    """Nguon goc cua du lieu hoac nhan dinh."""

    OBSERVED = "observed"
    USER_CONFIRMED = "user_confirmed"
    ASSUMED = "assumed"
    MISSING = "missing"


class ApiErrorCode(StrEnum):
    """Ma loi chuan hoa tren toan bo /api/*."""

    VALIDATION_ERROR = "VALIDATION_ERROR"
    PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE"
    NOT_FOUND = "NOT_FOUND"
    RATE_LIMITED = "RATE_LIMITED"
    NOT_IMPLEMENTED = "NOT_IMPLEMENTED"
    PROVIDER_NOT_CONFIGURED = "PROVIDER_NOT_CONFIGURED"
    PROVIDER_TIMEOUT = "PROVIDER_TIMEOUT"
    PROVIDER_UNAVAILABLE = "PROVIDER_UNAVAILABLE"
    PROVIDER_BAD_OUTPUT = "PROVIDER_BAD_OUTPUT"
    INTERNAL_ERROR = "INTERNAL_ERROR"


class FieldError(BaseModel):
    """Chi tiet loi theo tung truong du lieu."""

    field: str = Field(description="Duong dan truong bi loi, vi du body.text")
    message: str = Field(description="Thong bao loi de doc cho nguoi dung hoac dev")
    code: str = Field(description="Ma loi validation chuan hoa")


class ApiErrorDetail(BaseModel):
    """Noi dung loi ben trong error envelope."""

    code: ApiErrorCode
    message: str
    field_errors: list[FieldError] = Field(default_factory=list)
    retryable: bool = False


class ApiError(BaseModel):
    """Error envelope thong nhat cho moi phan hoi loi cua /api/*."""

    request_id: str
    error: ApiErrorDetail


class EvidenceSource(BaseModel):
    """Mot nguon du lieu dau vao duoc gan source_id de truy vet."""

    source_id: str = Field(min_length=1, max_length=64)
    source_type: Literal["pasted_text", "uploaded_image", "reference_url", "user_input"]
    label: str = Field(min_length=1, max_length=200)
    image_id: str | None = Field(default=None, max_length=64)
    reference_url: str | None = Field(default=None, max_length=2048)
    excerpt: str | None = Field(default=None, max_length=500)


class EvidenceRef(BaseModel):
    """Tham chieu bang chung tro toi mot EvidenceSource cu the."""

    source_id: str = Field(min_length=1, max_length=64)
    provenance: ProvenanceKind
    excerpt: str | None = Field(default=None, max_length=500)
    note: str | None = Field(default=None, max_length=300)
