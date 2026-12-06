"""C1 and C2 models.

The C2 part (CaptureAnalysis and its items) mirrors contracts/analysis.schema.json.
Contract owner (M1): after changing the schema, run scripts/gen_types.sh and update this file to match.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Source = Literal["supervisor_said", "ai_observed"]
Confidence = Literal["high", "medium", "low"]
TS = Field(pattern=r"^[0-9]{2}:[0-9]{2}$")


# ---------- C2: analysis output ----------
class WorkItem(BaseModel):
    description: str
    progress: Optional[Literal["started", "in_progress", "completed"]] = None
    timestamp: str = TS
    source: Source
    confidence: Confidence


class Defect(BaseModel):
    description: str
    assigned_worker_id: Optional[str] = None
    due: Optional[str] = None
    timestamp: str = TS
    source: Source
    confidence: Confidence


class PreviousDefect(BaseModel):
    defect_id: str
    status: Literal["fixed", "not_fixed", "not_visible"]
    timestamp: Optional[str] = None


class Attendance(BaseModel):
    worker_id: str
    status: Literal["full_day", "half_day", "absent"]
    note: Optional[str] = None
    timestamp: Optional[str] = None
    confidence: Confidence


class Material(BaseModel):
    name: str
    status: Literal["delivered", "used", "running_low", "out", "damaged"]
    quantity: Optional[str] = None
    timestamp: str = TS
    source: Source
    confidence: Confidence


class EquipmentUse(BaseModel):
    equipment_id: str
    used_today: bool
    timestamp: Optional[str] = None
    confidence: Confidence


class Task(BaseModel):
    description: str
    worker_ids: list[str] = []
    due: Optional[str] = None
    timestamp: str = TS


class CaptureAnalysis(BaseModel):
    zone_id: str
    work_done: list[WorkItem] = []
    defects: list[Defect] = []
    previous_defects: list[PreviousDefect] = []
    attendance: list[Attendance] = []
    materials: list[Material] = []
    equipment: list[EquipmentUse] = []
    tasks: list[Task] = []
    unmatched_names: list[str] = []


# ---------- C1: inputs ----------
class CaptureMedia(BaseModel):
    video_uri: Optional[str] = None          # gs://... or local path
    audio_uri: Optional[str] = None          # fallback mode
    photo_uris: list[str] = []               # fallback mode
    mime_type: str = "video/mp4"


class RosterEntry(BaseModel):
    id: str
    name: str
    aliases: list[str] = []


class NamedRef(BaseModel):
    id: str
    name: str


class OpenDefect(BaseModel):
    id: str
    description: str
    photo_uri: Optional[str] = None


class ProjectContext(BaseModel):
    project_id: str
    zone_id: str
    roster: list[RosterEntry]
    zones: list[NamedRef]
    equipment: list[NamedRef]
    open_defects: list[OpenDefect] = []
    vocabulary: list[str] = []


class Worker(BaseModel):
    id: str
    name: str
    phone: Optional[str] = None


class PayRow(BaseModel):
    worker_id: str
    days: float
    rate: int
    amount: int


class DayRecords(BaseModel):
    project_name: str
    date: str
    analysis: CaptureAnalysis               # merged, confirmed items only
    worker_names: dict[str, str] = {}
    equipment_names: dict[str, str] = {}


class Alert(BaseModel):
    kind: Literal["idle_equipment", "weather"]
    ref_id: str
    facts: dict                              # e.g. {"name": "Mixer", "idle_days": 3, "cost_lkr": 13500}


class EngineError(Exception):
    def __init__(self, code: Literal["timeout", "quota", "invalid_media", "schema_violation"], message: str):
        super().__init__(f"{code}: {message}")
        self.code = code
        self.message = message
