import { useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
interface TaskReviewDialogProps { taskTitle: string; projectName: string; saving: boolean; error: string; onClose: () => void; onApprove: () => void; onRequestChanges: (feedback: string) => void; }
export default function TaskReviewDialog({ taskTitle, projectName, saving, error, onClose, onApprove, onRequestChanges }: TaskReviewDialogProps) {
  const [feedback, setFeedback] = useState("");
  const submitChanges = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const reason = feedback.trim(); if (reason && !saving) onRequestChanges(reason); };
  return <div className="tf-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <form className="tf-create-modal tf-task-review-modal" onSubmit={submitChanges} role="dialog" aria-modal="true" aria-labelledby="tf-review-title">
      <div className="tf-modal-header"><div><span className="tf-modal-icon"><CheckCircle2 size={17} /></span><div><h2 id="tf-review-title">Review task submission</h2><p>{projectName}</p></div></div>
        <button type="button" className="tf-modal-close" aria-label="Close" onClick={onClose} disabled={saving}><X size={18} /></button></div>
      <div className="tf-review-task-title">{taskTitle}</div>
      <p className="tf-review-help">Approve the work to complete the task, or request changes with clear feedback for the assignee.</p>
      <label htmlFor="tf-review-feedback">Feedback <span>Required only when requesting changes</span></label>
      <textarea id="tf-review-feedback" value={feedback} onChange={(event) => setFeedback(event.target.value)} maxLength={2000} rows={4} placeholder="Describe what needs to be improved or corrected." />
      {error && <p className="tf-form-error"><AlertCircle size={14} /> {error}</p>}
      <div className="tf-review-character-count">{feedback.trim().length}/2000 characters</div>
      <div className="tf-modal-actions"><button type="button" className="tf-secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" className="tf-secondary-button" disabled={saving || !feedback.trim()}>{saving ? "Saving…" : "Request changes"}</button>
        <button type="button" className="tf-primary-button" onClick={onApprove} disabled={saving}>{saving ? "Saving…" : "Approve & complete"}</button></div>
    </form>
  </div>;
}
