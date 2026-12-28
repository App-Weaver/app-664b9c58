import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountName } from "@/components/bj/account-name";
import { SignOutButton } from "@/components/sign-out-button";
import { getServerSession } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Account" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const session = await getServerSession();
  if (!session) redirect("/auth?redirect=/account");
  return (
    <main className="felt min-h-dvh flex-1">
      <div className="mx-auto max-w-lg space-y-8 px-4 pt-4 pb-10">
        <header className="flex items-center justify-between">
          <h1 className="font-display text-4xl font-semibold">Account</h1>
          <Link href="/" className="inline-flex min-h-12 items-center rounded-xl px-3 font-semibold transition hover:bg-white/10">
            Home
          </Link>
        </header>
        <AccountName />
        <div className="space-y-3">
          <p>
            Signed in as <span className="font-semibold break-all">{session.user.email}</span>. Finished shoes, preferences and scores sync to this account.
          </p>
          <SignOutButton className="min-h-12 rounded-xl bg-white/10 px-5 font-semibold transition hover:bg-white/16 active:scale-[0.97] disabled:opacity-50" />
        </div>
      </div>
    </main>
  );
}
