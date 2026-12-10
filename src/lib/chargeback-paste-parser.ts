/**
 * Parses copied Microsoft Teams chat / notes text into structured manual chargeback fields.
 */

export interface ParsedChargebackFields {
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  company_name?: string;
  card_last_four?: string;
  amount?: string;
  sale_date?: string;
  assigned_to?: string;
  reason?: string;
}

function toIsoDate(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const slash = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slash) {
    const m = Number(slash[1]);
    const d = Number(slash[2]);
    let y = Number(slash[3]);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return undefined;
}

export function parseChargebackPaste(
  rawText: string,
  assignableUsers: Array<{ id: string; full_name: string }>,
): ParsedChargebackFields {
  const result: ParsedChargebackFields = {};
  const text = rawText.trim();
  if (!text) return result;

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Key-value extraction for labeled lines (e.g. "Customer: John Doe", "Amount: $120.50")
  for (const line of lines) {
    const kv = line.match(/^([A-Za-z0-9 _/.-]{2,30})\s*[:=-]\s*(.+)$/);
    if (!kv) continue;
    const key = kv[1].trim().toLowerCase();
    const val = kv[2].trim();
    if (!val) continue;

    if (/^(customer|cust|client|full\s*name|name|holder)/.test(key) && !result.customer_name) {
      result.customer_name = val;
    } else if (/^(phone|cell|mobile|tel|contact|ph)/.test(key) && !result.customer_phone) {
      result.customer_phone = val;
    } else if (/^(e-?mail)/.test(key) && !result.customer_email) {
      result.customer_email = val;
    } else if (/^(company|merchant|provider|utility|carrier|account|bank)/.test(key) && !result.company_name) {
      result.company_name = val;
    } else if (/^(card|last\s*4|cc|card\s*last)/.test(key) && !result.card_last_four) {
      const digits = val.replace(/\D/g, "");
      if (digits.length >= 4) result.card_last_four = digits.slice(-4);
    } else if (/^(amount|charged|charge|total|price|bill)/.test(key) && !result.amount) {
      const num = val.replace(/[^0-9.]/g, "");
      if (num && Number.isFinite(Number(num))) result.amount = num;
    } else if (/^(sale\s*date|date|billed|transaction\s*date)/.test(key) && !result.sale_date) {
      const iso = toIsoDate(val);
      if (iso) result.sale_date = iso;
    } else if (/^(reason|note|notes|dispute|issue|cb\s*reason)/.test(key) && !result.reason) {
      result.reason = val;
    } else if (/^(agent|rep|sales\s*agent|assigned|closer|by)/.test(key) && !result.assigned_to) {
      const lower = val.toLowerCase();
      const matched = assignableUsers.find(
        (u) =>
          u.full_name.toLowerCase() === lower ||
          u.full_name.toLowerCase().includes(lower) ||
          lower.includes(u.full_name.toLowerCase()),
      );
      if (matched) result.assigned_to = matched.id;
    }
  }

  // Fallback regex extraction for unlabeled free-form Teams messages
  if (!result.customer_email) {
    const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (emailMatch) result.customer_email = emailMatch[0];
  }

  if (!result.customer_phone) {
    const phoneMatch = text.match(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
    if (phoneMatch) result.customer_phone = phoneMatch[0].trim();
  }

  if (!result.card_last_four) {
    const cardMatch = text.match(/(?:\*{2,}|x{2,}|ending\s*(?:in\s*)?|last\s*4[:\s]*)(\d{4})\b/i);
    if (cardMatch) result.card_last_four = cardMatch[1];
  }

  if (!result.amount) {
    const dollarMatch =
      text.match(/\$\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/) ||
      text.match(/(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:usd|\$)/i);
    if (dollarMatch) result.amount = dollarMatch[1].replace(/,/g, "");
  }

  if (!result.sale_date) {
    const dateMatch =
      text.match(/\b(\d{4}-\d{2}-\d{2})\b/) ||
      text.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
    if (dateMatch) {
      const iso = toIsoDate(dateMatch[1]);
      if (iso) result.sale_date = iso;
    }
  }

  if (!result.assigned_to) {
    const lowerAll = text.toLowerCase();
    const matched = assignableUsers.find(
      (u) => u.full_name.trim().length >= 3 && lowerAll.includes(u.full_name.toLowerCase()),
    );
    if (matched) result.assigned_to = matched.id;
  }

  if (!result.customer_name) {
    // Pick the first short plain line that isn't an email/phone/amount/card
    const candidate = lines.find(
      (l) =>
        !l.includes("@") &&
        !/^\$?\d/.test(l) &&
        !/^(reason|amount|date|card|phone|email|company|agent)/i.test(l) &&
        l.split(/\s+/).length <= 5 &&
        l.length >= 3 &&
        l.length <= 50,
    );
    if (candidate) result.customer_name = candidate;
  }

  return result;
}
