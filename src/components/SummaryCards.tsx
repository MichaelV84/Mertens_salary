interface RateSummaryItem {
  label: string;
  hours: number;
}

interface SummaryCardsProps {
  total: number;
  hours: number;
  leaveHours: number;
  workingDays: number;
  rateSummary: RateSummaryItem[];
}

const RATE_NAMES: Record<string, string> = {
  "100%": "רגיל 100%",
  "125%": "נוספות 125%",
  "150%": "נוספות 150%",
  "+20%": "ערב +20%",
  "+30%": "לילה +30%",
  "+50%": "שבת/חג +50%",
  "+50% (200%)": "כיפור/בחירות +50% נוסף",
};

export function SummaryCards({ total, hours, leaveHours, workingDays, rateSummary }: SummaryCardsProps) {
  return (
    <section className="kpis" aria-label="סיכום החודש">
      <div className="kpi kpi-main">
        <span>ברוטו לפי חוזה</span>
        <b className="num">₪{total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
      </div>
      <div className="kpi">
        <span>שעות</span>
        <b className="num">{hours.toFixed(2)}</b>
      </div>
      <div className="kpi">
        <span>ימי עבודה</span>
        <b className="num">{workingDays}</b>
      </div>
      {leaveHours > 0 ? (
        <div className="kpi">
          <span>חופש/מחלה</span>
          <b className="num">{leaveHours.toFixed(2)}</b>
        </div>
      ) : null}
      {rateSummary.length ? (
        <div className="rate-chips">
          {rateSummary.map((item) => (
            <span key={item.label} className="rate-chip">
              {RATE_NAMES[item.label] ?? item.label} · <span className="num">{item.hours.toFixed(2)}</span>
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}
