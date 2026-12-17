import { describe, expect, it } from "vitest";
import { parseMoney } from "@/lib/contracts/money";
import { parseDate } from "@/lib/contracts/dates";
import { matchClient, normaliseName } from "@/lib/contracts/matching";
import { autoMap, mapRows, suggestStatus, suggestStageMap, summarise, missingRequired } from "@/lib/contracts/mapping";
import { createContractSchema } from "@/lib/contracts/schemas";

describe("parseMoney", () => {
  it.each([
    ["30000", "30000.00"],
    ["$30,000", "30000.00"],
    ["$30,000.5", "30000.50"],
    ["AUD 420", "420.00"],
    [420, "420.00"],
    ["", null],
    [null, null],
  ])("%s → %s", (input, out) => {
    expect(parseMoney(input)).toEqual({ ok: true, value: out });
  });
  it.each(["30k", "-5", "1,2,3.456", "abc", "$1.234"])("rejects %s", (input) => {
    expect(parseMoney(input).ok).toBe(false);
  });
});

describe("parseDate", () => {
  it.each([
    ["2026-11-24", "2026-11-24"],
    ["2026-12-11T01:42:03.298Z", "2026-12-11"],
    ["24/11/2026", "2026-11-24"],
    ["3/2/26", "2026-02-03"],
    ["29/02/2028", "2028-02-29"],
    [46350, "2026-11-24"],
    ["", null],
  ])("%s → %s", (input, out) => {
    expect(parseDate(input)).toEqual({ ok: true, value: out });
  });
  it.each(["11/24/2026", "31/04/2026", "29/02/2027", "next week"])("rejects %s", (input) => {
    expect(parseDate(input).ok).toBe(false);
  });
});

describe("matchClient", () => {
  const clients = [
    { id: "a", name: "Multiplex Constructions Pty Ltd", abn: "12345678901", email: null },
    { id: "b", name: "Kapitol Group", abn: null, email: "ops@kapitol.com.au" },
  ];
  it("normalises company suffixes", () => {
    expect(normaliseName("Multiplex Constructions Pty. Ltd.")).toBe("multiplex constructions");
  });
  it("matches by ABN first", () => {
    expect(matchClient({ name: "Something else", abn: "12 345 678 901" }, clients)?.by).toBe("abn");
  });
  it("matches by email", () => {
    expect(matchClient({ name: "KG", email: "OPS@kapitol.com.au" }, clients)).toMatchObject({ id: "b", by: "email" });
  });
  it("matches by normalised name", () => {
    expect(matchClient({ name: "MULTIPLEX CONSTRUCTIONS" }, clients)).toMatchObject({ id: "a", by: "name" });
  });
  it("does not fuzzy match", () => {
    expect(matchClient({ name: "Multiplex" }, clients)).toBeNull();
  });
});

describe("HubSpot stage defaults", () => {
  it.each([
    ["Installation Pipeline › Awaiting Deposit", "draft"],
    ["Installation Pipeline › Project Ongoing", "active"],
    ["Installation Pipeline › Deal Won", "completed"],
    ["Installation Pipeline › Deal Lost", "skip"],
    ["Installation Pipeline › Proposal Sent", "skip"],
    ["Installation Pipeline › Audit booked", "skip"],
    ["Servicing & Upgrades Pipeline › Procurement", "active"],
    ["Servicing & Upgrades Pipeline › Complete Call-Out", "active"],
    ["Servicing & Upgrades Pipeline › Payment Received (Won)", "completed"],
    ["Servicing & Upgrades Pipeline › Job Cancelled", "skip"],
    ["Servicing & Upgrades Pipeline › New Servicing Enquiry", "skip"],
    ["Acquisitions Pipeline › Book Acquired (Won)", "skip"],
  ])("%s → %s", (key, status) => {
    expect(suggestStatus(key)).toBe(status);
  });
});

describe("mapping a HubSpot export", () => {
  const headers = ["Record ID", "Deal Name", "Deal Stage", "Pipeline", "Amount", "Close Date", "Create Date", "Associated Company"];
  const template = {
    external_id: ["Record ID"],
    title: ["Deal Name"],
    stage: ["Deal Stage"],
    pipeline: ["Pipeline"],
    client_value_ex_gst: ["Amount"],
    target_date: ["Close Date"],
    start_date: ["Create Date"],
    client_name: ["Associated Company"],
  };
  const rows = [
    { "Record ID": "314364240331", "Deal Name": "Access Control Replacement 84-86 Cubitt Street CREMORNE", "Deal Stage": "Project Ongoing", Pipeline: "Installation Pipeline", Amount: "30000", "Close Date": "2027-02-19", "Create Date": "2026-11-20", "Associated Company": "Cubitt Owners Corp" },
    { "Record ID": "315980845504", "Deal Name": "BesixWatpac Geelong Call-Out", "Deal Stage": "Procurement", Pipeline: "Servicing & Upgrades Pipeline", Amount: "420", "Close Date": "11/12/2026", "Create Date": "24/11/2026", "Associated Company": "BESIX Watpac Pty Ltd" },
    { "Record ID": "1", "Deal Name": "Buy a book", "Deal Stage": "Contacted", Pipeline: "Acquisitions Pipeline", Amount: "500000", "Close Date": "", "Create Date": "", "Associated Company": "Seller" },
    { "Record ID": "2", "Deal Name": "", "Deal Stage": "Deal Won", Pipeline: "Installation Pipeline", Amount: "30k", "Close Date": "", "Create Date": "", "Associated Company": "" },
    { "Record ID": "315980845504", "Deal Name": "Dup", "Deal Stage": "Procurement", Pipeline: "Servicing & Upgrades Pipeline", Amount: "1", "Close Date": "", "Create Date": "", "Associated Company": "X" },
  ];

  const mapping = autoMap(headers, template);
  const stageMap = suggestStageMap(rows, mapping);
  const results = mapRows(rows, {
    mapping,
    stageMap,
    clients: [{ id: "besix", name: "Besix Watpac", abn: null, email: null }],
    existingExternalIds: new Set(["314364240331"]),
  });

  it("maps every template column and nothing is missing", () => {
    expect(mapping).toMatchObject(template && { external_id: "Record ID", title: "Deal Name", client_name: "Associated Company" });
    expect(missingRequired(mapping)).toEqual([]);
  });
  it("updates contracts already imported", () => {
    expect(results[0]).toMatchObject({ action: "update", errors: [] });
    expect(results[0].mapped).toMatchObject({ status: "active", client_value_ex_gst: "30000.00", target_date: "2027-02-19" });
  });
  it("creates new contracts, reads AU dates and matches the existing client", () => {
    expect(results[1]).toMatchObject({ action: "create", errors: [] });
    expect(results[1].mapped).toMatchObject({ start_date: "2026-11-24", target_date: "2026-12-11" });
    expect(results[1].mapped?.client).toMatchObject({ match_id: "besix", match_by: "name" });
  });
  it("skips the acquisitions pipeline", () => {
    expect(results[2].action).toBe("skip");
  });
  it("reports every problem on a bad row", () => {
    expect(results[3].errors).toEqual(
      expect.arrayContaining(["Missing contract title", "Missing client name", expect.stringMatching(/^Value:/)]),
    );
  });
  it("flags a repeated record ID", () => {
    expect(results[4].errors).toContain("Same record ID as row 2");
  });
  it("summarises", () => {
    expect(summarise(results)).toEqual({ create: 1, update: 1, skip: 1, error: 2, total: 5 });
  });
});

describe("createContractSchema", () => {
  it("accepts a new client with one site", () => {
    const r = createContractSchema.safeParse({
      client: { name: "Acme", abn: "12 345 678 901" },
      sites: [{ street: "1 Main St", suburb: "Malvern", postcode: "3144" }],
      contract: { title: "CCTV upgrade", client_value_ex_gst: "$12,500", fee_pct: "15" },
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.contract.client_value_ex_gst).toBe("12500.00");
      expect(r.data.client).toMatchObject({ abn: "12345678901", type: "commercial" });
    }
  });
  it("rejects bad input with readable messages", () => {
    const r = createContractSchema.safeParse({
      client: { name: "" },
      contract: { title: "", client_value_ex_gst: "lots", start_date: "2026-05-01", target_date: "2026-04-01" },
    });
    expect(r.success).toBe(false);
    const messages = r.success ? [] : r.error.issues.map((i) => i.message);
    expect(messages).toEqual(expect.arrayContaining(["Enter the client’s name", "Give the contract a title"]));
  });
});
