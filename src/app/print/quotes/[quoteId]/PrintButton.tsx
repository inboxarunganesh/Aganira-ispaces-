"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-sm bg-olive px-4 py-2 text-sm font-semibold text-ivory hover:bg-olive-deep">
      Print or save as PDF
    </button>
  );
}
