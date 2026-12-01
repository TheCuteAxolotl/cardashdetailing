// Google Reviews API
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const GOOGLE_REVIEW_URL = "https://g.page/r/CXj-njnM1fyvEAI/review";

type GoogleReview = {
  name?: string;
  rating?: number;
  text?: { text?: string; languageCode?: string };
  originalText?: { text?: string; languageCode?: string };
  relativePublishTimeDescription?: string;
  publishTime?: string;
  googleMapsUri?: string;
  authorAttribution?: {
    displayName?: string;
    uri?: string;
    photoUri?: string;
  };
};

type GooglePlaceResponse = {
  displayName?: { text?: string };
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: GoogleReview[];
  attributions?: Array<{ provider?: string; providerUri?: string }>;
};

type LegacyReview = {
  author_name?: string;
  author_url?: string;
  profile_photo_url?: string;
  rating?: number;
  relative_time_description?: string;
  text?: string;
  time?: number;
};

// The current Places API only returns Google's "most relevant" five. The older
// Place Details endpoint can return the five newest instead, so ask it too and
// use those when it answers. If it doesn't, the relevant five are sorted by date.
async function newestReviews(apiKey: string, placeId: string, fallbackUri: string) {
  try {
    const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&fields=reviews&reviews_sort=newest&reviews_no_translations=true&key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return null;
    const body = (await response.json()) as { status?: string; result?: { reviews?: LegacyReview[] } };
    if (body.status !== "OK" || !body.result?.reviews?.length) return null;
    return body.result.reviews.map((review, index) => ({
      id: `google-review-newest-${review.time ?? index}-${index}`,
      author: review.author_name ?? "Google reviewer",
      authorProfileUrl: review.author_url ?? null,
      authorPhotoUrl: review.profile_photo_url ?? null,
      rating: review.rating ?? 5,
      text: review.text ?? "",
      relativeTime: review.relative_time_description ?? null,
      publishTime: review.time ? new Date(review.time * 1000).toISOString() : null,
      googleMapsUri: fallbackUri,
    }));
  } catch {
    return null;
  }
}

const byNewest = (a: { publishTime: string | null }, b: { publishTime: string | null }) =>
  (Date.parse(b.publishTime || "") || 0) - (Date.parse(a.publishTime || "") || 0);

export async function GET() {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  const placeId = process.env.GOOGLE_PLACE_ID;

  if (!apiKey || !placeId) {
    return NextResponse.json(
      { error: "Google review integration is not configured." },
      { status: 503 }
    );
  }

  try {
    const response = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
      {
        method: "GET",
        headers: {
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask":
            "displayName,rating,userRatingCount,googleMapsUri,reviews,attributions",
        },
        cache: "no-store",
      }
    );

    if (!response.ok) {
      const body = await response.text();
      console.error("Google Places API error:", response.status, body);
      return NextResponse.json(
        { error: "Unable to load Google reviews right now." },
        { status: 502 }
      );
    }

    const place = (await response.json()) as GooglePlaceResponse;
    const newest = await newestReviews(apiKey, placeId, place.googleMapsUri ?? GOOGLE_REVIEW_URL);

    const relevant = (place.reviews ?? []).map((review, index) => ({
      id: review.name ?? `google-review-${index}`,
      author: review.authorAttribution?.displayName ?? "Google reviewer",
      authorProfileUrl: review.authorAttribution?.uri ?? null,
      authorPhotoUrl: review.authorAttribution?.photoUri ?? null,
      rating: review.rating ?? 5,
      text: review.text?.text ?? review.originalText?.text ?? "",
      relativeTime: review.relativePublishTimeDescription ?? null,
      publishTime: review.publishTime ?? null,
      googleMapsUri: review.googleMapsUri ?? place.googleMapsUri ?? GOOGLE_REVIEW_URL,
    }));
    const reviews = [...(newest ?? relevant)].sort(byNewest);

    return NextResponse.json(
      {
        businessName: place.displayName?.text ?? "Car Dash Detailing",
        rating: place.rating ?? null,
        reviewCount: place.userRatingCount ?? null,
        googleMapsUri: place.googleMapsUri ?? GOOGLE_REVIEW_URL,
        reviewUrl: GOOGLE_REVIEW_URL,
        reviews,
        attributions: place.attributions ?? [],
      },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("Google review fetch failed:", error);
    return NextResponse.json(
      { error: "Unable to load Google reviews right now." },
      { status: 500 }
    );
  }
}
