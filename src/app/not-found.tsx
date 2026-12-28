import Link from "next/link";

export default function NotFound() {
  return (
    <main className="felt flex min-h-dvh flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
      <h1 className="font-display text-4xl font-semibold">That page is not on the table</h1>
      <p>Check the link, or ask your host for the 6-character room code.</p>
      <Link href="/" className="inline-flex min-h-12 items-center rounded-xl bg-cut px-5 font-semibold text-ink transition hover:brightness-105 active:scale-95">
        Go to Blackjack
      </Link>
    </main>
  );
}
