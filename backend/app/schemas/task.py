from datetime import datetime
from typing import Annotated, Optional
from uuid import UUID
from pydantic import BaseModel, StringConstraints
from app.models.task import TaskStatus, TaskPriority

Titel = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
Text = Annotated[str, StringConstraints(max_length=10_000)]


class TaskBase(BaseModel):
    title: Titel
    description: Optional[Text] = None
    status: TaskStatus = TaskStatus.TODO
    priority: TaskPriority = TaskPriority.MEDIUM
    due_date: Optional[datetime] = None
    position: int = 0
    module_id: Optional[UUID] = None
    is_submission: bool = False

class TaskCreate(TaskBase):
    pass

class TaskUpdate(BaseModel):
    title: Optional[Titel] = None
    description: Optional[Text] = None
    status: Optional[TaskStatus] = None
    priority: Optional[TaskPriority] = None
    due_date: Optional[datetime] = None
    position: Optional[int] = None
    module_id: Optional[UUID] = None
    is_submission: Optional[bool] = None

class TaskResponse(TaskBase):
    id: UUID
    user_id: UUID
    created_at: datetime
    updated_at: Optional[datetime]

    class Config:
        from_attributes = True
