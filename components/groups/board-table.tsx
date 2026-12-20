import { BOARD_SIZE, type BoardRow } from "@/lib/groups";

const points = (n: number) => n.toLocaleString("en-US");

function Row({ row, pinned }: { row: BoardRow; pinned?: boolean }) {
  return (
    <tr className={pinned ? "border-control border-t" : "border-b"} aria-current={row.is_me || undefined}>
      <td
        className={`num text-muted w-24 border-l-2 py-3 pl-3 ${row.is_me ? "border-l-accent" : "border-l-transparent"}`}
      >
        {row.rank ?? <span className="text-13">Unranked</span>}
      </td>
      <th scope="row" className="py-3 pr-4 text-left font-normal wrap-anywhere">
        <span className={row.is_me ? "font-semibold" : undefined}>{row.nickname}</span>
        {row.is_me && <span className="text-muted"> (you)</span>}
      </th>
      <td className="num py-3 pr-1 text-right">{points(row.xp)}</td>
    </tr>
  );
}

/** Everyone with a rank, then students with no XP yet. Your own row stays at the bottom when you're past the end. */
export function BoardTable({
  rows,
  caption,
  me,
}: {
  rows: BoardRow[];
  caption: string;
  me: { nickname: string; visible: boolean };
}) {
  const top = rows.slice(0, BOARD_SIZE);
  const pinned =
    rows[BOARD_SIZE] ??
    (me.visible && !rows.some((r) => r.is_me)
      ? { rank: null, nickname: me.nickname, xp: 0, is_me: true }
      : undefined);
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
        {top.map((r, i) => (
          <Row key={i} row={r} />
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
