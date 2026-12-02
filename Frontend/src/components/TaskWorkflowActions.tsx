import { memo } from "react";
import { ClipboardCheck, Play, Send } from "lucide-react";

export type TaskWorkflowAction = "START" | "SUBMIT_FOR_REVIEW";
interface WorkflowTask {
  id: string;
  title: string;
  status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "COMPLETED";
  reviewFeedback: string | null;
  workflowPermissions: { canStart: boolean; canSubmitForReview: boolean; canReview: boolean };
  project: { name: string };
}
interface TaskWorkflowActionsProps {
  taskId: string;
  task: WorkflowTask;
  busy?: boolean;
  onAction: (taskId: string, action: TaskWorkflowAction) => void;
  onReview: (taskId: string, title: string, projectName: string) => void;
}
function TaskWorkflowActions({ taskId, task, busy = false, onAction, onReview }: TaskWorkflowActionsProps) {
  const permissions = task.workflowPermissions;
  return <div className="tf-task-workflow-actions">
    {permissions.canStart && <button type="button" className="tf-workflow-button start" onClick={() => onAction(taskId, "START")} disabled={busy}><Play size={12} /> {busy ? "Starting…" : "Start task"}</button>}
    {permissions.canSubmitForReview && <button type="button" className="tf-workflow-button submit" onClick={() => onAction(taskId, "SUBMIT_FOR_REVIEW")} disabled={busy}><Send size={12} /> {busy ? "Sending…" : "Submit for review"}</button>}
    {permissions.canReview && <button type="button" className="tf-workflow-button review" onClick={() => onReview(taskId, task.title, task.project.name)} disabled={busy}><ClipboardCheck size={12} /> Review submission</button>}
    {task.reviewFeedback && task.status === "IN_PROGRESS" && <small className="tf-task-review-feedback" title={task.reviewFeedback}>Requested changes: {task.reviewFeedback}</small>}
  </div>;
}
export default memo(TaskWorkflowActions);
