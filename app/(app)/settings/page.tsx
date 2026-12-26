import type { Metadata } from "next";
import { SettingsForms } from "@/components/settings/settings-forms";
import { requireUser } from "@/lib/auth";
import { getCourses } from "@/lib/content";
import { pacificToday } from "@/lib/format";
import { early, homeState } from "@/lib/state";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  await early(homeState);
  const user = await requireUser();
  const [courses, state] = await Promise.all([getCourses(user.isAdmin), homeState()]);
  const mine = state.enrollments.flatMap((e) => {
    const c = courses.find((x) => x.id === e.course);
    return c ? [{ id: c.id, title: c.title, testDate: e.testDate }] : [];
  });
  return (
    <div className="page max-w-4xl">
      <h1 className="text-28">Settings</h1>
      <SettingsForms
        nickname={user.nickname}
        visible={user.visible}
        theme={user.theme}
        reduceMotion={user.reduceMotion}
        courses={mine}
        today={pacificToday()}
      />
    </div>
  );
}
