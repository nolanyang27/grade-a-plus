import { announce, clearAnnouncement } from "@/app/actions/admin";
import { Act } from "@/components/admin/lazy";
import { Frame } from "@/components/admin/frame";
import { Empty } from "@/components/ui/empty";
import { loadAnnouncement } from "@/lib/admin/data";
import { adminTitle } from "@/lib/admin/title";
import { requireAdmin } from "@/lib/auth";
import { ago } from "@/lib/format";

export const generateMetadata = () => adminTitle("Announcements");

export default async function Announcements() {
  await requireAdmin();
  const current = await loadAnnouncement();
  const write = (
    <Act
      label={current ? "Replace it" : "Write an announcement"}
      action={announce}
      done="Posted on everyone's Home page."
      confirm={{
        title: current ? "Replace the announcement" : "New announcement",
        text: `Every student sees this at the top of Home until they close it or you take it down.${current ? " It replaces the one that's up now." : ""}`,
        button: "Post announcement",
        fields: [
          { name: "title", label: "Title", kind: "input", max: 80, required: true },
          { name: "body", label: "One line (optional)", kind: "input", max: 200 },
        ],
      }}
    />
  );
  return (
    <Frame path="/admin/announcements" title="Announcements">
      {current ? (
        <section aria-label="Current announcement" className="mt-6 border-y py-5">
          <p className="font-semibold break-words">{current.title}</p>
          {current.body && <p className="mt-1 break-words">{current.body}</p>}
          <p className="text-13 text-muted mt-1">Posted {ago(current.created_at)}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {write}
            <Act
              label="Take it down"
              action={clearAnnouncement}
              done="Announcement taken down."
              confirm={{
                title: "Take this announcement down?",
                text: `"${current.title}" disappears from every student's Home page. To bring it back, you'd have to write it again.`,
                button: "Take it down",
                danger: "confirm",
              }}
            />
          </div>
        </section>
      ) : (
        <div className="mt-6">
          <Empty action={write}>No announcement is up.</Empty>
        </div>
      )}
    </Frame>
  );
}
