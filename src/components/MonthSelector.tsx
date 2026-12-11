interface MonthSelectorProps {
  value: Date;
  onChange: (date: Date) => void;
}

function isValidDate(value: Date) {
  return !Number.isNaN(value.getTime());
}

function formatMonthValue(value: Date) {
  const safeValue = isValidDate(value) ? value : new Date();
  return `${safeValue.getFullYear()}-${String(safeValue.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(value: Date, delta: number) {
  return new Date(value.getFullYear(), value.getMonth() + delta, 1);
}

export function MonthSelector({ value, onChange }: MonthSelectorProps) {
  const title = (isValidDate(value) ? value : new Date()).toLocaleDateString("he-IL", { month: "long", year: "numeric" });

  return (
    <div className="month-nav">
      <button type="button" className="icon-button" aria-label="חודש קודם" onClick={() => onChange(shiftMonth(value, -1))}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
      <label className="month-nav-title">
        <span>{title}</span>
        {/* The native picker stays available for jumping to a distant month. */}
        <input
          type="month"
          aria-label="בחירת חודש"
          value={formatMonthValue(value)}
          onChange={(event) => {
            const [year, month] = event.target.value.split("-").map(Number);
            if (year && month) {
              onChange(new Date(year, month - 1, 1));
            }
          }}
        />
      </label>
      <button type="button" className="icon-button" aria-label="חודש הבא" onClick={() => onChange(shiftMonth(value, 1))}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="m15 6-6 6 6 6" />
        </svg>
      </button>
    </div>
  );
}
