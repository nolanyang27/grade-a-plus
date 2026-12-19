import Link from "next/link";
import { Empty } from "@/components/ui/empty";
import type { User } from "@/lib/auth";

export function Home({ user }: { user: User }) {
  return (
    <div className="page">
      <h1 className="text-28">Hi, {user.nickname.split(" ")[0]}.</h1>
      <div className="mt-8">
        <Empty
          action={
            <Link href="/courses" className="btn">
              See courses
            </Link>
          }
        >
          No courses yet. They&apos;re on the way.
        </Empty>
      </div>
    </div>
  );
}
