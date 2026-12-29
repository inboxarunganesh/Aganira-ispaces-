"use server";

import { z } from "zod";
import { db } from "@/db";
import { enquiries, projectTypes } from "@/db/schema";

/** "+" then a 1–3 digit country code and a 7–12 digit number (spaces and dashes removed first). */
const PHONE_RE = /^\+\d{1,3}\d{7,12}$/;

const enquirySchema = z.object({
  name: z.string().trim().min(2, "Please tell us your name."),
  email: z.string().trim().email("Please enter a valid email address."),
  // Mobile number with the country code, e.g. +91 98765 43210.
  phone: z
    .string()
    .trim()
    .refine((v) => PHONE_RE.test(v.replace(/[\s-]/g, "")), "Please enter your mobile number with the country code, e.g. +91 98765 43210."),
  city: z.string().trim().min(2, "Please tell us your city.").max(80),
  projectType: z.enum(projectTypes),
  message: z.string().trim().max(2000).optional().or(z.literal("")),
  // Honeypot: real visitors never fill this.
  company: z.string().max(0).optional(),
});

export type EnquiryState = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Partial<Record<keyof z.infer<typeof enquirySchema>, string>>;
};

export async function submitEnquiry(_prev: EnquiryState, formData: FormData): Promise<EnquiryState> {
  const parsed = enquirySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: EnquiryState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof typeof fieldErrors;
      fieldErrors[key] ??= issue.message;
    }
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors };
  }
  if (parsed.data.company) return { status: "success" };

  const { name, email, phone, city, projectType, message } = parsed.data;
  try {
    await db.insert(enquiries).values({ name, email, phone, city, projectType, message: message || "" });
  } catch (err) {
    console.error("[enquiry] could not save", err);
    return { status: "error", message: "Sorry, we couldn't send that just now. Please try again in a moment." };
  }

  return {
    status: "success",
    message: `Thank you, ${parsed.data.name.split(" ")[0]}. Our design team will be in touch shortly.`,
  };
}
