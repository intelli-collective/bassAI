// S4 (M4): C3 document shapes used only by the dashboard and admin screens.
// Shared shapes (WorkerDoc, DefectDoc, Role...) come from ../shared/types.
import type { Timestamp } from "firebase/firestore";
import type { Role } from "../shared/types";

export type WithId<T> = T & { id: string };

export interface Milestone { id?: string; name: string; zoneId?: string; due?: string; doneAt?: string | null }
export interface ProjectDoc { name: string; location?: string; members: Record<string, Role>; vocabulary?: string[]; milestones?: Milestone[] }
export interface ZoneDoc { name: string; qrValue?: string }
export interface EquipmentDoc { name: string; ownership: "owned" | "rented"; dailyRate: number; lastUsedDate?: string | null }
export interface ReportDoc {
  date: string; audience: "engineer" | "owner"; language: "en" | "si"; markdown: string;
  pdfPath: string | null; captureCount?: number; createdAt?: Timestamp;
  snapshot?: ReportSnapshot; decisions?: string[];
  approvedBy?: string; approvedAt?: Timestamp;   // set by POST /reports/{rid}/approve (engineer)
}
export interface ReportSnapshot {
  zones: { zoneId: string; name: string; state: string; lastDate: string | null; latest: string | null }[];
  attendance: { full_day: number; half_day: number; absent: number; recorded: number };
  workCompleted: number;
  materialsShort: { name: string; status: string }[];
  idleEquipment: { name: string; idle_days: number; cost_lkr: number }[];
  openDefects: number;
}
export interface PayRowDoc { workerId: string; fullDays: number; halfDays: number; days: number; rate: number; amount: number }
export interface PaySheetDoc { weekStart: string; rows: PayRowDoc[]; total: number; generatedAt?: Timestamp }
export interface AlertDoc { kind: "idle_equipment" | "weather"; refId: string; message: string; createdAt?: Timestamp; dismissed: boolean }
