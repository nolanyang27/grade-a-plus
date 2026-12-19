import { Shell } from "@/components/shell/shell";
import { requireAdmin } from "@/lib/auth";

/**
 * Admin has its own route group because the one for students has a loading screen. A loading screen starts the
 * response before the page can refuse, so a student would get "200 OK" here and 404 everywhere else.
 * Don't add loading.tsx. Each page still calls requireAdmin() itself, because a layout doesn't run on every request.
 */
export default async function AdminLayout({ children }: LayoutProps<"/">) {
  return <Shell user={await requireAdmin()}>{children}</Shell>;
}
