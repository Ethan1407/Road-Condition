import { Suspense } from "react";
import { MapPage, MapSkeleton } from "../components/MapPage.tsx";
export default function Page() { return <Suspense fallback={<MapSkeleton />}><MapPage /></Suspense>; }
