import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { FormEvent, KeyboardEvent } from "react";
import {
  CornerUpLeft,
  Pencil,
  MessageSquare,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Avatar, type User } from "../pages/projects/Projects";
import "./TaskCommentsDialog.css";

type CommentAuthor = Pick<User, "id" | "name" | "email" | "avatarUrl">;

interface TaskComment {
  id: string;
  taskId: string;
  parentId: string | null;
  content: string;
  deletedAt: string | null;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  author: CommentAuthor;
  replies?: TaskComment[];
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

interface TaskCommentsDialogProps {
  taskId: string;
  taskTitle: string;
  projectName: string;
  currentUserId: string;
  currentUser: User;
  onClose: () => void;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
const MAX_COMMENT_LENGTH = 5000;

async function commentRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const result = (await response.json().catch(() => null)) as ApiResponse<T> | null;
  if (!response.ok || !result?.success) {
    throw new Error(result?.message || `Request failed (${response.status})`);
  }
  return result.data;
}

function formatCommentDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function isEdited(comment: TaskComment) {
  return !comment.isDeleted &&
    new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000;
}

export default function TaskCommentsDialog({
  taskId,
  taskTitle,
  projectName,
  currentUserId,
  currentUser,
  onClose,
}: TaskCommentsDialogProps) {
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [draft, setDraft] = useState("");
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const commentsPath = `/comments/tasks/${encodeURIComponent(taskId)}/comments`;

  const loadComments = async () => {
    const result = await commentRequest<TaskComment[]>(commentsPath);
    setComments(result);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await commentRequest<TaskComment[]>(
          `/comments/tasks/${encodeURIComponent(taskId)}/comments`,
        );
        if (active) {
          setComments(result);
          setLoadError("");
        }
      } catch (error) {
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Could not load this discussion.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [taskId]);

  useEffect(() => {
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose, saving]);

  const totalComments = comments.reduce(
    (total, item) => total + 1 + (item.replies?.length ?? 0),
    0,
  );

  const refreshAfterMutation = async () => {
    await loadComments();
    setActionError("");
  };

  const postComment = async (content: string, parentId: string | null) => {
    if (!content.trim() || saving) return;
    setSaving(true);
    setActionError("");
    try {
      await commentRequest<TaskComment>(commentsPath, {
        method: "POST",
        body: JSON.stringify({ content: content.trim(), parentId }),
      });
      if (parentId) {
        setReplyDraft("");
        setReplyToId(null);
      } else {
        setDraft("");
      }
      await refreshAfterMutation();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not post your comment.");
    } finally {
      setSaving(false);
    }
  };

  const handlePostRoot = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await postComment(draft, null);
  };

  const handlePostReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!replyToId) return;
    await postComment(replyDraft, replyToId);
  };

  const handleEdit = async (event: FormEvent<HTMLFormElement>, commentId: string) => {
    event.preventDefault();
    if (!editDraft.trim() || saving) return;
    setSaving(true);
    setActionError("");
    try {
      await commentRequest<TaskComment>(
        `/comments/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ content: editDraft.trim() }),
        },
      );
      setEditingCommentId(null);
      setEditDraft("");
      await refreshAfterMutation();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update this comment.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: TaskComment) => {
    const confirmation = "Delete this comment? Replies from your teammates will stay in the discussion.";
    if (!window.confirm(confirmation) || saving) return;

    setSaving(true);
    setActionError("");
    try {
      await commentRequest<{ id: string }>(
        `/comments/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(item.id)}`,
        { method: "DELETE" },
      );
      if (editingCommentId === item.id) setEditingCommentId(null);
      if (replyToId === item.id) setReplyToId(null);
      await refreshAfterMutation();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not delete this comment.");
    } finally {
      setSaving(false);
    }
  };

  const handleComposerShortcut = (
    event: KeyboardEvent<HTMLTextAreaElement>,
    submit: () => void,
  ) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };

  const renderComment = (item: TaskComment, isReply = false) => {
    const isOwnComment = item.author.id === currentUserId;
    const isEditing = editingCommentId === item.id;
    const isDeleted = item.isDeleted;

    return (
      <article className={isReply ? "tf-comment tf-comment-reply" : "tf-comment"} key={item.id}>
        <Avatar user={item.author} size="sm" />
        <div className="tf-comment-main">
          <div className="tf-comment-card">
            <header className="tf-comment-header">
              <div className="tf-comment-author">
                <strong>{item.author.name}</strong>
                {isOwnComment && <span>You</span>}
                <time dateTime={item.createdAt}>{formatCommentDate(item.createdAt)}</time>
                {isEdited(item) && <small>Edited</small>}
              </div>
              <div className="tf-comment-actions">
                {!isReply && !isDeleted && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyToId(replyToId === item.id ? null : item.id);
                      setReplyDraft("");
                      setActionError("");
                    }}
                    aria-label={`Reply to ${item.author.name}'s comment`}
                    title="Reply"
                    disabled={saving}
                  >
                    <CornerUpLeft size={14} />
                  </button>
                )}
                {isOwnComment && !isDeleted && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCommentId(item.id);
                        setEditDraft(item.content);
                        setActionError("");
                      }}
                      aria-label="Edit comment"
                      title="Edit"
                      disabled={saving}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => void handleDelete(item)}
                      aria-label="Delete comment"
                      title="Delete"
                      disabled={saving}
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>
            </header>

            {isEditing ? (
              <form className="tf-comment-edit-form" onSubmit={(event) => void handleEdit(event, item.id)}>
                <textarea
                  value={editDraft}
                  onChange={(event) => setEditDraft(event.target.value)}
                  rows={3}
                  maxLength={MAX_COMMENT_LENGTH}
                  autoFocus
                />
                <div className="tf-comment-form-footer">
                  <small>{editDraft.length}/{MAX_COMMENT_LENGTH}</small>
                  <div>
                    <button type="button" className="tf-comment-text-button" onClick={() => setEditingCommentId(null)} disabled={saving}>Cancel</button>
                    <button type="submit" className="tf-comment-submit" disabled={saving || !editDraft.trim()}>
                      <Send size={13} /> {saving ? "Saving…" : "Save"}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <p className={isDeleted ? "tf-comment-content is-deleted" : "tf-comment-content"}>
                {isDeleted ? "This comment was deleted." : item.content}
              </p>
            )}
          </div>

          {!isReply && (item.replies?.length ?? 0) > 0 && (
            <div className="tf-comment-replies">
              {(item.replies ?? []).map((reply) => renderComment(reply, true))}
            </div>
          )}

          {!isReply && replyToId === item.id && (
            <form className="tf-comment-reply-form" onSubmit={(event) => void handlePostReply(event)}>
              <Avatar user={currentUser} size="sm" />
              <div className="tf-comment-composer-body">
                <textarea
                  value={replyDraft}
                  onChange={(event) => setReplyDraft(event.target.value)}
                  onKeyDown={(event) => handleComposerShortcut(event, () => void postComment(replyDraft, item.id))}
                  placeholder={`Reply to ${item.author.name}…`}
                  rows={2}
                  maxLength={MAX_COMMENT_LENGTH}
                  autoFocus
                />
                <div className="tf-comment-form-footer">
                  <small>Ctrl/⌘ + Enter to send · {replyDraft.length}/{MAX_COMMENT_LENGTH}</small>
                  <button type="submit" className="tf-comment-submit" disabled={saving || !replyDraft.trim()}>
                    <Send size={13} /> {saving ? "Sending…" : "Reply"}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </article>
    );
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="tf-comments-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="tf-comments-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tf-comments-title"
      >
        <header className="tf-comments-dialog-header">
          <div className="tf-comments-dialog-title">
            <span className="tf-comments-title-icon"><MessageSquare size={17} /></span>
            <div>
              <span> TASK DISCUSSION · {projectName}</span>
              <h2 id="tf-comments-title">{taskTitle}</h2>
              <p>{totalComments} {totalComments === 1 ? "comment" : "comments"} · Shared with project members</p>
            </div>
          </div>
          <button className="tf-comments-close" type="button" onClick={onClose} aria-label="Close discussion" disabled={saving}>
            <X size={18} />
          </button>
        </header>

        <div className="tf-comments-scroll">
          {loading ? (
            <div className="tf-comments-state">Loading task discussion…</div>
          ) : loadError ? (
            <div className="tf-comments-state error" role="alert">
              <strong>Discussion unavailable</strong>
              <p>{loadError}</p>
              <button type="button" className="tf-comment-text-button" onClick={() => {
                setLoading(true);
                setLoadError("");
                void loadComments().catch((error: unknown) => {
                  setLoadError(error instanceof Error ? error.message : "Could not load this discussion.");
                }).finally(() => setLoading(false));
              }}>Try again</button>
            </div>
          ) : comments.length === 0 ? (
            <div className="tf-comments-empty">
              <span><MessageSquare size={21} /></span>
              <strong>No comments yet</strong>
              <p>Start the conversation. Share an update, ask a question, or add context for your team.</p>
            </div>
          ) : (
            <div className="tf-comments-list">
              {comments.map((item) => renderComment(item))}
            </div>
          )}
        </div>

        <div className="tf-comments-composer">
          {actionError && <p className="tf-comments-error" role="alert">{actionError}</p>}
          <form className="tf-comment-root-form" onSubmit={(event) => void handlePostRoot(event)}>
            <Avatar user={currentUser} size="md" />
            <div className="tf-comment-composer-body">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => handleComposerShortcut(event, () => void postComment(draft, null))}
                placeholder="Write a comment…"
                rows={3}
                maxLength={MAX_COMMENT_LENGTH}
                disabled={loading || Boolean(loadError)}
              />
              <div className="tf-comment-form-footer">
                <small>Be clear and constructive · Ctrl/⌘ + Enter to send · {draft.length}/{MAX_COMMENT_LENGTH}</small>
                <button type="submit" className="tf-comment-submit" disabled={saving || loading || Boolean(loadError) || !draft.trim()}>
                  <Send size={13} /> {saving ? "Sending…" : "Comment"}
                </button>
              </div>
            </div>
          </form>
        </div>
      </section>
    </div>,
    document.body,
  );
}
