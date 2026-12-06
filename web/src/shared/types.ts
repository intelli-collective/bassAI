// Shared (add-only). C3 document shapes used by more than one slice.
// C2 types are generated into ./analysis.types.ts by scripts/gen_types.sh. Do not hand-edit that file.

export type Role = "admin" | "engineer" | "supervisor" | "owner";
export type CaptureStatus = "uploaded" | "processing" | "ready" | "confirmed" | "failed";
export type ReviewState = "pending" | "confirmed" | "edited" | "rejected";
export type ItemType = "work" | "defect" | "previous_defect" | "attendance" | "material" | "equipment" | "task";

export interface CaptureDoc {
  zoneId: string;
  supervisorUid: string;
  date: string;
  videoPath: string;
  status: CaptureStatus;
  error: string | null;
}

export interface ItemDoc {
  type: ItemType;
  data: Record<string, unknown>;
  source: "supervisor_said" | "ai_observed";
  confidence: "high" | "medium" | "low";
  timestamp: string | null;
  framePath: string | null;
  reviewState: ReviewState;
  editedData: Record<string, unknown> | null;
}

export interface WorkerDoc { name: string; aliases: string[]; trade: string; dailyRate: number; phone: string; active: boolean }
export interface DefectDoc { zoneId: string; description: string; status: "open" | "fixed"; photos: { captureId: string; framePath: string | null; date: string }[] }
