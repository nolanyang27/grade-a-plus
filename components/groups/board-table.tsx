import type { BoardRow } from "@/lib/groups";

const points = (n: number) => n.toLocaleString("en-US");

function Row({ row, pinned }: { row: Omit<BoardRow, "rank"> & { rank: number | null }; pinned?: boolean }) {
  return (
    <tr className={pinned ? "border-control border-t" : "border-b"} aria-current={row.is_me || undefined}>
      <td
        className={`num text-muted w-16 border-l-2 py-3 pl-3 ${row.is_me ? "border-l-accent" : "border-l-transparent"}`}
      >
        {row.rank ?? (
          <span role="img" aria-label="No rank yet">
            –
          </span>
        )}
      </td>
      <th scope="row" className="py-3 pr-4 text-left font-normal wrap-anywhere">
        <span className={row.is_me ? "font-semibold" : undefined}>{row.nickname}</span>
        {row.is_me && <span className="text-muted"> (you)</span>}
      </th>
      <td className="num py-3 pr-1 text-right">{points(row.xp)}</td>
    </tr>
  );
}

/** The top 25, with your own row kept at the bottom when you're further down or have no XP yet. */
export function BoardTable({
  rows,
  caption,
  me,
}: {
  rows: BoardRow[];
  caption: string;
  me: { nickname: string; visible: boolean };
}) {
  const top = rows.filter((r) => r.rank <= 25);
  const mine =
    rows.find((r) => r.is_me) ??
    (me.visible ? { rank: null, nickname: me.nickname, xp: 0, is_me: true } : undefined);
  const pinned = mine && (mine.rank === null || mine.rank > 25) ? mine : undefined;
  return (
    <table className="w-full border-collapse">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-13 text-muted border-b">
          <th scope="col" className="py-2 pl-3.5 text-left font-normal">
            Rank
          </th>
          <th scope="col" className="py-2 text-left font-normal">
            Nickname
          </th>
          <th scope="col" className="py-2 pr-1 text-right font-normal">
            XP
          </th>
        </tr>
      </thead>
      <tbody>
        {top.map((r) => (
          <Row key={r.rank} row={r} />
        ))}
      </tbody>
      {pinned && (
        <tbody>
          <Row row={pinned} pinned />
        </tbody>
      )}
    </table>
  );
}
