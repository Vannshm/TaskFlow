import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  Mail,
  Save,
  Trash2,
  UserRound,
} from "lucide-react";
import { Avatar, type User } from "../projects/Projects";
import "./ProfilePage.css";

interface ProfilePageUser extends User {
  createdAt?: string;
  updatedAt?: string;
}

interface ProfileSavePayload {
  name: string;
  avatarFile: File | null;
  removeAvatar: boolean;
}

interface ProfilePageProps {
  user: ProfilePageUser;
  projectCount: number;
  activeProjectCount: number;
  completedTaskCount: number;
  onSaveProfile: (payload: ProfileSavePayload) => Promise<void>;
}

interface SelectedAvatar {
  file: File;
  previewUrl: string;
}

const MAX_AVATAR_SIZE = 5 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];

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
  const [selectedAvatar, setSelectedAvatar] = useState<SelectedAvatar | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (selectedAvatar) URL.revokeObjectURL(selectedAvatar.previewUrl);
    };
  }, [selectedAvatar]);

  const normalizedName = name.trim();
  const displayedAvatarUrl = selectedAvatar?.previewUrl ?? (removeAvatar ? null : user.avatarUrl);
  const hasChanges =
    normalizedName !== user.name || selectedAvatar !== null || removeAvatar;

  const handleAvatarSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;

    setError("");
    setSuccess("");

    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setError("Choose a JPG, PNG, or WebP image.");
      event.currentTarget.value = "";
      return;
    }

    if (file.size > MAX_AVATAR_SIZE) {
      setError("Your profile picture must be 5 MB or smaller.");
      event.currentTarget.value = "";
      return;
    }

    setSelectedAvatar({
      file,
      previewUrl: URL.createObjectURL(file),
    });
    setRemoveAvatar(false);
  };

  const handleRemoveAvatar = () => {
    setSelectedAvatar(null);
    setRemoveAvatar(true);
    setSuccess("");
    if (avatarInputRef.current) avatarInputRef.current.value = "";
  };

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

    setSaving(true);
    try {
      await onSaveProfile({
        name: normalizedName,
        avatarFile: selectedAvatar?.file ?? null,
        removeAvatar,
      });
      setSelectedAvatar(null);
      setRemoveAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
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
            <Avatar user={{ name: user.name, avatarUrl: displayedAvatarUrl }} size="lg" />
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

            <div className="tf-profile-photo-field tf-profile-field-wide">
              <span className="tf-profile-photo-label">Profile picture</span>
              <div className="tf-profile-photo-control">
                <div className="tf-profile-photo-preview">
                  <Avatar user={{ name: user.name, avatarUrl: displayedAvatarUrl }} size="lg" />
                </div>
                <div className="tf-profile-photo-copy">
                  <strong>{selectedAvatar ? selectedAvatar.file.name : "Choose a photo from your device"}</strong>
                  <small>JPG, PNG or WebP · Maximum file size 5 MB</small>
                  <div className="tf-profile-photo-actions">
                    <input
                      ref={avatarInputRef}
                      className="tf-profile-file-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleAvatarSelected}
                      aria-label="Choose a profile picture from your device"
                    />
                    <button
                      className="tf-secondary-button tf-small-button"
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={saving}
                    >
                      <Camera size={14} /> Choose photo
                    </button>
                    {(user.avatarUrl || selectedAvatar) && !removeAvatar && (
                      <button
                        className="tf-profile-remove-photo"
                        type="button"
                        onClick={handleRemoveAvatar}
                        disabled={saving}
                      >
                        <Trash2 size={13} /> Remove
                      </button>
                    )}
                    {removeAvatar && (
                      <button
                        className="tf-profile-remove-photo"
                        type="button"
                        onClick={() => setRemoveAvatar(false)}
                        disabled={saving}
                      >
                        Undo remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <small className="tf-profile-photo-help">Your picture appears beside your name throughout your TaskFlow workspace.</small>
            </div>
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
