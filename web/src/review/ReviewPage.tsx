// S3 (M3): items beside frames; confirm, edit, reject; POST /confirm.
// Start from fixture items seeded in Firestore. "AI noticed" items stay pending until approved.
export default function ReviewPage() {
  return (
    <section>
      <h1 className="text-lg font-semibold">Review today's report</h1>
      <p className="text-sm text-gray-600">TODO(M3): list captures with status "ready", then items with their frames.</p>
    </section>
  );
}
