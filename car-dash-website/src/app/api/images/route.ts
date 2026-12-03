import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { isLikelyDatabaseError, databaseUnavailableResponseMessage } from "@/lib/database-errors";
import { getMediaKind } from "@/lib/media";
import { isPhotoOnlyMediaCategory } from "@/lib/media-placements";

const MAX_IMAGE_DATA_URL_CHARS = 1_600_000;
const MAX_VIDEO_DATA_URL_CHARS = 3_600_000;

type SummaryRow = { id: string; title: string; category: string; createdAt: Date; url: string };

// Lightweight list for the owner media page: never sends the stored photo data,
// only a link that serves each photo as a cached image file.
async function mediaSummary() {
  const rows = await prisma.$queryRaw<SummaryRow[]>`
    SELECT id, title, category, "createdAt",
      CASE WHEN left(url, 5) = 'data:' THEN left(url, 16) ELSE url END AS url
    FROM "GalleryImage"
    ORDER BY "createdAt" DESC`;
  return rows.map((row) => ({
    ...row,
    url: row.url.startsWith("data:") ? `/api/images/${row.id}/file` : row.url,
    stored: row.url.startsWith("data:video") ? "video-data" : undefined,
  }));
}

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    if (params.get("summary") === "1") {
      return NextResponse.json(await mediaSummary(), { headers: { "Cache-Control": "no-store" } });
    }
    const categories = params
      .getAll("category")
      .map((value) => value.trim())
      .filter(Boolean)
      .slice(0, 12);

    const requestedLimit = Number(params.get("limit") || "0");
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(Math.floor(requestedLimit), 50)
      : undefined;

    const images = await prisma.galleryImage.findMany({
      where: categories.length
        ? {
            category: {
              in: categories,
            },
          }
        : undefined,
      orderBy: {
        createdAt: "desc",
      },
      ...(limit ? { take: limit } : {}),
    });

    const response = NextResponse.json(images, { status: 200 });

    // Public image data can be cached briefly. This reduces repeated database
    // connections while still allowing dashboard changes to appear quickly.
    if (categories.length || limit) {
      response.headers.set(
        "Cache-Control",
        "public, max-age=10, s-maxage=30, stale-while-revalidate=120"
      );
    } else {
      response.headers.set("Cache-Control", "no-store");
    }

    return response;
  } catch (error) {
    console.error("Error fetching images:", error);

    if (isLikelyDatabaseError(error)) {
      return NextResponse.json(
        { error: databaseUnavailableResponseMessage() },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { error: "Failed to fetch images" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getCurrentAccountFromRequest(request);

    if (!hasStaffPermission(auth, "gallery")) {
      return NextResponse.json(
        { error: "Not authorized" },
        { status: 403 }
      );
    }

    const { url, title, category } = await request.json();

    if (!url || !category) {
      return NextResponse.json(
        { error: "Image and category are required" },
        { status: 400 }
      );
    }

    const mediaUrl = String(url).trim();
    const isImageData = mediaUrl.startsWith("data:image/");
    const isVideoData = mediaUrl.startsWith("data:video/");
    const mediaKind = getMediaKind(mediaUrl);
    const isExternalMedia = /^https?:\/\//i.test(mediaUrl) && mediaKind !== "image";
    let isStoredPhoto = false;
    try {
      const host = new URL(mediaUrl).hostname;
      isStoredPhoto = mediaUrl.startsWith("https://") && host.endsWith(".public.blob.vercel-storage.com") && mediaKind === "image";
    } catch {}

    if (!isImageData && !isVideoData && !isExternalMedia && !isStoredPhoto) {
      return NextResponse.json(
        { error: "Upload a photo/video, or use a YouTube, Vimeo, Instagram, or direct video link" },
        { status: 400 }
      );
    }

    if (isPhotoOnlyMediaCategory(String(category)) && mediaKind !== "image") {
      return NextResponse.json(
        { error: "That placement only accepts photos. Choose a photo instead of a video." },
        { status: 400 }
      );
    }

    if (isImageData && mediaUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
      return NextResponse.json(
        { error: "Image is too large after compression" },
        { status: 413 }
      );
    }

    if (isVideoData && mediaUrl.length > MAX_VIDEO_DATA_URL_CHARS) {
      return NextResponse.json(
        { error: "Video is too large for a direct upload. Use a video link instead." },
        { status: 413 }
      );
    }

    const image = await prisma.galleryImage.create({
      data: {
        url: mediaUrl,
        title: String(title ?? "").trim().slice(0, 120),
        category: String(category).trim().slice(0, 120),
      },
    });

    return NextResponse.json(image, { status: 201 });
  } catch (error) {
    console.error("Error creating image:", error);

    if (isLikelyDatabaseError(error)) {
      return NextResponse.json(
        { error: databaseUnavailableResponseMessage() },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { error: "Failed to create image" },
      { status: 500 }
    );
  }
}
