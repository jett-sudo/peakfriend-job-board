import { describe, expect, it } from "vitest";
import { bidDraftSchema, bidSubmitSchema, bidTotalCents, clientPrice, contractorSchema, planDays, workPackageSchema } from "@/lib/bids/schemas";
import { closesLabel, daysLeft } from "@/lib/ui/format";

const fullBid = {
  inclusions: "Supply and install 16 cameras",
  plan: [{ title: "First fix", days: "2" }, { title: "Fit-off and commission", detail: "Includes handover", days: 3 }],
  crew_size: "2",
  start_date: "2027-01-18",
  labour_ex_gst: "$8,000",
  materials_ex_gst: "2500.50",
  other_ex_gst: "",
  validity_days: "",
};

describe("clientPrice", () => {
  it("adds the fee on top of the installer's price, as its own line", () => {
    expect(clientPrice("10000.00", "15.00")).toEqual({ bid: 1000000, fee: 150000, client: 1150000 });
  });
  it("rounds the fee to the cent", () => {
    expect(clientPrice("333.33", "15")).toEqual({ bid: 33333, fee: 5000, client: 38333 });
  });
  it("handles a fractional fee and an empty bid", () => {
    expect(clientPrice("1000", "12.5").fee).toBe(12500);
    expect(clientPrice(null, "15")).toEqual({ bid: 0, fee: 0, client: 0 });
  });
});

describe("bid schemas", () => {
  it("accepts an empty draft", () => {
    const r = bidDraftSchema.safeParse({});
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ plan: [], validity_days: 30 });
  });

  it("normalises a complete bid", () => {
    const r = bidSubmitSchema.safeParse(fullBid);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.labour_ex_gst).toBe("8000.00");
    expect(r.data.materials_ex_gst).toBe("2500.50");
    expect(r.data.other_ex_gst).toBeUndefined();
    expect(r.data.crew_size).toBe(2);
    expect(r.data.validity_days).toBe(30);
    expect(planDays(r.data.plan)).toBe(5);
    expect(bidTotalCents(r.data)).toBe(1050050);
  });

  it("names what's missing before a bid can be submitted", () => {
    const r = bidSubmitSchema.safeParse({});
    expect(r.success).toBe(false);
    if (r.success) return;
    const paths = r.error.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["inclusions", "plan", "start_date", "crew_size", "labour_ex_gst"]));
  });

  it.each([
    [{ ...fullBid, labour_ex_gst: "8k" }, "labour_ex_gst"],
    [{ ...fullBid, plan: [{ title: "", days: 2 }] }, "plan.0.title"],
    [{ ...fullBid, plan: [{ title: "Install", days: 0 }] }, "plan.0.days"],
    [{ ...fullBid, plan: [{ title: "Install", days: 1.5 }] }, "plan.0.days"],
    [{ ...fullBid, crew_size: "0" }, "crew_size"],
    [{ ...fullBid, start_date: "18/01/2027" }, "start_date"],
    [{ ...fullBid, labour_ex_gst: "0", materials_ex_gst: "" }, "labour_ex_gst"],
  ])("rejects a bad field (%#)", (input, path) => {
    const r = bidSubmitSchema.safeParse(input);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((i) => i.path.join("."))).toContain(path);
  });
});

describe("workPackageSchema", () => {
  const base = { job_id: "00000000-0000-0000-0000-0000000000f1", title: "CCTV upgrade", brief: "16 cameras", bids_due_on: "2027-01-10" };
  it("accepts a minimal listing and defaults the state", () => {
    const r = workPackageSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ state: "VIC", trades: [] });
  });
  it("needs a job, a brief and a closing date", () => {
    const r = workPackageSchema.safeParse({ title: "x", brief: " ", job_id: "", bids_due_on: "" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(["job_id", "brief", "bids_due_on"]));
  });
  it("rejects a finish date before the start date", () => {
    expect(workPackageSchema.safeParse({ ...base, start_from: "2027-02-10", finish_by: "2027-02-01" }).success).toBe(false);
  });
  it("rejects a trade that isn't on the list", () => {
    expect(workPackageSchema.safeParse({ ...base, trades: ["Plumbing"] }).success).toBe(false);
  });
});

describe("contractorSchema", () => {
  it("lower-cases the sign-in email and strips ABN spaces", () => {
    const r = contractorSchema.safeParse({ company_name: "Acme Installs", email: " Jo@Acme.COM ", abn: "12 345 678 901" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ email: "jo@acme.com", abn: "12345678901" });
  });
  it("rejects a bad email or ABN", () => {
    expect(contractorSchema.safeParse({ company_name: "A", email: "nope" }).success).toBe(false);
    expect(contractorSchema.safeParse({ company_name: "A", email: "a@b.co", abn: "123" }).success).toBe(false);
  });
});

describe("bid closing time (5pm Melbourne)", () => {
  // 2027-01-10 is AEDT (UTC+11): 5pm Melbourne = 06:00 UTC.
  it("is open until 5pm on the closing day", () => {
    expect(daysLeft("2027-01-10", new Date("2027-01-10T05:59:00Z"))).toBe(0);
    expect(closesLabel("2027-01-10", new Date("2027-01-10T05:59:00Z"))).toBe("Closes 5pm today");
  });
  it("is closed from 5pm on the closing day", () => {
    expect(daysLeft("2027-01-10", new Date("2027-01-10T06:00:00Z"))).toBe(-1);
    expect(closesLabel("2027-01-10", new Date("2027-01-10T06:00:00Z"))).toBe("Bidding closed");
  });
  it("counts days in Melbourne time, not UTC", () => {
    // 14:00 UTC on the 8th is already 1am on the 9th in Melbourne.
    expect(daysLeft("2027-01-10", new Date("2027-01-08T14:00:00Z"))).toBe(1);
    expect(closesLabel("2027-01-13", new Date("2027-01-10T00:00:00Z"))).toBe("Closes in 3 days");
  });
});
