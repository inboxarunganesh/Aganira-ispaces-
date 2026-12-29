import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/studio/ui";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwords";
import { requireStaff } from "@/lib/session";
import { PasswordForm } from "./PasswordForm";

export const metadata: Metadata = { title: "Change password" };

export default async function PasswordPage() {
  const me = await requireStaff({ allowPendingPasswordChange: true });
  return (
    <>
      <PageHeader eyebrow="Account" title={me.mustChangePassword ? "Choose your password" : "Change password"} />
      <Card className="max-w-lg">
        {me.mustChangePassword && (
          <p className="mb-5 rounded-sm bg-bronze/10 px-4 py-3 text-sm text-bronze-deep">
            You signed in with a one-time password. Choose your own to continue.
          </p>
        )}
        <PasswordForm minLength={MIN_PASSWORD_LENGTH} />
      </Card>
    </>
  );
}
