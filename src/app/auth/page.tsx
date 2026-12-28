import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { isNeonAuthConfigured } from "@/lib/auth/server";

function safeRedirect(value: string | string[] | undefined) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/";
}

export default async function AuthPage({ searchParams }: PageProps<"/auth">) {
  const params = await searchParams;
  return (
    <main className="felt flex min-h-dvh flex-1 flex-col items-center justify-center gap-6 p-6">
      <Link href="/" className="inline-flex min-h-12 items-center rounded-xl px-3 font-display text-3xl font-semibold transition hover:bg-white/10">
        Blackjack
      </Link>
      <div className="flex w-full max-w-sm justify-center rounded-2xl bg-white p-1 text-ink [color-scheme:light]">
        <AuthForm
          configured={isNeonAuthConfigured()}
          initialMode={params.mode === "sign-up" ? "sign-up" : "sign-in"}
          redirectTo={safeRedirect(params.redirect)}
        />
      </div>
    </main>
  );
}
