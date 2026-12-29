/**
 * Business details printed on quotations. Set these in the environment (Render →
 * Environment); anything left empty is simply not printed.
 */
export function companyDetails() {
  const env = (k: string) => process.env[k]?.trim() || null;
  return {
    name: env("COMPANY_NAME") ?? "Aganira iSpaces",
    address: env("COMPANY_ADDRESS"),
    phone: env("COMPANY_PHONE"),
    email: env("COMPANY_EMAIL"),
    gstin: env("COMPANY_GSTIN"),
    website: env("NEXT_PUBLIC_SITE_URL"),
  };
}
