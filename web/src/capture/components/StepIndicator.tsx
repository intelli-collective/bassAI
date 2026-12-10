// S2 (M2): numbered walkthrough steps; text plus color marks done and current.
export const CAPTURE_STEPS = ["Site zone", "Record", "Upload"] as const;

export function StepIndicator({ current }: { current: number }) {
  return (
    <ol className="capture-steps" aria-label="Walkthrough steps">
      {CAPTURE_STEPS.map((step, index) => {
        const n = index + 1;
        return (
          <li key={step} aria-current={current === n ? "step" : undefined} data-complete={current > n}>
            {n} {step}
            {current > n && <span className="sr-only"> (done)</span>}
          </li>
        );
      })}
    </ol>
  );
}
