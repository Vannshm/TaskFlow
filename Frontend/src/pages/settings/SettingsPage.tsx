import { useState } from "react";
import type { FormEvent } from "react";
import { Check, Eye, EyeOff, KeyRound, Monitor, ShieldCheck, Sparkles } from "lucide-react";
import "./SettingsPage.css";

export interface WorkspacePreferences {
  compactLayout: boolean;
  reduceMotion: boolean;
}

interface SettingsPageProps {
  preferences: WorkspacePreferences;
  onPreferenceChange: (key: keyof WorkspacePreferences, value: boolean) => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

export default function SettingsPage({
  preferences,
  onPreferenceChange,
  onChangePassword,
}: SettingsPageProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("Your new password must be at least 8 characters.");
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setPasswordError("Your new password must be no longer than 72 UTF-8 bytes.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Your password has been changed.");
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Could not change your password.");
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="tf-settings-page">
      <section className="tf-settings-intro tf-panel">
        <span className="tf-settings-intro-icon"><ShieldCheck size={19} /></span>
        <div>
          <h2>Make TaskFlow work your way</h2>
          <p>Manage your account security and the way this workspace feels on this device.</p>
        </div>
      </section>

      <div className="tf-settings-grid">
        <section className="tf-panel tf-settings-card">
          <div className="tf-settings-section-heading">
            <span className="tf-settings-icon security"><KeyRound size={16} /></span>
            <div><h2>Account security</h2><p>Change the password you use to sign in.</p></div>
          </div>

          <form className="tf-settings-password-form" onSubmit={submitPassword}>
            <label className="tf-settings-field">
              <span>Current password</span>
              <div className="tf-settings-password-input">
                <input
                  type={showCurrentPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button type="button" onClick={() => setShowCurrentPassword((value) => !value)} aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}>
                  {showCurrentPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            <label className="tf-settings-field">
              <span>New password</span>
              <div className="tf-settings-password-input">
                <input
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  required
                />
                <button type="button" onClick={() => setShowNewPassword((value) => !value)} aria-label={showNewPassword ? "Hide new password" : "Show new password"}>
                  {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <small>Use at least 8 characters. A longer, unique passphrase is recommended.</small>
            </label>

            <label className="tf-settings-field">
              <span>Confirm new password</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
              />
            </label>

            {passwordError && <p className="tf-settings-feedback error" role="alert">{passwordError}</p>}
            {passwordSuccess && <p className="tf-settings-feedback success" role="status"><Check size={14} /> {passwordSuccess}</p>}

            <div className="tf-settings-form-actions">
              <span>Your current password is required to make this change.</span>
              <button className="tf-primary-button" type="submit" disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword}>
                <KeyRound size={14} /> {savingPassword ? "Updating…" : "Update password"}
              </button>
            </div>
          </form>
        </section>

        <section className="tf-panel tf-settings-card">
          <div className="tf-settings-section-heading">
            <span className="tf-settings-icon appearance"><Monitor size={16} /></span>
            <div><h2>Appearance & interaction</h2><p>These preferences are saved in this browser only.</p></div>
          </div>

          <div className="tf-settings-preference">
            <div>
              <strong>Compact workspace</strong>
              <p>Reduce some spacing so more project content fits on screen.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.compactLayout}
              className={preferences.compactLayout ? "tf-settings-switch active" : "tf-settings-switch"}
              onClick={() => onPreferenceChange("compactLayout", !preferences.compactLayout)}
            >
              <span />
            </button>
          </div>

          <div className="tf-settings-preference">
            <div>
              <strong>Reduce motion</strong>
              <p>Minimize transitions and animations throughout the workspace.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.reduceMotion}
              className={preferences.reduceMotion ? "tf-settings-switch active" : "tf-settings-switch"}
              onClick={() => onPreferenceChange("reduceMotion", !preferences.reduceMotion)}
            >
              <span />
            </button>
          </div>

          <div className="tf-settings-local-note"><Sparkles size={14} /> These settings apply immediately and stay on this device.</div>
        </section>
      </div>
    </div>
  );
}
