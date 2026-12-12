import { useEffect, useState } from "react";
import { fetchSettings, saveSettings } from "../services/api";
import { useAuth } from "../services/auth-context";
import { formatSupabaseError } from "../services/errors";
import type { UserSettings } from "../types";

const defaultSettings: UserSettings = {
  base_rate: 60,
  default_off_hours: 9,
  default_sick_hours: 9,
};

const labels = {
  title: "הגדרות",
  baseRate: "תעריף בסיס (₪ לשעה)",
  sickHours: "שעות מחלה ברירת מחדל",
  offHours: "שעות יום חופש ברירת מחדל",
  save: "שמירת הגדרות",
  saveSuccess: "ההגדרות נשמרו",
  loadError: "אי אפשר לטעון את ההגדרות",
  saveError: "אי אפשר לשמור את ההגדרות",
} as const;

export function SettingsPage() {
  const { user } = useAuth();
  // Reload on a different user only, not on a session refresh, which used to wipe unsaved edits.
  const userId = user?.id;
  const [settings, setSettings] = useState<UserSettings>(defaultSettings);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) {
      return;
    }

    let isActive = true;
    setMessage("");

    fetchSettings(userId)
      .then((loadedSettings) => {
        if (!isActive) {
          return;
        }

        setSettings(loadedSettings);
      })
      .catch((loadError) => {
        if (!isActive) {
          return;
        }

        setMessage(formatSupabaseError(loadError, labels.loadError));
      });

    return () => {
      isActive = false;
    };
  }, [userId]);

  async function handleSave() {
    if (!user) {
      return;
    }

    if (!(settings.base_rate > 0) || !(settings.default_sick_hours > 0) || !(settings.default_off_hours > 0)) {
      setMessage("כל הערכים חייבים להיות גדולים מ-0");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      await saveSettings({ ...settings, user_id: user.id });
      setMessage(labels.saveSuccess);
    } catch (saveError) {
      setMessage(formatSupabaseError(saveError, labels.saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack">
      <section className="card form-grid">
        <h2>{labels.title}</h2>
        <div className="field">
          <label htmlFor="settings-base-rate">{labels.baseRate}</label>
          <input
            id="settings-base-rate"
            type="number"
            value={settings.base_rate}
            onChange={(event) => setSettings((current) => ({ ...current, base_rate: Number(event.target.value) }))}
          />
        </div>
        <div className="field">
          <label htmlFor="settings-sick-hours">{labels.sickHours}</label>
          <input
            id="settings-sick-hours"
            type="number"
            value={settings.default_sick_hours}
            onChange={(event) =>
              setSettings((current) => ({ ...current, default_sick_hours: Number(event.target.value) }))
            }
          />
        </div>
        <div className="field">
          <label htmlFor="settings-off-hours">{labels.offHours}</label>
          <input
            id="settings-off-hours"
            type="number"
            value={settings.default_off_hours}
            onChange={(event) =>
              setSettings((current) => ({ ...current, default_off_hours: Number(event.target.value) }))
            }
          />
        </div>
        {message ? <p className={message === labels.saveSuccess ? "muted" : "error-text"}>{message}</p> : null}
        <button disabled={saving} onClick={() => void handleSave()}>
          {labels.save}
        </button>
      </section>
    </div>
  );
}
