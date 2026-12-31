import type { Metadata } from "next";
import { OPEN_GRAPH, SITE_NAME } from "./config.ts";
/** 一般頁面的標題、說明和社群預覽 */
export const pageMeta = (title: string, description: string, path: string): Metadata => ({ title, description, alternates: { canonical: path }, openGraph: { ...OPEN_GRAPH, title: `${title}｜${SITE_NAME}`, description, url: path } });
