import { getCourses } from "@/lib/content";
import { SearchLauncher } from "./launcher";

export async function SearchButton() {
  return <SearchLauncher courses={(await getCourses()).map((c) => c.id)} />;
}
