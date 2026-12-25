export const TASK_STATUS = ["TODO", "IN_PROGRESS", "EXAM_READY", "DONE"] as const;
export type TaskStatus = (typeof TASK_STATUS)[number];
export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export interface Task {
  id: string;
  user_id: string;
  module_id: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  position: number;
  is_submission: boolean;
  created_at: string;
  updated_at: string | null;
}

export interface TaskCreate {
  title: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  due_date?: string | null;
  position?: number;
  module_id?: string | null;
  is_submission?: boolean;
}

export type TaskUpdate = Partial<TaskCreate>;
