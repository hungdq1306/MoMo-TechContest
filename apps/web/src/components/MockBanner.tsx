import type { MockScenarioEntry } from "../fixtures/scenarios";

interface MockBannerProps {
  scenarios: MockScenarioEntry[];
  selectedId: string;
  onSelect: (id: string) => void;
  onLoadPreset?: (id: string) => void;
  simulatedDelayMs?: number;
  onChangeDelayMs?: (ms: number) => void;
  presetNotice?: string | null;
}

export function MockBanner({
  scenarios,
  selectedId,
  onSelect,
  onLoadPreset,
  simulatedDelayMs = 0,
  onChangeDelayMs,
  presetNotice = null,
}: MockBannerProps) {
  const current = scenarios.find((s) => s.fixture_id === selectedId);
  return (
    <div
      role="status"
      aria-label="Cảnh báo chế độ dữ liệu mẫu"
      className="border-b border-amber-300 bg-amber-50/95 px-4 py-3 text-amber-950 backdrop-blur-xs sm:sticky sm:top-0 sm:z-30"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-amber-900 px-2.5 py-1 text-xs font-bold tracking-wide text-amber-50">
            DỮ LIỆU MẪU PHÁT TRIỂN
          </span>
          <span className="text-sm font-medium">
            Chế độ fixture cục bộ — chưa kết nối AI thật hay backend live.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs font-medium">
            <span>Ca mẫu:</span>
            <select
              aria-label="Chọn ca mẫu fixture"
              value={selectedId}
              onChange={(e) => onSelect(e.target.value)}
              className="rounded-lg border border-amber-400 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              {scenarios.map((item) => (
                <option key={item.fixture_id} value={item.fixture_id}>
                  {item.fixture_id}
                </option>
              ))}
            </select>
          </label>

          {onLoadPreset && (
            <button
              type="button"
              onClick={() => onLoadPreset(selectedId)}
              className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
            >
              Nạp ca mẫu
            </button>
          )}

          {onChangeDelayMs && (
            <label className="flex items-center gap-1 text-xs font-medium">
              <span>Độ trễ giả lập:</span>
              <select
                aria-label="Độ trễ giả lập dev"
                value={String(simulatedDelayMs)}
                onChange={(e) => onChangeDelayMs(Number(e.target.value))}
                className="rounded-lg border border-amber-400 bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                <option value="0">0 ms</option>
                <option value="600">600 ms</option>
                <option value="1500">1500 ms</option>
              </select>
            </label>
          )}
        </div>
      </div>

      {current && (
        <p className="mx-auto mt-1.5 max-w-6xl text-xs text-amber-900">
          <strong>Mô tả fixture:</strong> {current.description} (provenance:{" "}
          <code>{current.provenance}</code>)
        </p>
      )}
      {presetNotice && (
        <p className="mx-auto mt-1 max-w-6xl text-xs font-medium text-amber-950">
          {presetNotice}
        </p>
      )}
    </div>
  );
}
