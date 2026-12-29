"use client";

import { useActionState } from "react";
import { submitEnquiry, type EnquiryState } from "@/app/actions/enquiry";

const projectTypes = [
  ["full-home", "Full home interiors"],
  ["kitchen-wardrobe", "Kitchen & wardrobes"],
  ["living-bedroom", "Living & bedrooms"],
  ["home-renovation", "Home renovation"],
  ["commercial", "Commercial / hospitality"],
  ["other", "Something else"],
] as const;

const field =
  "mt-2 w-full border-0 border-b border-ink/25 bg-transparent px-0 py-2.5 text-ink placeholder:text-ink/35 focus:border-bronze focus:ring-0 focus:outline-none";

export function EnquiryForm() {
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, { status: "idle" });
  const err = state.fieldErrors ?? {};

  if (state.status === "success") {
    return (
      <div role="status" className="border-l-2 border-bronze bg-linen/60 p-8">
        <p className="font-display text-3xl text-ink">Thank you.</p>
        <p className="mt-3 text-ink-soft">{state.message ?? "We'll be in touch shortly."}</p>
      </div>
    );
  }

  const Err = ({ name }: { name: keyof typeof err }) =>
    err[name] ? (
      <p id={`${name}-error`} className="mt-1.5 text-xs font-medium text-bronze">
        {err[name]}
      </p>
    ) : null;

  return (
    <form action={action} noValidate className="grid gap-7 sm:grid-cols-2">
      <input type="text" name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <label className="text-sm font-semibold text-ink-soft">
        Name
        <input name="name" required autoComplete="name" className={field} aria-invalid={!!err.name} aria-describedby="name-error" />
        <Err name="name" />
      </label>
      <label className="text-sm font-semibold text-ink-soft">
        Email
        <input name="email" type="email" required autoComplete="email" className={field} aria-invalid={!!err.email} aria-describedby="email-error" />
        <Err name="email" />
      </label>
      <label className="text-sm font-semibold text-ink-soft">
        Mobile number <span className="font-normal text-ink/45">(with country code)</span>
        <input name="phone" type="tel" required autoComplete="tel" placeholder="+91 98765 43210" className={field} aria-invalid={!!err.phone} aria-describedby="phone-error" />
        <Err name="phone" />
      </label>
      <label className="text-sm font-semibold text-ink-soft">
        City
        <input name="city" required autoComplete="address-level2" className={field} aria-invalid={!!err.city} aria-describedby="city-error" />
        <Err name="city" />
      </label>
      <label className="text-sm font-semibold text-ink-soft sm:col-span-2">
        Project type
        <select name="projectType" defaultValue="full-home" className={field}>
          {projectTypes.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-semibold text-ink-soft sm:col-span-2">
        Tell us about your space <span className="font-normal text-ink/45">(optional)</span>
        <textarea
          name="message"
          rows={3}
          placeholder="Size of the home, rooms you'd like designed, timeline…"
          className={field}
          aria-invalid={!!err.message}
          aria-describedby="message-error"
        />
        <Err name="message" />
      </label>
      <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
        <button
          type="submit"
          data-host-cta
          disabled={pending}
          className="bg-olive px-7 py-3.5 text-sm font-semibold tracking-wide text-ivory transition hover:bg-olive-deep disabled:opacity-60"
        >
          {pending ? "Sending…" : "Request a consultation"}
        </button>
        {state.status === "error" && state.message && (
          <p role="alert" className="text-sm text-bronze">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
