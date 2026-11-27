import type { MockScenarioEntry } from "../fixtures/scenarios";

interface MockBannerProps {
  scenarios: MockScenarioEntry[];
  selectedId: string;
  onSelect: (id: string) => void;
}

export function MockBanner({
  scenarios,
  selectedId,
  onSelect,
}: MockBannerProps) {
  const current = scenarios.find((s) => s.fixture_id === selectedId);
  return (
    <div
      role="status"
      aria-label="Cảnh báo chế độ dữ liệu mẫu"
      className="border-b border-amber-300 bg-amber-100 px-4 py-3 text-amber-950"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-amber-900 px-2.5 py-1 text-xs font-bold tracking-wide text-amber-50">
            DỮ LIỆU MẪU PHÁT TRIỂN
          </span>
          <span className="text-sm font-medium">
            Chế độ fixture cục bộ (không gọi backend thật hoặc AI).
          </span>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium">Tình huống fixture:</span>
          <select
            value={selectedId}
            onChange={(e) => onSelect(e.target.value)}
            className="rounded border border-amber-400 bg-white px-2.5 py-1 text-sm text-slate-900"
          >
            {scenarios.map((item) => (
              <option key={item.fixture_id} value={item.fixture_id}>
                {item.fixture_id}
              </option>
            ))}
          </select>
        </label>
      </div>
      {current && (
        <p className="mx-auto mt-1 max-w-6xl text-xs text-amber-900">
          {current.description} (provenance: {current.provenance})
        </p>
      )}
    </div>
  );
}
