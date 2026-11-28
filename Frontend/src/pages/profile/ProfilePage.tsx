import { useState } from "react";
import type { FormEvent } from "react";
import { CalendarDays, CheckCircle2, Mail, Save, UserRound } from "lucide-react";
import { Avatar, type User } from "../projects/Projects";
import "./ProfilePage.css";

interface ProfilePageUser extends User {
  createdAt?: string;
  updatedAt?: string;
}

interface ProfilePageProps {
  user: ProfilePageUser;
  projectCount: number;
  activeProjectCount: number;
  completedTaskCount: number;
  onSaveProfile: (payload: { name: string; avatarUrl: string | null }) => Promise<void>;
}

function formatMemberSince(value?: string) {
  if (!value) return "Member account";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Member account";
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export default function ProfilePage({
  user,
  projectCount,
  activeProjectCount,
  completedTaskCount,
  onSaveProfile,
}: ProfilePageProps) {
  const [name, setName] = useState(user.name);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const normalizedName = name.trim();
  const normalizedAvatarUrl = avatarUrl.trim();
  const hasChanges = normalizedName !== user.name || normalizedAvatarUrl !== (user.avatarUrl || "");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!normalizedName) {
      setError("Your name is required.");
      return;
    }
    if (normalizedName.length > 100) {
      setError("Your name cannot exceed 100 characters.");
      return;
    }

    if (normalizedAvatarUrl) {
      try {
        const parsedUrl = new URL(normalizedAvatarUrl);
        if (parsedUrl.protocol !== "https:") {
          setError("Profile image URLs must use HTTPS.");
          return;
        }
      } catch {
        setError("Enter a valid HTTPS image URL, or leave the field empty.");
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveProfile({
        name: normalizedName,
        avatarUrl: normalizedAvatarUrl || null,
      });
      setSuccess("Your profile has been updated.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update your profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tf-profile-page">
      <section className="tf-profile-hero tf-panel">
        <div className="tf-profile-hero-main">
          <div className="tf-profile-avatar-wrap">
            <Avatar user={{ name: user.name, avatarUrl: user.avatarUrl }} size="lg" />
          </div>
          <div className="tf-profile-identity">
            <span className="tf-profile-eyebrow"><UserRound size={13} /> PERSONAL ACCOUNT</span>
            <h2>{user.name}</h2>
            <p>{user.email}</p>
            <span className="tf-profile-member-since"><CalendarDays size={13} /> Member since {formatMemberSince(user.createdAt)}</span>
          </div>
        </div>
        <span className="tf-profile-active-badge"><CheckCircle2 size={14} /> Account active</span>
      </section>

      <section className="tf-profile-stat-grid" aria-label="Your workspace summary">
        <article className="tf-panel tf-profile-stat">
          <span>Projects joined</span>
          <strong>{projectCount}</strong>
          <small>Across your workspace</small>
        </article>
        <article className="tf-panel tf-profile-stat">
          <span>Active projects</span>
          <strong>{activeProjectCount}</strong>
          <small>Currently in progress</small>
        </article>
        <article className="tf-panel tf-profile-stat">
          <span>Tasks completed</span>
          <strong>{completedTaskCount}</strong>
          <small>Recorded across projects</small>
        </article>
      </section>

      <section className="tf-panel tf-profile-form-panel">
        <div className="tf-profile-section-heading">
          <div>
            <span className="tf-profile-eyebrow">PROFILE INFORMATION</span>
            <h2>Personal details</h2>
            <p>Keep the information your teammates see up to date.</p>
          </div>
        </div>

        <form className="tf-profile-form" onSubmit={handleSubmit}>
          <div className="tf-profile-form-grid">
            <label className="tf-profile-field">
              <span>Full name</span>
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} autoComplete="name" required />
              <small>This name appears on your tasks, comments and project activity.</small>
            </label>

            <label className="tf-profile-field">
              <span>Email address</span>
              <div className="tf-profile-readonly-field"><Mail size={15} /><input value={user.email} readOnly aria-readonly="true" /></div>
              <small>Email changes are not available yet.</small>
            </label>

            <label className="tf-profile-field tf-profile-field-wide">
              <span>Profile image URL <em>Optional</em></span>
              <input
                type="url"
                value={avatarUrl}
                onChange={(event) => setAvatarUrl(event.target.value)}
                placeholder="https://example.com/your-photo.png"
                autoComplete="url"
              />
              <small>Use a publicly accessible HTTPS image URL. Leave it empty to use your initials.</small>
            </label>
          </div>

          {error && <p className="tf-profile-feedback error" role="alert">{error}</p>}
          {success && <p className="tf-profile-feedback success" role="status">{success}</p>}

          <div className="tf-profile-form-actions">
            <span>Changes are saved to your TaskFlow account.</span>
            <button className="tf-primary-button" type="submit" disabled={saving || !hasChanges}>
              <Save size={15} /> {saving ? "Saving…" : "Save profile"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
