"use client";
import dynamic from "next/dynamic";

// Next.js sends a page's scripts even when the page answers 404. Loading the controls this way means a student
// who opens /admin gets this file and nothing else.
export const Act = dynamic(() => import("./controls").then((m) => m.Act));
export const StudentSearch = dynamic(() => import("./controls").then((m) => m.StudentSearch));
