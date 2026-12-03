import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../api/client";
import { createLiveClient } from "../api/liveClient";
import type { ProductUrlResult } from "../api/types";
import { ProductUrlCapture } from "../features/budget/ProductUrlCapture";
import type { PurchaseCheckDraft } from "../features/budget/useCanMuaApp";

vi.mock("../api/client", () => ({ createApiClient: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

function Harness() {
  const [draft, setDraft] = useState<PurchaseCheckDraft>({
    reviewId: "test", productName: "", variant: "", priceText: "", isPriceConfirmed: false,
    categoryId: "", usagePurpose: "", hasExistingAlternative: "unknown", urgency: "unknown",
    aiText: "", aiReferenceUrl: "https://nhanam.vn/test-book", aiImages: [],
  });
  return <><ProductUrlCapture draft={draft} onUpdate={setDraft} />
    <input aria-label="Tên đang sửa" value={draft.productName} onChange={e => setDraft({ ...draft, productName: e.target.value })} />
    <input aria-label="Danh mục thử" value={draft.categoryId} onChange={e => setDraft({ ...draft, categoryId: e.target.value as PurchaseCheckDraft["categoryId"] })} />
    <output data-testid="price">{draft.priceText}</output>
    <output data-testid="confirmed">{String(draft.isPriceConfirmed)}</output>
  </>;
}

const acquired: ProductUrlResult = {
  acquisition_source: "live", adapter_version: "nhanam-jsonld.v1", contract_version: "v0.1",
  images_sent_to_model: 0, method: "public_jsonld", requires_user_confirmation: true,
  request_id: "url_test", input_revision: 1, status: "ready_for_confirmation",
  original_url: "https://nhanam.vn/test-book", resolved_url: "https://nhanam.vn/test-book",
  captured_at: "2026-12-01T00:00:00Z", product_name: "Synthetic book", listed_price_vnd: 90000,
  price_kind: "list", analysis_input: { input_revision: 1, text: "Synthetic acquired text", images: [], reference_url: "https://nhanam.vn/test-book" },
};

describe("Product URL acquisition", () => {
  it("prefills an unconfirmed draft, then changing URL clears acquired fields", async () => {
    vi.mocked(createApiClient).mockResolvedValue({ ...createLiveClient("/api/v1"), acquireProductUrl: vi.fn().mockResolvedValue(acquired) });
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Lấy thông tin" }));
    await waitFor(() => expect(screen.getByLabelText("Tên đang sửa")).toHaveProperty("value", "Synthetic book"));
    expect(screen.getByTestId("price").textContent).toBe("90000");
    expect(screen.getByTestId("confirmed").textContent).toBe("false");
    fireEvent.change(screen.getByLabelText("Dán link sản phẩm"), { target: { value: "https://nhanam.vn/another" } });
    expect(screen.getByTestId("price").textContent).toBe("");
  });

  it("late responses cannot overwrite a name edited during acquisition", async () => {
    let resolve!: (result: ProductUrlResult) => void;
    const response = new Promise<ProductUrlResult>(done => { resolve = done; });
    const acquire = vi.fn().mockReturnValue(response);
    vi.mocked(createApiClient).mockResolvedValue({ ...createLiveClient("/api/v1"), acquireProductUrl: acquire });
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Lấy thông tin" }));
    await waitFor(() => expect(acquire).toHaveBeenCalledOnce());
    fireEvent.change(screen.getByLabelText("Tên đang sửa"), { target: { value: "User edited" } });
    resolve(acquired);
    await waitFor(() => expect(screen.getByRole("button", { name: "Lấy thông tin" })).toHaveProperty("disabled", false));
    expect(screen.getByLabelText("Tên đang sửa")).toHaveProperty("value", "User edited");
  });

  it("unsupported source preserves manual input and offers text/image fallback", async () => {
    vi.mocked(createApiClient).mockResolvedValue({ ...createLiveClient("/api/v1"), acquireProductUrl: vi.fn().mockResolvedValue({
      ...acquired, status: "unsupported", reason: "UNSUPPORTED_HOST", analysis_input: null,
    }) });
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Tên đang sửa"), { target: { value: "Manual item" } });
    fireEvent.click(screen.getByRole("button", { name: "Lấy thông tin" }));
    await screen.findByText(/Nguồn chưa cung cấp/);
    expect(screen.getByLabelText("Tên đang sửa")).toHaveProperty("value", "Manual item");
    expect(screen.getByText(/Chưa lấy được nguồn thì thêm ảnh/)).toBeTruthy();
  });

  it("keeps category selection and accepts Enter key while not dropping result on unrelated draft changes", async () => {
    let resolve!: (result: ProductUrlResult) => void;
    const response = new Promise<ProductUrlResult>(done => { resolve = done; });
    const acquire = vi.fn().mockReturnValue(response);
    vi.mocked(createApiClient).mockResolvedValue({ ...createLiveClient("/api/v1"), acquireProductUrl: acquire });
    render(<Harness />);
    fireEvent.keyDown(screen.getByLabelText("Dán link sản phẩm"), { key: "Enter" });
    await waitFor(() => expect(acquire).toHaveBeenCalledOnce());
    fireEvent.change(screen.getByLabelText("Danh mục thử"), { target: { value: "education" } });
    resolve(acquired);
    await waitFor(() => expect(screen.getByLabelText("Tên đang sửa")).toHaveProperty("value", "Synthetic book"));
    expect(screen.getByLabelText("Danh mục thử")).toHaveProperty("value", "education");
  });
});
