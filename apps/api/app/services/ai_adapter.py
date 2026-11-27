"""Interface AI adapter cho giai doan M0 (chua goi model that).

Developer B trien khai adapter Gemini that trong nhiem vu MVP B2.
"""

from typing import Protocol

from app.schemas.analyze import AnalysisResult, ProductInput
from app.schemas.what_if import WhatIfRequest, WhatIfResult

PROMPT_VERSION_ANALYZE = "analyze.v0.1"
PROMPT_VERSION_WHAT_IF = "what_if.v0.1"


class MultimodalAnalyzer(Protocol):
    """Hop dong provider adapter cho phan tich san pham va de xuat what-if."""

    async def analyze(self, payload: ProductInput, request_id: str) -> AnalysisResult: ...

    async def propose_what_if(self, payload: WhatIfRequest, request_id: str) -> WhatIfResult: ...
