import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Mail, Search, ShieldCheck, UserPlus, X } from "lucide-react";
import { Avatar, type Project, type User } from "../pages/projects/Projects";
import "./InviteMemberDialog.css";

export type InviteRole = "ADMIN" | "MEMBER";
export type InviteCandidate = Pick<User, "id" | "name" | "email" | "avatarUrl">;

export interface CreateInvitationPayload {
  invitedUserId: string;
  role: InviteRole;
  title: string;
  message: string;
}

interface InviteMemberDialogProps {
  project: Project;
  currentUserRole: "OWNER" | "ADMIN";
  initialQuery?: string;
  initialUser?: InviteCandidate;
  onSearch: (query: string) => Promise<InviteCandidate[]>;
  onSubmit: (payload: CreateInvitationPayload) => Promise<void>;
  onClose: () => void;
}

export default function InviteMemberDialog({
  project,
  currentUserRole,
  initialQuery = "",
  initialUser,
  onSearch,
  onSubmit,
  onClose,
}: InviteMemberDialogProps) {
  const [query, setQuery] = useState(initialUser?.name ?? initialQuery);
  const [selectedUser, setSelectedUser] = useState<InviteCandidate | null>(initialUser ?? null);
  const [candidates, setCandidates] = useState<InviteCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [role, setRole] = useState<InviteRole>("MEMBER");
  const [title, setTitle] = useState(`Join ${project.name}`.slice(0, 120));
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const existingMemberIds = useMemo(
    () => new Set(project.members.map((member) => member.user.id)),
    [project.members],
  );

  useEffect(() => {
    if (selectedUser || query.trim().length < 2) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError("");
      try {
        const results = await onSearch(query.trim());
        if (!cancelled) {
          setCandidates(results.filter((person) => !existingMemberIds.has(person.id)));
        }
      } catch (error) {
        if (!cancelled) {
          setCandidates([]);
          setSearchError(error instanceof Error ? error.message : "Could not search TaskFlow users.");
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [existingMemberIds, onSearch, query, selectedUser]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedUser) {
      setSubmitError("Choose a person to invite.");
      return;
    }

    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      setSubmitError("Add a title to your invitation.");
      return;
    }
    if (normalizedTitle.length > 120) {
      setSubmitError("Invitation titles cannot exceed 120 characters.");
      return;
    }
    if (message.trim().length > 1000) {
      setSubmitError("Your message cannot exceed 1,000 characters.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    try {
      await onSubmit({
        invitedUserId: selectedUser.id,
        role,
        title: normalizedTitle,
        message: message.trim(),
      });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Could not send this invitation.");
    } finally {
      setSubmitting(false);
    }
  };

  const dialog = (
    <div
      className="tf-invite-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <form
        className="tf-invite-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tf-invite-title"
        onSubmit={handleSubmit}
      >
        <div className="tf-invite-header">
          <div className="tf-invite-heading">
            <span className="tf-invite-icon"><UserPlus size={18} /></span>
            <div>
              <h2 id="tf-invite-title">Invite to {project.name}</h2>
              <p>Bring the right people into this project.</p>
            </div>
          </div>
          <button type="button" className="tf-invite-close" onClick={onClose} disabled={submitting} aria-label="Close invitation dialog">
            <X size={18} />
          </button>
        </div>

        <div className="tf-invite-project-context">
          <span className="tf-invite-project-mark"><Mail size={14} /></span>
          <span><strong>{project.name}</strong><small>Project invitation · Expires in 7 days</small></span>
        </div>

        <label htmlFor="tf-invite-user-search">Find a TaskFlow user</label>
        {selectedUser ? (
          <div className="tf-invite-selected-user">
            <Avatar user={selectedUser} size="md" />
            <span><strong>{selectedUser.name}</strong><small>{selectedUser.email}</small></span>
            <button type="button" onClick={() => { setSelectedUser(null); setQuery(""); setCandidates([]); setSearching(false); setSearchError(""); }} disabled={submitting}>Change</button>
          </div>
        ) : (
          <>
            <div className="tf-invite-search">
              <Search size={15} />
              <input
                id="tf-invite-user-search"
                autoFocus
                autoComplete="off"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setCandidates([]); setSearchError(""); setSearching(false); }}
                placeholder="Search by name or email (e.g. Arun)"
                maxLength={255}
              />
              {searching && <span className="tf-invite-search-status">Searching…</span>}
            </div>
            {query.trim().length < 2 ? (
              <p className="tf-invite-helper">Enter at least 2 characters. Results are matched against existing TaskFlow accounts.</p>
            ) : searchError ? (
              <p className="tf-invite-error"><AlertCircle size={14} /> {searchError}</p>
            ) : candidates.length > 0 ? (
              <div className="tf-invite-candidates" role="listbox" aria-label="Matching TaskFlow users">
                {candidates.map((person) => (
                  <button type="button" role="option" aria-selected="false" key={person.id} onClick={() => { setSelectedUser(person); setCandidates([]); setSearching(false); setSearchError(""); setSubmitError(""); }}>
                    <Avatar user={person} size="md" />
                    <span><strong>{person.name}</strong><small>{person.email}</small></span>
                    <UserPlus size={15} />
                  </button>
                ))}
              </div>
            ) : !searching ? (
              <p className="tf-invite-helper">No available users found. People who already belong to this project are hidden.</p>
            ) : null}
          </>
        )}

        <div className="tf-invite-form-grid">
          <div>
            <label htmlFor="tf-invite-role">Project role</label>
            <select
              id="tf-invite-role"
              value={role}
              onChange={(event) => setRole(event.target.value as InviteRole)}
              disabled={submitting || currentUserRole !== "OWNER"}
            >
              <option value="MEMBER">Member · Collaborate on project work</option>
              {currentUserRole === "OWNER" && <option value="ADMIN">Admin · Manage project and members</option>}
            </select>
            {currentUserRole === "ADMIN" && <small className="tf-invite-field-note">Admins can invite members. Only the project owner can grant admin access.</small>}
          </div>
          <div>
            <label htmlFor="tf-invite-title-input">Invitation title</label>
            <input
              id="tf-invite-title-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              placeholder="A clear title for the invitation"
              required
              disabled={submitting}
            />
            <small className="tf-invite-field-note">{title.length}/120 characters</small>
          </div>
        </div>

        <label htmlFor="tf-invite-message">Personal message <span>Optional</span></label>
        <textarea
          id="tf-invite-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={1000}
          rows={4}
          placeholder="We'd be grateful if you joined our team as a backend developer…"
          disabled={submitting}
        />
        <small className="tf-invite-character-count">{message.length}/1,000 characters</small>

        <div className="tf-invite-security-note">
          <ShieldCheck size={15} />
          <span>Only registered users can be invited. Pending duplicate invitations and existing project members are blocked.</span>
        </div>

        {submitError && <p className="tf-invite-error"><AlertCircle size={14} /> {submitError}</p>}

        <div className="tf-invite-actions">
          <button type="button" className="tf-invite-cancel" onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="submit" className="tf-invite-submit" disabled={submitting || !selectedUser || !title.trim()}>
            <UserPlus size={15} /> {submitting ? "Sending invitation…" : "Send invitation"}
          </button>
        </div>
      </form>
    </div>
  );

  return typeof document === "undefined" ? dialog : createPortal(dialog, document.body);
}
