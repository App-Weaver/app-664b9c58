import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlackjackApp } from "@/components/bj/app";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const code = (await params).code.toUpperCase().slice(0, 6);
  return { title: `Join table ${code}`, description: "Take a seat at a private blackjack table. No account needed." };
}

export default async function RoomPage({ params }: Props) {
  const code = (await params).code.toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) notFound();
  return <BlackjackApp roomCode={code} />;
}
