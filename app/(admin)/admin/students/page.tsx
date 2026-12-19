import { StudentSearch } from "@/components/admin/lazy";
import { Frame } from "@/components/admin/frame";
import { adminTitle } from "@/lib/admin/title";
import { requireAdmin } from "@/lib/auth";

export const generateMetadata = () => adminTitle("Students");

export default async function Students() {
  await requireAdmin();
  return (
    <Frame path="/admin/students" title="Students">
      <StudentSearch />
    </Frame>
  );
}
