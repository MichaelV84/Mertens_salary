import { useEffect, useRef, useState } from "react";

interface MonthSelectorProps {
  value: Date;
  onChange: (date: Date) => void;
}

function isValidDate(value: Date) {
  return !Number.isNaN(value.getTime());
}

function shiftMonth(value: Date, delta: number) {
  return new Date(value.getFullYear(), value.getMonth() + delta, 1);
}

const MONTH_NAMES = Array.from({ length: 12 }, (_, month) =>
  new Date(2000, month, 1).toLocaleDateString("he-IL", { month: "short" }),
);

export function MonthSelector({ value, onChange }: MonthSelectorProps) {
  const safeValue = isValidDate(value) ? value : new Date();
  const [open, setOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(safeValue.getFullYear());
  const rootRef = useRef<HTMLDivElement>(null);
  const title = safeValue.toLocaleDateString("he-IL", { month: "long", year: "numeric" });

  // Close the picker on Escape or a tap outside it.
  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div className="month-nav" ref={rootRef}>
      <button type="button" className="icon-button" aria-label="חודש קודם" onClick={() => onChange(shiftMonth(safeValue, -1))}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
      <button
        type="button"
        className="month-nav-title"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setPickerYear(safeValue.getFullYear());
          setOpen((current) => !current);
        }}
      >
        {title}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <button type="button" className="icon-button" aria-label="חודש הבא" onClick={() => onChange(shiftMonth(safeValue, 1))}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="m15 6-6 6 6 6" />
        </svg>
      </button>

      {open ? (
        <div className="month-picker" role="dialog" aria-label="בחירת חודש ושנה">
          <div className="month-picker-year">
            <button type="button" className="icon-button" aria-label="שנה קודמת" onClick={() => setPickerYear((year) => year - 1)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
            <strong className="num">{pickerYear}</strong>
            <button type="button" className="icon-button" aria-label="שנה הבאה" onClick={() => setPickerYear((year) => year + 1)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </button>
          </div>
          <div className="month-picker-grid">
            {MONTH_NAMES.map((name, month) => {
              const isCurrent = pickerYear === safeValue.getFullYear() && month === safeValue.getMonth();
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={isCurrent}
                  onClick={() => {
                    onChange(new Date(pickerYear, month, 1));
                    setOpen(false);
                  }}
                >
                  {name}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="ghost-button small"
            onClick={() => {
              const today = new Date();
              onChange(new Date(today.getFullYear(), today.getMonth(), 1));
              setOpen(false);
            }}
          >
            החודש הנוכחי
          </button>
        </div>
      ) : null}
    </div>
  );
}
