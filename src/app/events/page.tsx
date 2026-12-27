import type { Metadata } from "next";
import { Suspense } from "react";
import { EventsPage, EventsSkeleton } from "../../components/EventsPage.tsx";
export const metadata: Metadata = { title: "活動行事曆" };
export default function Page() { return <Suspense fallback={<EventsSkeleton />}><EventsPage /></Suspense>; }
