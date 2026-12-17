"use client";

import { useActionState } from "react";
import { uploadImport, type UploadState } from "./actions";

export function UploadForm() {
  const [state, action, pending] = useActionState<UploadState, FormData>(uploadImport, {});
  return (
    <form action={action} className="card flex flex-col gap-4 p-6">
      <label className="field">
        <span>Spreadsheet (.csv or .xlsx, up to 5,000 rows)</span>
        <input className="input" id="file" name="file" type="file" accept=".csv,.xlsx" required />
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn-primary self-start" disabled={pending}>{pending ? "Reading file…" : "Upload and preview"}</button>
    </form>
  );
}
