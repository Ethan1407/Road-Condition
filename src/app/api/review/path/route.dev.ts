import { z } from "zod";
import { answer, refuse } from "../../../../lib/review-server.ts";
import { fileNetwork } from "../../../../lib/roads.ts";
export const dynamic = "force-dynamic";
const net = fileNetwork(), point = z.tuple([z.number().min(118).max(123), z.number().min(21).max(27)]), body = z.strictObject({ from: point, to: point, mode: z.enum(["road", "cycle"]) });
export async function POST(req: Request) { return refuse(req) ?? answer(async () => { const b = body.parse(await req.json()); return net.snap(b.from, b.to, b.mode); }); }
