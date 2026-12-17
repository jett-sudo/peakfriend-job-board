export type ExistingClient = { id: string; name: string; abn: string | null; email: string | null };
export type ClientMatch = { id: string; name: string; by: "abn" | "email" | "name" };

/** Normalise a business name so "Acme Security Pty. Ltd." and "ACME SECURITY" compare equal. */
export function normaliseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(pty\.?|proprietary|ltd\.?|limited|inc\.?|the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function normaliseAbn(abn: string | null | undefined): string | null {
  if (!abn) return null;
  const digits = String(abn).replace(/\D/g, "");
  return digits.length === 11 ? digits : null;
}

/** Match by ABN first, then email, then normalised name. Never fuzzy beyond that. */
export function matchClient(
  candidate: { name?: string | null; abn?: string | null; email?: string | null },
  clients: ExistingClient[],
): ClientMatch | null {
  const abn = normaliseAbn(candidate.abn);
  if (abn) {
    const hit = clients.find((c) => normaliseAbn(c.abn) === abn);
    if (hit) return { id: hit.id, name: hit.name, by: "abn" };
  }
  const email = candidate.email?.trim().toLowerCase();
  if (email) {
    const hit = clients.find((c) => c.email?.toLowerCase() === email);
    if (hit) return { id: hit.id, name: hit.name, by: "email" };
  }
  const name = candidate.name ? normaliseName(candidate.name) : "";
  if (name) {
    const hit = clients.find((c) => normaliseName(c.name) === name);
    if (hit) return { id: hit.id, name: hit.name, by: "name" };
  }
  return null;
}
