import type { ContractStatus } from "@/lib/db/rows";
import { STATUS_CLASS, STATUS_LABEL, TONE_CLASS, type Tone } from "./format";

export function StatusPill({ status }: { status: ContractStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASS[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE_CLASS[tone]}`}>
      {label}
    </span>
  );
}
