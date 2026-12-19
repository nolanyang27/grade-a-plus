import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Composer } from "@/components/community/composer";
import { FilterLinks, TopicFilter } from "@/components/community/filters";
import { FindComment } from "@/components/community/find-comment";
import { Studiers } from "@/components/community/studiers";
import { ThreadItem } from "@/components/community/thread";
import { Empty } from "@/components/ui/empty";
import { draftOwner, requireUser } from "@/lib/auth";
import { getFeed, getStudiers, MAX_PAGES, type FeedSort, type StudierSort } from "@/lib/community/feed";
import type { Kind } from "@/lib/community/limits";
import { mutedMessage } from "@/lib/community/rules";
import { getUnit } from "@/lib/content";

type Props = PageProps<"/c/[course]/[unit]/community">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course, unit } = await params;
  const found = await getUnit(course, unit);
  return {
    title: found ? `Community · Unit ${found.unit.number} · ${found.course.shortTitle}` : "Community",
  };
}

const ORDER: Record<StudierSort, string> = { time: "Most time", week: "This week", mastery: "Most mastery" };
const SORT: Record<FeedSort, string> = { new: "New", helpful: "Top" };
const SHOW = { all: "All", question: "Questions", mistake: "Possible mistakes", tip: "Tips" };
const pick = <T extends string>(value: unknown, options: Record<T, string>, fallback: T): T =>
  typeof value === "string" && Object.hasOwn(options, value) ? (value as T) : fallback;

export default async function Community({ params, searchParams }: Props) {
  const [user, { course, unit: slug }, query] = await Promise.all([requireUser(), params, searchParams]);
  const found = await getUnit(course, slug, user.isAdmin);
  if (!found) notFound();
  const { unit } = found;
  const base = `/c/${course}/${slug}`;

  const order = pick(query.order, ORDER, "time");
  const sort = pick(query.sort, SORT, "new");
  const show = pick(query.show, SHOW, "all");
  const topic = unit.topics.find((t) => t.slug === query.topic) ?? null;
  const pages = Math.min(MAX_PAGES, Math.max(1, Math.trunc(Number(query.pages)) || 1));
  /** This page with some choices changed. Defaults stay out of the address. */
  const link = (change: Record<string, string>) => {
    const next = { order, sort, show, topic: topic?.slug ?? "", pages: "1", ...change };
    const defaults: Record<string, string> = {
      order: "time",
      sort: "new",
      show: "all",
      topic: "",
      pages: "1",
    };
    const search = new URLSearchParams(Object.entries(next).filter(([k, v]) => v !== defaults[k])).toString();
    return `${base}/community${search && `?${search}`}`;
  };

  const [studiers, { threads, more }] = await Promise.all([
    getStudiers(user.id, unit.id, order),
    getFeed(user.id, unit, {
      sort,
      kind: show === "all" ? null : (show as Kind),
      topic: topic?.id ?? null,
      pages,
    }),
  ]);
  const topics = unit.topics.map((t) => ({ id: t.id, slug: t.slug, label: `${t.number} ${t.title}` }));
  const filtered = show !== "all" || topic !== null;

  return (
    <div className="page">
      <h1 className="sr-only">Community</h1>
      <div className="max-w-3xl">
        <section aria-labelledby="discussion">
          <h2 id="discussion" tabIndex={-1} className="text-20">
            Discussion
          </h2>
          <p className="text-muted mt-1">
            Everyone here can read what you post. See the{" "}
            <Link href="/community-guidelines" className="link">
              Community guidelines
            </Link>
            .
          </p>
          <a href="#studying" className="link inline-flex min-h-11 items-center">
            See who&apos;s studying
          </a>
          {user.mutedUntil ? (
            <p className="mt-5 border-l-2 pl-3">{mutedMessage(user.mutedUntil)}</p>
          ) : (
            <Composer
              unit={unit.id}
              topics={topics}
              draft={`${draftOwner(user)}:${unit.id}`}
              newest={filtered || sort !== "new" ? link({ sort: "new", show: "all", topic: "" }) : null}
            />
          )}
          {(threads.length > 0 || filtered) && (
            <div className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-x-6">
                <FilterLinks
                  label="Sort posts"
                  options={Object.entries(SORT).map(([key, text]) => ({
                    text,
                    href: link({ sort: key }),
                    current: key === sort,
                  }))}
                />
                <FilterLinks
                  label="Show"
                  options={Object.entries(SHOW).map(([key, text]) => ({
                    text,
                    href: link({ show: key }),
                    current: key === show,
                  }))}
                />
              </div>
              <TopicFilter
                value={topic?.slug ?? ""}
                options={[{ slug: "", label: "All topics" }, ...topics].map((t) => ({
                  slug: t.slug,
                  label: t.label,
                  href: link({ topic: t.slug }),
                }))}
              />
            </div>
          )}
          {threads.length === 0 ? (
            <div className="mt-5">
              {filtered ? (
                <Empty
                  action={
                    <Link href={link({ show: "all", topic: "" })} scroll={false} className="btn">
                      Show all posts
                    </Link>
                  }
                >
                  No posts match these filters.
                </Empty>
              ) : (
                <Empty>No posts yet. Ask a question, share a tip, or just say hi.</Empty>
              )}
            </div>
          ) : (
            <ul className="mt-5 divide-y border-y">
              {threads.map((thread) => (
                <ThreadItem
                  key={thread.id}
                  thread={thread}
                  unit={unit.id}
                  learn={`${base}/learn`}
                  canPost={!user.mutedUntil}
                  draft={`${draftOwner(user)}:${thread.id}`}
                />
              ))}
            </ul>
          )}
          {more && pages < MAX_PAGES && (
            <Link href={link({ pages: String(pages + 1) })} scroll={false} replace className="btn mt-6">
              Load more
            </Link>
          )}
          {more && pages >= MAX_PAGES && (
            <p className="text-muted mt-6">
              Older posts aren&apos;t shown. Pick a type or topic above to narrow the list.
            </p>
          )}
          <FindComment all={more && pages < MAX_PAGES ? link({ pages: String(MAX_PAGES) }) : null} />
        </section>

        <section aria-labelledby="studying" className="mt-14">
          <h2 id="studying" tabIndex={-1} className="text-20">
            Who&apos;s studying this unit
          </h2>
          <p className="text-muted mt-1">
            Time counts while you&apos;re actively studying this unit: reading, practicing, flashcards, games.
          </p>
          {!user.visible && (
            <p className="mt-3">
              You&apos;re hidden, so other students don&apos;t see you here.{" "}
              <Link href="/settings#profile" className="link">
                Change this in Settings
              </Link>
            </p>
          )}
          {studiers.length === 0 ? (
            <div className="mt-5">
              <Empty
                action={
                  <Link href={`${base}/learn`} className="btn">
                    Start with Learn
                  </Link>
                }
              >
                No one has studied this unit yet.
              </Empty>
            </div>
          ) : (
            <>
              <FilterLinks
                label="Sort students"
                options={Object.entries(ORDER).map(([key, text]) => ({
                  text,
                  href: link({ order: key, pages: String(pages) }),
                  current: key === order,
                }))}
              />
              <Studiers rows={studiers} topics={unit.topics.length} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
