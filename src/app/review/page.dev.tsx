import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewPage } from "../../components/review/ReviewPage.tsx";
import "../../components/review/review.css";
export const metadata: Metadata = { title: "審核", robots: { index: false } };
export default function Page() { return <Suspense><ReviewPage /></Suspense>; }
