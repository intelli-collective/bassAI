// S2 (M2): a button that opens the phone's camera app (`capture`) or the file picker.
// On desktops the browser ignores `capture` and shows the file picker.
interface Props {
  label: string;
  onFile: (file: File) => void;
  camera?: boolean;
  primary?: boolean;
}

export function VideoFileButton({ label, onFile, camera = false, primary = false }: Props) {
  return (
    <label className={`capture-button capture-picker${primary ? " capture-primary" : ""}`}>
      {label}
      <input type="file" accept="video/mp4,.mp4" {...(camera ? { capture: "environment" } : {})}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = ""; // allow picking the same file again after an error
        }} />
    </label>
  );
}
