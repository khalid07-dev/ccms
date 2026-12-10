// Dynamic CMS data layer (Phase C part 3).
// Supabase-first, localStorage fallback — every function never throws, so the
// public homepage and the CMS admin keep working even before migration 011
// is applied or when Supabase is not configured.
//
// PRODUCTION HARDENING: the localStorage fallback is ONLY for demo mode
// (Supabase not configured). In live mode a failed Supabase write THROWS
// instead of silently saving to localStorage — the old behaviour made a
// CMS save look successful while the row never reached the server (that
// is how published testimonials could "exist" in the admin yet never
// appear on the homepage). Callers (CMS.tsx) catch and show the error.
import { supabase, isConfigured } from "./supabase";
import { reportLiveError } from "./liveStatus";

export type WebsiteContent = {
  id: string;
  section: string;
  title: string;
  body?: string | null;
  image_url?: string | null;
  link_url?: string | null;
  sort_order: number;
  is_published: boolean;
};

export type Testimonial = {
  id: string;
  student_name: string;
  course?: string | null;
  review_text: string;
  rating: number;
  division?: string | null;
  merit_position?: string | null;
  photo_url?: string | null;
  is_published: boolean;
};

const CONTENTS_KEY = "ccms_cms_contents_v1";
const TESTIMONIALS_KEY = "ccms_testimonials_v1";
const CMS_BUCKET = "cms-images";

function localUid(): string {
  return "cms-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function readLocal<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Storage full / unavailable — the in-memory state still shows the change.
  }
}

function sortContents(rows: WebsiteContent[]): WebsiteContent[] {
  return [...rows].sort(
    (a, b) => a.section.localeCompare(b.section) || a.sort_order - b.sort_order
  );
}

function rowToContent(r: Record<string, unknown>): WebsiteContent {
  return {
    id: String(r.id),
    section: String(r.section ?? ""),
    title: String(r.title ?? ""),
    body: (r.body as string | null) ?? null,
    image_url: (r.image_url as string | null) ?? null,
    link_url: (r.link_url as string | null) ?? null,
    sort_order: Number(r.sort_order ?? 0),
    is_published: r.is_published !== false,
  };
}

function rowToTestimonial(r: Record<string, unknown>): Testimonial {
  return {
    id: String(r.id),
    student_name: String(r.student_name ?? ""),
    course: (r.course as string | null) ?? null,
    review_text: String(r.review_text ?? ""),
    rating: Math.min(5, Math.max(1, Number(r.rating ?? 5) || 5)),
    division: (r.division as string | null) ?? null,
    merit_position: (r.merit_position as string | null) ?? null,
    photo_url: (r.photo_url as string | null) ?? null,
    is_published: r.is_published !== false,
  };
}

export async function loadCMSContents(): Promise<WebsiteContent[]> {
  if (isConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from("website_contents")
        .select("*")
        .order("section", { ascending: true })
        .order("sort_order", { ascending: true });
      if (!error && data) return sortContents(data.map((r) => rowToContent(r as Record<string, unknown>)));
      if (error) reportLiveError("ওয়েবসাইট কনটেন্ট লোড হয়নি — Supabase সংযোগ দেখুন।");
    } catch {
      reportLiveError("ওয়েবসাইট কনটেন্ট লোড হয়নি — Supabase সংযোগ দেখুন।");
    }
  }
  return sortContents(readLocal<WebsiteContent>(CONTENTS_KEY));
}

export async function loadTestimonials(): Promise<Testimonial[]> {
  const { rows } = await loadTestimonialsWithStatus();
  return rows;
}

// Homepage variant: distinguishes "loaded, none published" (show the
// sample fallback) from "load failed" (show an error, NEVER samples —
// samples would hide the fact that real testimonials may exist but
// could not be read). The failure is also reported to the live-error
// banner. Demo mode (not configured) returns the local list with no
// error, as before.
export async function loadTestimonialsWithStatus(): Promise<{ rows: Testimonial[]; error: string | null }> {
  if (isConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from("testimonials")
        .select("*")
        .order("created_at", { ascending: false });
      if (!error && data) return { rows: data.map((r) => rowToTestimonial(r as Record<string, unknown>)), error: null };
      const msg = error?.message || "মতামত লোড হয়নি";
      reportLiveError("মতামত লোড হয়নি — Supabase সংযোগ দেখুন।");
      return { rows: [], error: msg };
    } catch (e: any) {
      reportLiveError("মতামত লোড হয়নি — Supabase সংযোগ দেখুন।");
      return { rows: [], error: e?.message || "মতামত লোড হয়নি" };
    }
  }
  return { rows: readLocal<Testimonial>(TESTIMONIALS_KEY), error: null };
}

type ContentInput = Omit<WebsiteContent, "id"> & { id?: string };

export async function saveCMSContent(item: ContentInput): Promise<WebsiteContent> {
  const saved: WebsiteContent = { ...item, id: item.id ?? localUid() };
  if (isConfigured && supabase) {
    try {
      const payload = {
        section: saved.section,
        title: saved.title,
        body: saved.body ?? null,
        image_url: saved.image_url ?? null,
        link_url: saved.link_url ?? null,
        sort_order: saved.sort_order,
        is_published: saved.is_published,
      };
      const res = item.id
        ? await supabase.from("website_contents").update(payload).eq("id", item.id).select().single()
        : await supabase.from("website_contents").insert(payload).select().single();
      if (!res.error && res.data) return rowToContent(res.data as Record<string, unknown>);
      // Live mode: the save FAILED — throw so the CMS shows the real
      // error instead of silently keeping a local-only copy.
      throw new Error(res.error?.message || "Supabase-এ সংরক্ষণ হয়নি");
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error("Supabase-এ সংরক্ষণ হয়নি");
    }
  }
  const items = readLocal<WebsiteContent>(CONTENTS_KEY);
  const idx = items.findIndex((c) => c.id === saved.id);
  if (idx >= 0) items[idx] = saved;
  else items.push(saved);
  writeLocal(CONTENTS_KEY, items);
  return saved;
}

export async function deleteCMSContent(id: string): Promise<void> {
  if (isConfigured && supabase) {
    try {
      const { error } = await supabase.from("website_contents").delete().eq("id", id);
      if (!error) return;
      throw new Error(error.message || "Supabase থেকে মুছা যায়নি");
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error("Supabase থেকে মুছা যায়নি");
    }
  }
  writeLocal(CONTENTS_KEY, readLocal<WebsiteContent>(CONTENTS_KEY).filter((c) => c.id !== id));
}

type TestimonialInput = Omit<Testimonial, "id"> & { id?: string };

export async function saveTestimonial(item: TestimonialInput): Promise<Testimonial> {
  const saved: Testimonial = { ...item, id: item.id ?? localUid() };
  if (isConfigured && supabase) {
    try {
      const payload = {
        student_name: saved.student_name,
        course: saved.course ?? null,
        review_text: saved.review_text,
        rating: saved.rating,
        division: saved.division ?? null,
        merit_position: saved.merit_position ?? null,
        photo_url: saved.photo_url ?? null,
        is_published: saved.is_published,
      };
      const res = item.id
        ? await supabase.from("testimonials").update(payload).eq("id", item.id).select().single()
        : await supabase.from("testimonials").insert(payload).select().single();
      if (!res.error && res.data) return rowToTestimonial(res.data as Record<string, unknown>);
      // Live mode: the save FAILED — throw so the CMS shows the real
      // error instead of silently keeping a local-only copy that the
      // homepage never sees.
      throw new Error(res.error?.message || "Supabase-এ সংরক্ষণ হয়নি");
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error("Supabase-এ সংরক্ষণ হয়নি");
    }
  }
  const items = readLocal<Testimonial>(TESTIMONIALS_KEY);
  const idx = items.findIndex((t) => t.id === saved.id);
  if (idx >= 0) items[idx] = saved;
  else items.unshift(saved);
  writeLocal(TESTIMONIALS_KEY, items);
  return saved;
}

export async function deleteTestimonial(id: string): Promise<void> {
  if (isConfigured && supabase) {
    try {
      const { error } = await supabase.from("testimonials").delete().eq("id", id);
      if (!error) return;
      throw new Error(error.message || "Supabase থেকে মুছা যায়নি");
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error("Supabase থেকে মুছা যায়নি");
    }
  }
  writeLocal(TESTIMONIALS_KEY, readLocal<Testimonial>(TESTIMONIALS_KEY).filter((t) => t.id !== id));
}

// Upload an image to the 'cms-images' Storage bucket and return its public
// URL plus the real error reason on failure ({ url, error }). Returns
// url: null when Supabase is not configured, the bucket does not exist, or
// the upload fails — the caller then falls back to the image URL field
// instead and shows the reason. The bucket must be created (public) in the
// Supabase dashboard; migration 011 deliberately does not create it.
export async function uploadCMSImage(file: File): Promise<{ url: string | null; error?: string | null }> {
  if (!isConfigured || !supabase) return { url: null, error: null };
  try {
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from(CMS_BUCKET).upload(path, file, {
      cacheControl: "3600",
      upsert: false,
    });
    if (error) return { url: null, error: error.message };
    const { data } = supabase.storage.from(CMS_BUCKET).getPublicUrl(path);
    return { url: data?.publicUrl ?? null, error: null };
  } catch (e) {
    return { url: null, error: e instanceof Error ? e.message : String(e) };
  }
}
