"""Additive URL acquisition contract; extracted data is always unconfirmed."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.analyze import ProductInput
from app.schemas.common import EvidenceRef, EvidenceSource, NonNegativeMoneyVnd


class ProductUrlRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    input_revision: int = Field(default=1, ge=1)


class ProductUrlVariant(BaseModel):
    label: str = Field(max_length=300)
    sku: str | None = None
    listed_price_vnd: NonNegativeMoneyVnd | None = None


class AcquiredImage(BaseModel):
    source_url: str
    source_id: str
    state: Literal["discovered", "downloaded", "unavailable"]
    reason: str | None = None


class ProductUrlResult(BaseModel):
    request_id: str
    contract_version: Literal["v0.1"] = "v0.1"
    input_revision: int
    status: Literal["ready_for_confirmation", "partial", "unsupported", "blocked", "not_found", "error"]
    reason: str | None = None
    original_url: str
    resolved_url: str | None = None
    platform: str | None = None
    method: Literal["public_jsonld", "public_microdata", "public_opengraph"] = "public_jsonld"
    adapter_version: str = "nhanam-jsonld.v1"
    captured_at: datetime
    acquisition_source: Literal["live"] = "live"
    http_status: int | None = None
    product_name: str | None = None
    description: str | None = None
    sku: str | None = None
    variant: str | None = None
    variants: list[ProductUrlVariant] = Field(default_factory=list, max_length=20)
    raw_price: str | None = None
    currency: str | None = None
    price_kind: Literal["exact", "list", "range", "deposit", "per_installment", "conditional", "unknown"] = "unknown"
    listed_price_vnd: NonNegativeMoneyVnd | None = None
    rating_value: float | None = Field(default=None, ge=0, le=5, description="Diem danh gia tong hop quy ve thang 5 (AggregateRating do trang cong bo).")
    rating_count: int | None = Field(default=None, ge=0, description="So luot danh gia (ratingCount, khong co thi reviewCount).")
    images: list[AcquiredImage] = Field(default_factory=list, max_length=3)
    images_sent_to_model: Literal[0] = 0
    sources: list[EvidenceSource] = Field(default_factory=list)
    field_evidence: dict[str, list[EvidenceRef]] = Field(default_factory=dict)
    missing_information: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    analysis_input: ProductInput | None = None
    requires_user_confirmation: Literal[True] = True
