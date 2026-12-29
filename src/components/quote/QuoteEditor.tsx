"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveQuote, searchCatalog, setCatalogPrice, type QuotePayload } from "@/app/studio/quotes/actions";
import { amountInWords, formatPaise, lineTotalPaise, parseRupeesToPaise, quoteTotals, quoteUnits } from "@/lib/quote";

type Line = QuotePayload["lines"][number] & { key: string };
type Head = Omit<QuotePayload, "lines">;

const key = () => Math.random().toString(36).slice(2, 10);
const cell = "w-full rounded-sm border border-transparent bg-transparent px-1.5 py-1 text-sm hover:border-ink/15 focus:border-olive focus:bg-white focus:outline-none disabled:hover:border-transparent";

export function QuoteEditor({
  quoteId,
  initialHead,
  initialLines,
  initialRevision,
  locked,
  isAdmin,
}: {
  quoteId: string;
  initialHead: Head;
  initialLines: QuotePayload["lines"];
  initialRevision: number;
  locked: boolean;
  isAdmin: boolean;
}) {
  const [head, setHead] = useState<Head>(initialHead);
  const [lines, setLines] = useState<Line[]>(() => initialLines.map((l) => ({ ...l, key: key() })));
  const [save, setSave] = useState<{ state: "saved" | "dirty" | "saving" | "error"; message?: string; at?: string }>({ state: "saved" });
  const revision = useRef(initialRevision);
  const lastSaved = useRef(JSON.stringify({ ...initialHead, lines: initialLines }));
  const [notice, setNotice] = useState<string | null>(null);

  const payload = useMemo<QuotePayload>(
    () => ({ ...head, lines: lines.map((l) => ({ section: l.section, sku: l.sku, description: l.description, quantity: l.quantity, unit: l.unit, unitPricePaise: l.unitPricePaise })) }),
    [head, lines],
  );

  /* ---------------------------------------------------------- autosave */
  const saveNow = useCallback(async () => {
    if (locked) return;
    const json = JSON.stringify(payload);
    if (json === lastSaved.current) return setSave((s) => ({ state: "saved", at: s.at }));
    setSave((s) => ({ state: "saving", at: s.at }));
    try {
      const res = await saveQuote(quoteId, revision.current, payload);
      if (res.ok) {
        revision.current = res.revision;
        lastSaved.current = json;
        setSave({ state: "saved", at: res.savedAt });
      } else setSave({ state: "error", message: res.message });
    } catch {
      setSave({ state: "error", message: "Couldn't reach the server; your changes are kept here. Press Save to retry." });
    }
  }, [payload, quoteId, locked]);

  useEffect(() => {
    if (locked) return;
    if (JSON.stringify(payload) === lastSaved.current) return;
    setSave((s) => ({ state: "dirty", at: s.at }));
    const t = setTimeout(saveNow, 1000);
    return () => clearTimeout(t);
  }, [payload, locked, saveNow]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!locked && JSON.stringify(payload) !== lastSaved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [payload, locked]);

  /* ------------------------------------------------------------ lines */
  const sections = useMemo(() => [...new Set(lines.map((l) => l.section))], [lines]);
  const patch = (k: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...p } : l)));
  const remove = (k: string) => setLines((ls) => ls.filter((l) => l.key !== k));
  const move = (k: string, dir: -1 | 1) =>
    setLines((ls) => {
      const i = ls.findIndex((l) => l.key === k);
      const j = (() => {
        // Move within the same section only.
        for (let n = i + dir; n >= 0 && n < ls.length; n += dir) if (ls[n].section === ls[i].section) return n;
        return -1;
      })();
      if (j < 0) return ls;
      const next = [...ls];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const addLine = (section: string, init: Partial<Line> = {}) =>
    setLines((ls) => {
      const last = ls.map((l) => l.section).lastIndexOf(section);
      const line: Line = { key: key(), section, sku: null, description: "New item", quantity: 1, unit: "nos", unitPricePaise: 0, ...init };
      const next = [...ls];
      next.splice(last < 0 ? ls.length : last + 1, 0, line);
      return next;
    });
  const renameSection = (from: string, to: string) => {
    const name = to.trim();
    if (name && name !== from) setLines((ls) => ls.map((l) => (l.section === from ? { ...l, section: name } : l)));
  };

  const totals = quoteTotals(lines, head.discountPaise, head.gstPercent, head.gstMode);
  const unpriced = lines.filter((l) => l.unitPricePaise === 0).length;
  const time = save.at ? new Date(save.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : null;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-5">
        {!locked && (
          <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-ink-soft" data-testid="quote-save" data-state={save.state}>
            {save.state === "error" ? (
              <span className="text-[#8a2a1c]">{save.message}</span>
            ) : save.state === "saving" ? (
              "Saving…"
            ) : save.state === "dirty" ? (
              "Unsaved changes"
            ) : (
              `All changes saved${time ? ` · ${time}` : ""}`
            )}
          </p>
          <SaveStatusButton state={save.state} onSave={saveNow} />
          </div>
        )}
        {notice && (
          <p role="status" className="rounded-sm bg-olive/10 px-3 py-2 text-sm text-olive">
            {notice}
          </p>
        )}

        <label className="block text-xs font-semibold text-ink-soft">
          Title
          <input
            value={head.title}
            disabled={locked}
            onChange={(e) => setHead({ ...head, title: e.target.value })}
            className="mt-1 w-full rounded-sm border border-ink/15 bg-white px-3 py-2 text-base text-ink disabled:bg-linen/50"
          />
        </label>

        <div className="overflow-x-auto rounded-sm bg-white ring-1 ring-ink/8">
          <table className="w-full min-w-[760px] text-sm" data-testid="quote-lines">
            <thead className="border-b border-ink/10 text-left text-xs tracking-wide text-ink-soft uppercase">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Item</th>
                <th className="w-24 px-2 py-2.5 text-right font-semibold">Qty</th>
                <th className="w-28 px-2 py-2.5 font-semibold">Unit</th>
                <th className="w-36 px-2 py-2.5 text-right font-semibold">Rate (₹)</th>
                <th className="w-36 px-3 py-2.5 text-right font-semibold">Amount</th>
                {!locked && <th className="w-24" />}
              </tr>
            </thead>
            {sections.map((section) => {
              const sectionLines = lines.filter((l) => l.section === section);
              const sectionTotal = sectionLines.reduce((s, l) => s + lineTotalPaise(l), 0);
              return (
                <tbody key={section} className="border-b border-ink/8">
                  <tr className="bg-linen/60">
                    <td colSpan={4} className="px-3 py-2">
                      <input
                        defaultValue={section}
                        disabled={locked}
                        onBlur={(e) => renameSection(section, e.target.value)}
                        className="w-full bg-transparent font-semibold text-ink focus:outline-none"
                        aria-label="Section name"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-ink">{formatPaise(sectionTotal)}</td>
                    {!locked && (
                      <td className="px-2 py-2 text-right">
                        <button type="button" onClick={() => addLine(section)} className="text-xs font-semibold text-olive hover:underline">
                          + Line
                        </button>
                      </td>
                    )}
                  </tr>
                  {sectionLines.map((l) => (
                    <tr key={l.key} className={l.unitPricePaise === 0 ? "bg-bronze/5" : ""}>
                      <td className="px-2 py-1">
                        <input value={l.description} disabled={locked} onChange={(e) => patch(l.key, { description: e.target.value })} className={cell} aria-label="Description" />
                        {l.sku && <span className="px-1.5 text-[0.7rem] text-ink-soft">{l.sku}</span>}
                      </td>
                      <td className="px-2 py-1">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={l.quantity}
                          disabled={locked}
                          onChange={(e) => patch(l.key, { quantity: Math.max(0, Number(e.target.value) || 0) })}
                          className={`${cell} text-right`}
                          aria-label="Quantity"
                        />
                      </td>
                      <td className="px-2 py-1">
                        <select value={l.unit} disabled={locked} onChange={(e) => patch(l.key, { unit: e.target.value as Line["unit"] })} className={cell} aria-label="Unit">
                          {quoteUnits.map((u) => (
                            <option key={u}>{u}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1">
                        <RateInput value={l.unitPricePaise} disabled={locked} onChange={(p) => patch(l.key, { unitPricePaise: p })} />
                        {isAdmin && l.sku && l.unitPricePaise > 0 && !locked && (
                          <button
                            type="button"
                            className="px-1.5 text-[0.7rem] font-semibold text-olive hover:underline"
                            onClick={async () => setNotice((await setCatalogPrice(l.sku!, l.unitPricePaise)).message ?? null)}
                          >
                            Save as catalogue price
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-1 text-right font-medium text-ink">{formatPaise(lineTotalPaise(l))}</td>
                      {!locked && (
                        <td className="px-2 py-1 text-right whitespace-nowrap">
                          <IconButton label="Move up" onClick={() => move(l.key, -1)}>
                            ↑
                          </IconButton>
                          <IconButton label="Move down" onClick={() => move(l.key, 1)}>
                            ↓
                          </IconButton>
                          <IconButton label="Remove line" onClick={() => remove(l.key)} danger>
                            ×
                          </IconButton>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              );
            })}
            {lines.length === 0 && (
              <tbody>
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-ink-soft">
                    No lines yet. Place furniture in the project&apos;s floor plans and create a new quotation, or add lines here.
                  </td>
                </tr>
              </tbody>
            )}
          </table>
        </div>

        {!locked && <AddLines sections={sections} onAdd={addLine} />}

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block text-xs font-semibold text-ink-soft">
            Notes for the client
            <textarea
              rows={4}
              value={head.notes ?? ""}
              disabled={locked}
              onChange={(e) => setHead({ ...head, notes: e.target.value || null })}
              className="mt-1 w-full rounded-sm border border-ink/15 bg-white px-3 py-2 text-sm disabled:bg-linen/50"
            />
          </label>
          <label className="block text-xs font-semibold text-ink-soft">
            Terms
            <textarea
              rows={4}
              value={head.terms ?? ""}
              disabled={locked}
              onChange={(e) => setHead({ ...head, terms: e.target.value || null })}
              className="mt-1 w-full rounded-sm border border-ink/15 bg-white px-3 py-2 text-sm disabled:bg-linen/50"
            />
          </label>
        </div>
      </div>

      {/* Totals */}
      <aside className="space-y-4">
        <section className="rounded-sm bg-white p-4 text-sm ring-1 ring-ink/8" data-testid="quote-totals">
          <h2 className="font-semibold text-ink">Totals</h2>
          <dl className="mt-3 space-y-1.5">
            <Row label="Subtotal" value={formatPaise(totals.subtotal)} />
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-soft">Discount (₹)</dt>
              <dd className="w-32">
                <RateInput value={head.discountPaise} disabled={locked} onChange={(p) => setHead({ ...head, discountPaise: p })} />
              </dd>
            </div>
            <Row label="Taxable value" value={formatPaise(totals.taxable)} />
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-soft">GST %</dt>
              <dd className="flex w-40 gap-1">
                <input
                  type="number"
                  min={0}
                  max={28}
                  step="any"
                  value={head.gstPercent}
                  disabled={locked}
                  onChange={(e) => setHead({ ...head, gstPercent: Math.min(28, Math.max(0, Number(e.target.value) || 0)) })}
                  className="w-14 rounded-sm border border-ink/15 px-1.5 py-1 text-right"
                  aria-label="GST percent"
                />
                <select value={head.gstMode} disabled={locked} onChange={(e) => setHead({ ...head, gstMode: e.target.value as Head["gstMode"] })} className="flex-1 rounded-sm border border-ink/15 px-1 py-1 text-xs" aria-label="GST type">
                  <option value="intra">CGST + SGST</option>
                  <option value="inter">IGST</option>
                </select>
              </dd>
            </div>
            {head.gstMode === "intra" ? (
              <>
                <Row label={`CGST ${head.gstPercent / 2}%`} value={formatPaise(totals.cgst)} />
                <Row label={`SGST ${head.gstPercent / 2}%`} value={formatPaise(totals.sgst)} />
              </>
            ) : (
              <Row label={`IGST ${head.gstPercent}%`} value={formatPaise(totals.igst)} />
            )}
            <div className="mt-2 flex items-baseline justify-between border-t border-ink/10 pt-2">
              <dt className="font-semibold text-ink">Total</dt>
              <dd className="font-display text-2xl text-ink" data-testid="quote-total">
                {formatPaise(totals.total)}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-ink-soft">{amountInWords(totals.total)}</p>
          {unpriced > 0 && (
            <p className="mt-3 rounded-sm bg-bronze/15 px-2 py-1.5 text-xs text-bronze-deep">
              {unpriced} line{unpriced === 1 ? " has" : "s have"} no price yet (highlighted).
            </p>
          )}
        </section>
        <section className="rounded-sm bg-white p-4 text-sm ring-1 ring-ink/8">
          <label className="block text-xs font-semibold text-ink-soft">
            Valid until
            <input
              type="date"
              value={head.validUntil ?? ""}
              disabled={locked}
              onChange={(e) => setHead({ ...head, validUntil: e.target.value || null })}
              className="mt-1 w-full rounded-sm border border-ink/15 px-2 py-1.5"
            />
          </label>
        </section>
      </aside>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}

function IconButton({ children, label, onClick, danger }: { children: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className={`rounded-sm px-1.5 py-0.5 text-sm hover:bg-linen ${danger ? "text-[#8a2a1c]" : "text-ink-soft"}`}>
      {children}
    </button>
  );
}

/** Rupee input that keeps what the user typed until they leave the field. */
function RateInput({ value, onChange, disabled }: { value: number; onChange: (paise: number) => void; disabled?: boolean }) {
  const show = (p: number) => (p === 0 ? "" : (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }));
  const [draft, setDraft] = useState(show(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(show(value));
  }, [value, focused]);
  return (
    <input
      inputMode="decimal"
      value={draft}
      placeholder="0"
      disabled={disabled}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        setDraft(e.target.value);
        const p = e.target.value.trim() === "" ? 0 : parseRupeesToPaise(e.target.value);
        if (p !== null) onChange(p);
      }}
      onBlur={() => {
        setFocused(false);
        setDraft(show(value));
      }}
      className={`${cell} text-right`}
      aria-label="Rate in rupees"
    />
  );
}

function AddLines({ sections, onAdd }: { sections: string[]; onAdd: (section: string, init?: Partial<Line>) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Awaited<ReturnType<typeof searchCatalog>>>([]);
  const [section, setSection] = useState(sections[0] ?? "General");
  const [newSection, setNewSection] = useState("");

  useEffect(() => {
    if (!sections.includes(section) && sections.length) setSection(sections[0]);
  }, [sections, section]);
  useEffect(() => {
    if (query.trim().length < 2) return setResults([]);
    const t = setTimeout(async () => setResults(await searchCatalog(query)), 250);
    return () => clearTimeout(t);
  }, [query]);

  return (
    <div className="grid gap-4 rounded-sm bg-white p-4 ring-1 ring-ink/8 md:grid-cols-2">
      <div>
        <p className="text-xs font-semibold text-ink-soft">Add from the catalogue</p>
        <div className="mt-1 flex gap-2">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, e.g. wardrobe" className="flex-1 rounded-sm border border-ink/15 px-2.5 py-1.5 text-sm" aria-label="Search catalogue" />
          <select value={section} onChange={(e) => setSection(e.target.value)} className="w-40 rounded-sm border border-ink/15 px-1.5 text-sm" aria-label="Add to section">
            {(sections.length ? sections : ["General"]).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {results.length > 0 && (
          <ul className="mt-2 divide-y divide-ink/6 rounded-sm ring-1 ring-ink/8" data-testid="catalog-results">
            {results.map((r) => (
              <li key={r.sku}>
                <button
                  type="button"
                  onClick={() => {
                    onAdd(section, { sku: r.sku, description: r.name, unitPricePaise: (r.priceInr ?? 0) * 100 });
                    setQuery("");
                  }}
                  className="flex w-full justify-between gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-linen"
                >
                  <span>
                    {r.name} <span className="text-xs text-ink-soft">{r.category}</span>
                  </span>
                  <span className="text-xs text-ink-soft">{r.priceInr ? `₹${r.priceInr.toLocaleString("en-IN")}` : "no price"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="text-xs font-semibold text-ink-soft">Add a section (e.g. False ceiling, Electrical)</p>
        <form
          className="mt-1 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const name = newSection.trim();
            if (!name) return;
            onAdd(name, { description: "New item" });
            setNewSection("");
          }}
        >
          <input value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="Section name" className="flex-1 rounded-sm border border-ink/15 px-2.5 py-1.5 text-sm" aria-label="New section name" />
          <button type="submit" className="rounded-sm bg-olive px-3 py-1.5 text-xs font-semibold text-ivory">
            Add
          </button>
        </form>
      </div>
    </div>
  );
}

/** Save now (also Ctrl+S); the quote is saved automatically a moment after each change too. */
function SaveStatusButton({ state, onSave }: { state: string; onSave: () => void | Promise<void> }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void onSave();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onSave]);
  return (
    <button
      type="button"
      onClick={() => void onSave()}
      disabled={state === "saving"}
      title="Save now (Ctrl+S). Changes are also saved automatically."
      className={`rounded-sm px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${state === "saved" ? "text-ink-soft ring-1 ring-ink/15 hover:bg-linen" : "bg-olive text-ivory hover:bg-olive-deep"}`}
      data-testid="save-now"
    >
      {state === "saving" ? "Saving…" : state === "saved" ? "Saved ✓" : "Save"}
    </button>
  );
}
