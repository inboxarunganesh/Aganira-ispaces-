import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-ivory px-4 text-center">
      <div>
        <p className="eyebrow text-bronze">404</p>
        <h1 className="font-display mt-4 text-5xl font-medium text-ink">This room doesn&apos;t exist yet.</h1>
        <Link href="/" className="mt-8 inline-block bg-olive px-6 py-3 text-sm font-semibold text-ivory">
          Return home
        </Link>
      </div>
    </main>
  );
}
