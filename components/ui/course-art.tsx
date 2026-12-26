/* eslint-disable @next/next/no-img-element -- Already the right size, and <Image> would add a script to every page. */
import type { Course } from "@/lib/content/types";

/** How wide a course tile is on the Courses page: two, three, or four to a row. */
const TILE = "(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw";

/**
 * A course's square picture, or its short name until it has one. The title is always next to it, so this is decoration.
 * `sizes` is how wide it's shown, so the browser can fetch a smaller copy.
 */
export function CourseArt({
  course,
  className = "",
  sizes = TILE,
}: {
  course: Course;
  className?: string;
  sizes?: string;
}) {
  return (
    <div
      aria-hidden
      className={`tile-art rounded-card bg-surface @container aspect-square overflow-hidden border ${className}`}
    >
      {course.image ? (
        <img
          src={`/content/${course.image}`}
          srcSet={course.imageSet}
          sizes={course.imageSet && sizes}
          alt=""
          width={720}
          height={720}
          className="size-full object-cover"
        />
      ) : (
        <span className="flex size-full items-end p-[9cqw] text-[21cqw] leading-none font-semibold tracking-tight">
          {course.shortTitle}
        </span>
      )}
    </div>
  );
}
