import "server-only";
import Papa from "papaparse";
import readXlsxFile from "read-excel-file/node";
import type { RawRow } from "./mapping";

export const MAX_ROWS = 5000;
export const MAX_BYTES = 20 * 1024 * 1024;

export type ParsedSheet = { headers: string[]; rows: RawRow[] };

function uniqueHeaders(raw: unknown[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    let name = String(h ?? "").trim() || `Column ${i + 1}`;
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    if (n) name = `${name} (${n + 1})`;
    return name;
  });
}

function toRows(headers: string[], body: unknown[][]): RawRow[] {
  return body
    .filter((r) => r.some((v) => v !== null && v !== undefined && String(v).trim() !== ""))
    .map((r) => {
      const row: RawRow = {};
      headers.forEach((h, i) => {
        const v = r[i];
        row[h] = v instanceof Date ? v.toISOString().slice(0, 10) : v ?? null;
      });
      return row;
    });
}

/** Read a CSV or XLSX upload into header + row objects. Throws Error with a readable message. */
export async function parseSheet(file: File): Promise<ParsedSheet> {
  if (file.size === 0) throw new Error("That file is empty");
  if (file.size > MAX_BYTES) throw new Error("That file is over 20 MB");
  const name = file.name.toLowerCase();

  let grid: unknown[][];
  if (name.endsWith(".csv")) {
    const text = (await file.text()).replace(/^﻿/, "");
    const res = Papa.parse<unknown[]>(text, { skipEmptyLines: "greedy" });
    if (res.errors.length && !res.data.length) throw new Error(`The CSV couldn’t be read: ${res.errors[0].message}`);
    grid = res.data;
  } else if (name.endsWith(".xlsx")) {
    grid = (await readXlsxFile(Buffer.from(await file.arrayBuffer()))) as unknown[][];
  } else {
    throw new Error("Upload a .csv or .xlsx file");
  }

  if (grid.length < 2) throw new Error("The file needs a header row and at least one row of data");
  const headers = uniqueHeaders(grid[0]);
  const rows = toRows(headers, grid.slice(1));
  if (rows.length > MAX_ROWS) throw new Error(`That file has ${rows.length} rows. The limit is ${MAX_ROWS}`);
  return { headers, rows };
}
