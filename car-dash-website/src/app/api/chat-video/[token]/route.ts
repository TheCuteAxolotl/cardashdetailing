import { serveChatVideo } from "@/lib/chat-video";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return serveChatVideo(request, (await params).token);
}
export const HEAD = GET;
