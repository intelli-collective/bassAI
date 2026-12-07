// S3 (M3): items beside frames; confirm, edit, reject; POST /confirm.
import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where, orderBy, getDocs } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import { api } from "../shared/api";
import { db, storage, PROJECT_ID } from "../shared/firebase";
import type { CaptureDoc, ItemDoc, ReviewState, ItemType } from "../shared/types";

type CaptureWithItems = CaptureDoc & { id: string; items: (ItemDoc & { id: string })[] };

function statusColor(status: CaptureDoc["status"]): string {
  switch (status) {
    case "ready": return "text-green-600";
    case "confirmed": return "text-blue-600";
    case "processing": return "text-yellow-600";
    case "failed": return "text-red-600";
    default: return "text-gray-600";
  }
}

function typeLabel(type: ItemType): string {
  return type.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function confidenceColor(c: ItemDoc["confidence"]): string {
  switch (c) {
    case "high": return "bg-green-100 text-green-700";
    case "medium": return "bg-yellow-100 text-yellow-700";
    case "low": return "bg-red-100 text-red-700";
    default: return "bg-gray-100 text-gray-700";
  }
}

function sourceBadge(source: ItemDoc["source"]): string {
  return source === "ai_observed" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700";
}

function reviewStateColor(state: ReviewState): string {
  switch (state) {
    case "confirmed": return "bg-green-100 text-green-700";
    case "edited": return "bg-blue-100 text-blue-700";
    case "rejected": return "bg-red-100 text-red-700";
    default: return "bg-yellow-100 text-yellow-700";
  }
}

export default function ReviewPage() {
  const [captures, setCaptures] = useState<CaptureWithItems[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [frameUrls, setFrameUrls] = useState<Record<string, string>>({});
  const [editedData, setEditedData] = useState<Record<string, Record<string, unknown>>>({});

  useEffect(() => {
    const q = query(
      collection(db, "projects", PROJECT_ID, "captures"),
      where("status", "==", "ready"),
      orderBy("date", "desc")
    );
    const unsub = onSnapshot(q, async (snap) => {
      const caps: CaptureWithItems[] = [];
      for (const doc of snap.docs) {
        const itemsSnap = await getDocs(collection(doc.ref, "items"));
        const items = itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as ItemDoc & { id: string }));
        caps.push({ id: doc.id, ...doc.data(), items } as CaptureWithItems);
      }
      setCaptures(caps);
      setLoading(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const loadFrames = async () => {
      const urls: Record<string, string> = {};
      for (const cap of captures) {
        for (const item of cap.items) {
          if (item.framePath && !frameUrls[item.framePath]) {
            try {
              const url = await getDownloadURL(ref(storage, item.framePath));
              urls[item.framePath] = url;
            } catch {
              // ignore
            }
          }
        }
      }
      if (Object.keys(urls).length > 0) setFrameUrls((prev) => ({ ...prev, ...urls }));
    };
    loadFrames();
  }, [captures, frameUrls]);

  function handleEdit(itemId: string, field: string, value: unknown) {
    setEditedData((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], [field]: value },
    }));
  }

  async function handleConfirm(captureId: string) {
    const cap = captures.find((c) => c.id === captureId);
    if (!cap) return;
    setSaving(captureId);
    const items = cap.items.map((item) => ({
      itemId: item.id,
      reviewState: item.reviewState,
      editedData: editedData[item.id] ?? null,
    }));
    const res = await api("POST", `/captures/${PROJECT_ID}/${captureId}/confirm`, { items });
    if (!res.ok) {
      alert(`Failed: ${res.error?.message}`);
    }
    setSaving(null);
    setEditedData((prev) => {
      const next = { ...prev };
      delete next[captureId];
      return next;
    });
  }

  if (loading) return <p className="text-center py-8">Loading captures…</p>;

  return (
    <section className="flex max-w-5xl mx-auto flex-col gap-4 p-4">
      <h1 className="text-lg font-semibold">Review today's report</h1>
      {captures.length === 0 && <p className="text-gray-600">No captures ready for review.</p>}
      {captures.map((cap) => (
        <article key={cap.id} className="border rounded-lg p-4 bg-white shadow-sm">
          <header className="flex items-center justify-between mb-3">
            <div>
              <p className="font-medium">Zone {cap.zoneId} · {cap.date}</p>
              <p className="text-sm">
                Status: <span className={statusColor(cap.status)} font-medium capitalize">{cap.status}</span>
              </p>
            </div>
            <button
              className="rounded bg-green-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
              onClick={() => handleConfirm(cap.id)}
              disabled={saving === cap.id}
            >
              {saving === cap.id ? "Saving…" : "Confirm all"}
            </button>
          </header>
          <div className="space-y-3">
            {cap.items.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                captureId={cap.id}
                frameUrl={item.framePath ? frameUrls[item.framePath] : null}
                editedData={editedData[item.id]}
                onEdit={handleEdit}
              />
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}

function ItemCard({
  item,
  captureId,
  frameUrl,
  editedData,
  onEdit,
}: {
  item: ItemDoc & { id: string };
  captureId: string;
  frameUrl: string | null;
  editedData: Record<string, unknown> | undefined;
  onEdit: (itemId: string, field: string, value: unknown) => void;
}) {
  const data = (editedData ?? item.data) as Record<string, unknown>;
  const isEdited = !!editedData;

  return (
    <div className="border rounded-lg p-3 bg-gray-50">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${reviewStateColor(item.reviewState)}`}>
          {item.reviewState}
        </span>
        <span className={`rounded px-2 py-0.5 text-xs ${confidenceColor(item.confidence)}`}>
          {item.confidence}
        </span>
        <span className={`rounded px-2 py-0.5 text-xs ${sourceBadge(item.source)}`}>
          {item.source}
        </span>
        <span className="text-xs text-gray-500">{typeLabel(item.type)}</span>
        {item.timestamp && <span className="text-xs text-gray-500">{item.timestamp}</span>}
      </div>

      <div className="flex gap-4">
        <div className="flex-1 min-w-0 space-y-2">
          {Object.entries(data).map(([key, value]) => (
            <div key={key} className="flex gap-2">
              <label className="w-32 text-sm font-medium text-gray-700">{key}:</label>
              <input
                type="text"
                className="flex-1 rounded border p-1 text-sm"
                value={String(value ?? "")}
                onChange={(e) => onEdit(item.id, key, e.target.value)}
              />
            </div>
          ))}
          {Object.keys(data).length === 0 && <p className="text-sm text-gray-500">No data fields</p>}
        </div>

        {frameUrl && (
          <div className="w-48 flex-shrink-0">
            <img
              src={frameUrl}
              alt={`Evidence frame for ${item.type}`}
              className="w-full aspect-video object-cover rounded border bg-gray-100"
            />
            <p className="text-xs text-center text-gray-500 mt-1">Evidence frame</p>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <select
            className="rounded border p-1 text-sm"
            value={item.reviewState}
            onChange={(e) => onEdit(item.id, "__reviewState__", e.target.value)}
          >
            <option value="pending">Pending</option>
            <option value="confirmed">Confirm</option>
            <option value="edited">Edit & Confirm</option>
            <option value="rejected">Reject</option>
          </select>
          {isEdited && (
            <span className="text-xs text-blue-600">Edited</span>
          )}
        </div>
      </div>
    </div>
  );
}