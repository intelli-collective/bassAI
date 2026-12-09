import { useEffect, useState } from "react";
import { collection, doc, getDocs, onSnapshot, query, where } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import { Link, useMatch, useSearchParams } from "react-router-dom";
import { api } from "../shared/api";
import { auth, db, PROJECT_ID, storage } from "../shared/firebase";
import type { CaptureDoc, ItemDoc, ItemType, ReviewState, Role, WorkerDoc } from "../shared/types";

type Capture = CaptureDoc & { id: string };
type Item = ItemDoc & { id: string };
type Draft = { decision: ReviewState; patch: Record<string, unknown> };
type Choices = { workers: Record<string, string>; equipment: Record<string, string> };

const project = doc(db, "projects", PROJECT_ID);
const captureCollection = collection(project, "captures");
const metadata = new Set(["source", "confidence", "timestamp"]);

const statusOptions: Partial<Record<ItemType, { field: string; values: string[] }>> = {
  work: { field: "progress", values: ["started", "in_progress", "completed"] },
  attendance: { field: "status", values: ["full_day", "half_day", "absent"] },
  previous_defect: { field: "status", values: ["fixed", "not_fixed", "not_visible"] },
  material: { field: "status", values: ["delivered", "used", "running_low", "out", "damaged"] },
};

function label(value: string) {
  return value.replaceAll("_", " ").replace(/^./, (first) => first.toUpperCase());
}

export default function ReviewPage() {
  const [search] = useSearchParams();
  const captureId = useMatch("/review/:captureId")?.params.captureId ?? search.get("captureId");
  const uid = auth.currentUser?.uid;
  const [role, setRole] = useState<Role | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(project, (snapshot) => {
      const memberRole = snapshot.data()?.members?.[uid] as Role | undefined;
      if (memberRole && memberRole !== "owner") {
        setRole(memberRole);
        setError("");
      } else {
        setRole(null);
        setError("Your project role does not allow capture review.");
      }
    }, () => {
      setRole(null);
      setError("Could not load your project access.");
    });
  }, [uid]);

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold">Review site captures</h1>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!role && !error && <p>Checking project access…</p>}
      {role && (captureId
        ? <CaptureReview key={captureId} captureId={captureId} role={role} />
        : <CaptureList role={role} uid={uid ?? ""} />)}
    </section>
  );
}

function CaptureList({ role, uid }: { role: Role; uid: string }) {
  const [captures, setCaptures] = useState<Capture[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const capturesQuery = role === "supervisor"
      ? query(captureCollection, where("supervisorUid", "==", uid))
      : captureCollection;
    return onSnapshot(capturesQuery, (snapshot) => {
      setCaptures(snapshot.docs
        .map((entry) => ({ ...(entry.data() as CaptureDoc), id: entry.id }))
        .filter(({ status }) => status === "ready" || status === "confirmed")
        .sort((a, b) => b.date.localeCompare(a.date) || a.zoneId.localeCompare(b.zoneId)));
      setError("");
    }, () => setError("Could not load captures. Reload the page to try again."));
  }, [role, uid]);

  if (error) return <p role="alert" className="text-red-700">{error}</p>;
  if (!captures) return <p>Loading captures…</p>;
  if (!captures.length) return <p>No captures are ready for review.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {captures.map((capture) => (
        <li key={capture.id}>
          <Link to={`/review/${capture.id}`} className="block rounded-lg border p-4 hover:bg-gray-50">
            <span className="font-medium">{capture.zoneId} · {capture.date}</span>
            <span className="ml-3 text-sm text-gray-600">
              {capture.status === "ready" ? "Ready for review" : "Confirmed"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CaptureReview({ captureId, role }: { captureId: string; role: Role }) {
  const [capture, setCapture] = useState<Capture | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [choices, setChoices] = useState<Choices>({ workers: {}, equipment: {} });
  const [loadError, setLoadError] = useState("");
  const [choiceError, setChoiceError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (captureId.includes("/") || captureId === "." || captureId === "..") {
      setLoadError("Capture not found.");
      return;
    }
    let active = true;
    let version = 0;
    const captureRef = doc(captureCollection, captureId);
    const unsubscribe = onSnapshot(captureRef, async (snapshot) => {
      const request = ++version;
      if (!snapshot.exists()) {
        setLoadError("Capture not found.");
        return;
      }
      const nextCapture = { ...(snapshot.data() as CaptureDoc), id: snapshot.id };
      try {
        const itemSnapshot = await getDocs(collection(captureRef, "items"));
        if (!active || request !== version) return;
        setCapture(nextCapture);
        setItems(itemSnapshot.docs.map((entry) => ({ ...(entry.data() as ItemDoc), id: entry.id })));
        setLoadError("");
      } catch {
        if (active && request === version) setLoadError("Could not load capture findings.");
      }
    }, () => setLoadError("Could not open this capture."));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [captureId]);

  useEffect(() => {
    let active = true;
    Promise.all([getDocs(collection(project, "workers")), getDocs(collection(project, "equipment"))])
      .then(([workers, equipment]) => {
        if (active) setChoices({
          workers: Object.fromEntries(workers.docs.map((entry) => [entry.id, (entry.data() as WorkerDoc).name])),
          equipment: Object.fromEntries(equipment.docs.map((entry) => [entry.id, String(entry.data().name)])),
        });
      }).catch(() => {
        if (active) setChoiceError("Could not load the roster or equipment names. Reload to make those corrections.");
      });
    return () => { active = false; };
  }, []);

  function update(item: Item, draft: Draft) {
    setDrafts((previous) => ({ ...previous, [item.id]: draft }));
    setSaved(false);
    setSaveError("");
  }

  const locked = capture?.status === "confirmed";
  const override = role === "engineer" || role === "admin";
  const editable = capture?.status === "ready" || (locked && override);
  const pending = items?.filter((item) => (drafts[item.id]?.decision ?? item.reviewState) === "pending").length ?? 0;
  const missingEdit = Object.values(drafts).some((draft) => draft.decision === "edited" && !Object.keys(draft.patch).length);
  const canSave = editable && !saving && !saved && !missingEdit &&
    (locked ? Object.keys(drafts).length > 0 && !Object.values(drafts).some(({ decision }) => decision === "pending") : !pending);

  async function save() {
    if (!items || !canSave) return;
    setSaving(true);
    setSaveError("");
    const reviewed = (locked ? items.filter((item) => drafts[item.id]) : items).map((item) => {
      const draft = drafts[item.id];
      const decision = draft?.decision ?? item.reviewState;
      return {
        itemId: item.id,
        reviewState: decision,
        ...(decision === "edited" && { editedData: draft?.patch ?? item.editedData }),
      };
    });
    const action = override ? "admin-unlock" : "confirm";
    const result = await api("POST", `/captures/${PROJECT_ID}/${captureId}/${action}`, { items: reviewed })
      .catch(() => null);
    if (result?.ok) {
      setDrafts({});
      setSaved(true);
    } else {
      setSaveError(result?.error?.message ?? "The review could not be saved. Try again.");
    }
    setSaving(false);
  }

  return (
    <>
      <Link to="/review" className="self-start text-sm font-medium text-blue-800 underline">All captures</Link>
      {loadError && <p role="alert" className="text-red-700">{loadError}</p>}
      {!capture && !loadError && <p>Loading findings…</p>}
      {capture && (
        <article className="space-y-4">
          <header>
            <h2 className="text-lg font-semibold">{capture.zoneId} · {capture.date}</h2>
            <p className="text-sm text-gray-600">{capture.status === "ready" ? "Ready for review" : label(capture.status)}</p>
          </header>
          {capture.error && capture.status === "failed" && <p role="alert" className="text-red-700">{capture.error}</p>}
          {choiceError && <p role="alert" className="text-red-700">{choiceError}</p>}
          {editable && <p className="text-sm text-gray-700">
            {locked ? "Change the decisions or findings that need correction." : "Confirm, edit or reject each finding before saving the review."}
          </p>}
          {(editable || locked) && items?.map((item) => (
            <Finding key={item.id} item={item} draft={drafts[item.id]} choices={choices}
              editable={editable} locked={locked} saving={saving} onChange={(draft) => update(item, draft)} />
          ))}
          {(editable || locked) && items?.length === 0 && <p>No findings in this capture.</p>}
          {saveError && <p role="alert" className="text-red-700">{saveError}</p>}
          {saved && <p role="status" className="text-green-700">Review saved.</p>}
          {editable && (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" disabled={!canSave} onClick={save}
                className="rounded bg-green-700 px-4 py-2 text-white disabled:opacity-50">
                {saving ? "Saving…" : locked ? "Save corrections" : "Save review"}
              </button>
              {!locked && !!pending && <span className="text-sm text-gray-600">{pending} pending</span>}
              {missingEdit && <span className="text-sm text-gray-600">Change a field for each edited finding.</span>}
            </div>
          )}
        </article>
      )}
    </>
  );
}

function Finding({ item, draft, choices, editable, locked, saving, onChange }: {
  item: Item;
  draft?: Draft;
  choices: Choices;
  editable: boolean;
  locked: boolean;
  saving: boolean;
  onChange: (draft: Draft) => void;
}) {
  const decision = draft?.decision ?? item.reviewState;
  const original = item.reviewState === "edited" ? { ...item.data, ...item.editedData } : item.data;
  const data = decision === "confirmed" && draft ? item.data : { ...original, ...draft?.patch };
  const fields = Object.entries(data).filter(([key]) =>
    !metadata.has(key) && key !== "__reviewState__" && !(item.source === "ai_observed" && key === "assigned_worker_id"));

  function edit(key: string, value: unknown) {
    const patch = { ...draft?.patch, [key]: value };
    if (Object.is(value, original[key])) delete patch[key];
    onChange({ decision: "edited", patch });
  }

  return (
    <fieldset disabled={saving} className="space-y-3 rounded-lg border bg-white p-4">
      <legend className="px-1 font-medium">{label(item.type)}</legend>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className={item.source === "ai_observed" ? "rounded bg-purple-100 px-2 py-1 text-purple-900" : "rounded bg-gray-100 px-2 py-1"}>
          {item.source === "ai_observed" ? "AI observed" : "Supervisor said"}
        </span>
        <span>{label(item.confidence)} confidence</span>
        {item.timestamp && <span>· {item.timestamp}</span>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <dl className="space-y-2">
          {fields.map(([key, value]) => (
            <div key={key} className="grid grid-cols-[minmax(6rem,1fr)_2fr] items-start gap-2 text-sm">
              <dt className="font-medium">{label(key)}</dt>
              <dd className="min-w-0">
                {editable && decision === "edited"
                  ? <FindingField item={item} field={key} value={value} choices={choices} onEdit={(next) => edit(key, next)} />
                  : displayField(key, value, choices)}
              </dd>
            </div>
          ))}
        </dl>
        <Evidence path={item.framePath} kind={item.type} />
      </div>
      {editable ? (
        <label className="flex items-center gap-2 text-sm font-medium">
          Decision
          <select value={decision} className="rounded border p-1.5"
            onChange={(event) => onChange({ decision: event.target.value as ReviewState, patch: draft?.patch ?? {} })}>
            {(!locked || decision === "pending") && <option value="pending">Pending</option>}
            <option value="confirmed">{item.reviewState === "edited" ? "Restore original and confirm" : "Confirm"}</option>
            <option value="edited">Edit and confirm</option>
            <option value="rejected">Reject</option>
          </select>
        </label>
      ) : <p className="text-sm font-medium">{label(decision)}</p>}
    </fieldset>
  );
}

function displayField(field: string, value: unknown, choices: Choices): string {
  if (value == null || value === "") return "—";
  if (field === "worker_id" || field === "assigned_worker_id") return choices.workers[String(value)] ?? String(value);
  if (field === "equipment_id") return choices.equipment[String(value)] ?? String(value);
  if (Array.isArray(value)) return value.map((id) => choices.workers[String(id)] ?? String(id)).join(", ") || "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return field === "status" || field === "progress" ? label(String(value)) : String(value);
}

function FindingField({ item, field, value, choices, onEdit }: {
  item: Item;
  field: string;
  value: unknown;
  choices: Choices;
  onEdit: (value: unknown) => void;
}) {
  const aria = label(field);
  const style = "w-full rounded border p-1.5";
  const workerField = field === "worker_id" || field === "assigned_worker_id" || field === "worker_ids";
  const namedChoices = workerField ? choices.workers : field === "equipment_id" ? choices.equipment : null;
  const options = statusOptions[item.type];
  if (field === "worker_ids") {
    const selected = Array.isArray(value) ? value.map(String) : [];
    const workers = { ...Object.fromEntries(selected.map((id) => [id, id])), ...choices.workers };
    return <select multiple aria-label={aria} className={style} value={selected}
      onChange={(event) => onEdit(Array.from(event.target.selectedOptions, (option) => option.value))}>
      {Object.entries(workers).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>;
  }
  if (namedChoices || typeof value === "boolean" || options?.field === field) {
    const current = String(value ?? "");
    const nullable = field === "assigned_worker_id";
    const entries = namedChoices ? Object.entries({ ...(current ? { [current]: current } : {}), ...namedChoices })
      : typeof value === "boolean" ? [["true", "Yes"], ["false", "No"]]
      : (options?.values ?? []).map((option) => [option, label(option)]);
    return <select aria-label={aria} className={style} value={current} onChange={(event) => {
      const next = event.target.value;
      onEdit(typeof value === "boolean" ? next === "true" : nullable && !next ? null : next);
    }}>
      {(nullable || !current) && <option value="" disabled={!nullable}>{nullable ? "Unassigned" : "Select…"}</option>}
      {entries.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>;
  }
  const nullable = ["note", "due", "quantity"].includes(field);
  return <input aria-label={aria} className={style} value={String(value ?? "")}
    onChange={(event) => onEdit(nullable && !event.target.value ? null : event.target.value)} />;
}

function Evidence({ path, kind }: { path: string | null; kind: ItemType }) {
  const [file, setFile] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let active = true;
    getDownloadURL(ref(storage, path)).then((url) => {
      if (active) setFile({ path, url });
    }).catch(() => {
      if (active) setFile({ path, url: null });
    });
    return () => { active = false; };
  }, [path]);

  if (!path || (file?.path === path && !file.url)) return <p className="text-sm text-gray-600">No evidence frame available.</p>;
  if (!file || file.path !== path) return <p className="text-sm text-gray-600">Loading evidence…</p>;
  return <img src={file.url ?? undefined} alt={`Evidence for ${label(kind).toLowerCase()}`}
    loading="lazy" className="w-full rounded border bg-gray-50 object-contain" />;
}
