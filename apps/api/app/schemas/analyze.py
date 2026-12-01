"""DTO cho endpoint POST /api/v1/analyze."""

import base64
import binascii
from datetime import datetime
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.common import (
    AnalysisStatus,
    EvidenceRef,
    EvidenceSource,
    NonNegativeMoneyVnd,
    ProvenanceKind,
)

ALLOWED_IMAGE_MIME_TYPES = ("image/jpeg", "image/png", "image/webp")
MAX_IMAGE_DECODED_BYTES = 2 * 1024 * 1024
MAX_IMAGES_PER_REQUEST = 3
MAX_TEXT_CHARS = 20_000
MAX_BASE64_CHARS = 2_900_000


class ImageAttachment(BaseModel):
    """Anh chup man hinh san pham ma hoa base64 kem metadata."""

    image_id: str = Field(min_length=1, max_length=64)
    mime_type: Literal["image/jpeg", "image/png", "image/webp"]
    data_base64: str = Field(min_length=4, max_length=MAX_BASE64_CHARS)
    filename: str | None = Field(default=None, max_length=255)

    @field_validator("data_base64")
    @classmethod
    def validate_base64_image(cls, value: str) -> str:
        """Kiem tra dinh dang base64 thuan va gioi han 2 MiB sau giai ma."""
        cleaned = value.strip()
        if cleaned.startswith("data:"):
            raise ValueError("data_base64 phai la chuoi base64 thuan, khong kem prefix data URI.")
        try:
            decoded = base64.b64decode(cleaned, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("data_base64 khong hop le.") from exc
        if len(decoded) == 0:
            raise ValueError("Anh upload rong.")
        if len(decoded) > MAX_IMAGE_DECODED_BYTES:
            raise ValueError(
                f"Kich thuoc anh sau giai ma vuot gioi han {MAX_IMAGE_DECODED_BYTES} bytes (2 MiB)."
            )
        return cleaned


class NeedsAnswer(BaseModel):
    """Cau tra loi cua nguoi dung cho cau hoi lam ro nhu cau."""

    question_id: str = Field(min_length=1, max_length=64)
    answer: str = Field(min_length=1, max_length=500)


class NeedsContext(BaseModel):
    """Ngu canh nhu cau mua sam do nguoi dung cung cap."""

    primary_goal: str | None = Field(default=None, max_length=500)
    usage_frequency: Literal["daily", "weekly", "occasional", "unknown"] | None = None
    urgency: Literal["urgent_broken", "planned_upgrade", "nice_to_have", "unknown"] | None = None
    has_existing_alternative: bool | None = None
    answers: list[NeedsAnswer] = Field(default_factory=list, max_length=3)


class ProductInput(BaseModel):
    """Dau vao cua /api/v1/analyze gom text, anh chup, URL tham chieu va nhu cau."""

    input_revision: int = Field(default=1, ge=1)
    text: str | None = Field(default=None, max_length=MAX_TEXT_CHARS)
    reference_url: str | None = Field(default=None, max_length=2048)
    images: list[ImageAttachment] = Field(default_factory=list, max_length=MAX_IMAGES_PER_REQUEST)
    needs_context: NeedsContext = Field(default_factory=NeedsContext)

    @field_validator("reference_url")
    @classmethod
    def validate_reference_url(cls, value: str | None) -> str | None:
        """Chi nhan URL http/https hop le lam tham chieu (backend khong fetch URL)."""
        if value is None or not value.strip():
            return None
        parsed = urlparse(value.strip())
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("reference_url phai la URL http hoac https hop le.")
        return value.strip()

    @model_validator(mode="after")
    def validate_has_text_or_images(self) -> "ProductInput":
        """Bat buoc co it nhat text hoac anh; URL rieng le khong du de phan tich."""
        has_text = bool(self.text and self.text.strip())
        has_images = len(self.images) > 0
        if not has_text and not has_images:
            if self.reference_url:
                raise ValueError(
                    "Analyze can van ban/anh; dung /api/v1/product-url de thu lay link duoc ho tro, hoac dan mo ta/tai anh."
                )
            raise ValueError("Can it nhat van ban mo ta san pham hoac 1 anh chup man hinh.")

        seen_ids = [img.image_id for img in self.images]
        if len(seen_ids) != len(set(seen_ids)):
            raise ValueError("image_id trong danh sach anh khong duoc trung nhau.")
        return self


class ExtractedProductDraft(BaseModel):
    """Du lieu san pham do AI trich xuat (chua phai du lieu da xac nhan de tinh tien)."""

    product_name: str | None = None
    variant: str | None = None
    category: str | None = None
    listed_price_vnd: NonNegativeMoneyVnd | None = None
    shipping_fee_vnd: NonNegativeMoneyVnd | None = None
    discount_vnd: NonNegativeMoneyVnd | None = None
    estimated_total_price_vnd: NonNegativeMoneyVnd | None = None
    seller_name: str | None = None
    warranty_summary: str | None = None
    condition: Literal["new", "used", "refurbished", "unknown"] = "unknown"
    currency: Literal["VND"] = "VND"
    field_evidence: dict[str, list[EvidenceRef]] = Field(default_factory=dict)


class EvidenceItem(BaseModel):
    """Mot luan diem bang chung gan voi source_id va loai nguon goc."""

    claim_id: str = Field(min_length=1, max_length=64)
    topic: Literal["specs", "price", "seller_policy", "reviews_or_feedback", "warranty", "other"]
    statement: str = Field(min_length=1, max_length=1000)
    provenance: ProvenanceKind
    evidence_refs: list[EvidenceRef] = Field(min_length=1)


class FollowUpQuestion(BaseModel):
    """Cau hoi lam ro nhu cau hoac du lieu thieu (toi da 3 cau moi luot)."""

    question_id: str = Field(min_length=1, max_length=64)
    prompt: str = Field(min_length=1, max_length=400)
    why_it_matters: str = Field(min_length=1, max_length=400)
    field_key: str = Field(min_length=1, max_length=64)
    choices: list[str] = Field(default_factory=list, max_length=6)


class NeedsAssessment(BaseModel):
    """Danh gia muc do phu hop nhu cau dua tren bang chung va ngu canh."""

    fit_summary: str = Field(min_length=1, max_length=1000)
    reasons: list[str] = Field(default_factory=list)
    missing_context: list[str] = Field(default_factory=list)
    provenance: ProvenanceKind


class AnalysisResult(BaseModel):
    """Ket qua phan tich dau ra cua POST /api/v1/analyze."""

    request_id: str
    contract_version: Literal["v0.1"] = "v0.1"
    input_revision: int = Field(ge=1)
    status: AnalysisStatus
    prompt_version: str
    model_id: str | None = None
    sources: list[EvidenceSource] = Field(default_factory=list)
    extracted_product: ExtractedProductDraft
    evidence_items: list[EvidenceItem] = Field(default_factory=list)
    needs_assessment: NeedsAssessment
    follow_up_questions: list[FollowUpQuestion] = Field(default_factory=list, max_length=3)
    missing_information: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    generated_at: datetime
