/* eslint-disable @next/next/no-img-element -- Already the right size, and <Image> would add a script to every page. */
import type { Course } from "@/lib/content/types";

/** A course's square picture, or its short name until it has one. The title is always next to it, so this is decoration. */
export function CourseArt({ course, className = "" }: { course: Course; className?: string }) {
  return (
    <div
      aria-hidden
      className={`tile-art rounded-card bg-surface @container aspect-square overflow-hidden border ${className}`}
    >
      {course.image ? (
        <img
          src={`/content/${course.image}`}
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
