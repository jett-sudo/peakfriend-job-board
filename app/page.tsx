import { redirect } from "next/navigation";
import { homePath } from "@/lib/db/server";

export default async function Home() {
  redirect(await homePath());
}
