// Row shapes used by the UI. Replace with generated types (`npm run db:types`) once the local DB runs.
export type ContractStatus = "draft" | "active" | "on_hold" | "completed" | "cancelled";

export type ClientRow = { id: string; name: string; type: "commercial" | "residential"; abn: string | null; email: string | null; phone: string | null };
export type SiteRow = { id: string; client_id: string; label: string | null; street: string; suburb: string; state: string; postcode: string | null; access_notes: string | null };
export type ContractRow = {
  id: string; reference: string; client_id: string; title: string; status: ContractStatus;
  client_value_ex_gst: string | null; fee_pct: string; start_date: string | null; target_date: string | null;
  notes: string | null; source: "manual" | "csv" | "hubspot"; external_source: string | null; external_id: string | null;
  created_at: string; updated_at: string;
};
export type JobRow = { id: string; contract_id: string; site_id: string | null; title: string; status: string; target_date: string | null };
export type ImportBatchRow = {
  id: string; filename: string; status: "uploaded" | "mapped" | "validated" | "committed" | "failed";
  headers: string[]; mapping: Record<string, string | null>; stage_map: Record<string, string>;
  counts: Record<string, number>; external_source: string; created_at: string; committed_at: string | null;
};

export type ContractorStatus = "invited" | "active" | "suspended";
export type WorkPackageStatus = "draft" | "open" | "closed" | "awarded" | "cancelled";
export type BidStatus = "draft" | "submitted" | "withdrawn" | "awarded" | "declined";

export type ContractorRow = {
  id: string; company_name: string; contact_name: string | null; email: string; phone: string | null;
  abn: string | null; licence_no: string | null; trades: string[]; status: ContractorStatus; created_at: string;
};
export type WorkPackageRow = {
  id: string; job_id: string; reference: string; title: string; brief: string; suburb: string | null; state: string;
  trades: string[]; site_visit: string | null; bids_due_on: string; start_from: string | null; finish_by: string | null;
  status: WorkPackageStatus; published_at: string | null; awarded_bid_id: string | null; created_at: string;
};
export type PlanStage = { title: string; detail?: string; days: number };
export type BidRow = {
  id: string; work_package_id: string; contractor_id: string; status: BidStatus;
  inclusions: string | null; exclusions: string | null; assumptions: string | null; methodology: string | null;
  plan: PlanStage[]; crew_size: number | null; start_date: string | null; duration_days: number | null;
  labour_ex_gst: string | null; materials_ex_gst: string | null; other_ex_gst: string | null; total_ex_gst: string;
  validity_days: number; submitted_at: string | null; decided_at: string | null; decision_note: string | null;
};
