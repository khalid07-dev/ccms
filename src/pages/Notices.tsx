import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, findStudentByIdentity, logActivity, uploadCourseThumbnail, type DB } from "../lib/store";
import { reportLiveError } from "../lib/liveStatus";
import { supabase, isConfigured } from "../lib/supabase";
import { todayISO, type Notice } from "../lib/demo";
import { Card, Empty, inputCls, btnPrimary, btnGhost, Badge } from "../components/ui";

type Scope = "general" | "batch" | "course" | "student";
interface NoticeExt extends Notice {
  scope?: Scope; batch_id?: string; course_id?: string; student_id?: string;
  publish_date?: string; expiry_date?: string; is_published?: boolean;
  created_at?: string;
  attachment_url?: string; attachment_name?: string;
}
interface AppNotification {
  id: string; user_id?: string | null; student_id?: string | null;
  title: string; body: string; kind: string; related_id?: string | null;
  is_read: boolean; created_at: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (id: string) => UUID_RE.test(id);
const isExpired = (n: NoticeExt) => !!n.expiry_date && n.expiry_date < todayISO();
const isScheduled = (n: NoticeExt) => !!n.publish_date && n.publish_date > todayISO();

// ---- Supabase-first helpers (local to this file) ---------------------------
async function saveNoticeToSupabase(n: NoticeExt): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = {
      title: n.title, body: n.body || "", pinned: !!n.pinned,
      scope: n.scope || "general",
      batch_id: n.scope === "batch" && n.batch_id && isUuid(n.batch_id) ? n.batch_id : null,
      course_id: n.scope === "course" && n.course_id && isUuid(n.course_id) ? n.course_id : null,
      student_id: n.scope === "student" && n.student_id && isUuid(n.student_id) ? n.student_id : null,
      publish_date: n.publish_date || todayISO(),
      expiry_date: n.expiry_date || null,
      is_published: n.is_published !== false,
      attachment_url: n.attachment_url || null,
      attachment_name: n.attachment_name || null,
    };
    let res;
    if (n.id && isUuid(n.id)) {
      res = await supabase.from("notices").update(payload).eq("id", n.id).select("id").single();
    } else {
      res = await supabase.from("notices").insert(payload).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}

async function deleteNoticeFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase || !isUuid(id)) return false;
  try {
    const { error } = await supabase.from("notices").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

// ---- Notification hook (placeholder for future channels) -------------------
// In-app notifications only. Email / SMS / WhatsApp hooks are future work:
// when those channels are added, this is the single place to fan out —
// today it only writes the notifications row, it never sends anything.
export async function sendNotificationHook(
  kind: AppNotification["kind"],
  payload: { user_id?: string | null; student_id?: string | null; title: string; body?: string; related_id?: string | null }
): Promise<string | null> {
  if (!payload.user_id && !payload.student_id) return null; // nobody to notify
  if (isConfigured && supabase) {
    try {
      const { data, error } = await supabase.from("notifications").insert({
        user_id: payload.user_id || null, student_id: payload.student_id || null,
        title: payload.title, body: payload.body || "", kind, related_id: payload.related_id || null,
      }).select("id").single();
      if (!error && data) return data.id as string;
    } catch { /* fall through to demo */ }
  }
  return null;
}

const mapNotice = (r: any): NoticeExt => ({
  id: r.id, title: r.title, body: r.body || "",
  date: (r.publish_date || (r.created_at || "").slice(0, 10) || todayISO()),
  pinned: !!r.pinned, scope: (r.scope as Scope) || "general",
  batch_id: r.batch_id || undefined, course_id: r.course_id || undefined,
  student_id: r.student_id || undefined, publish_date: r.publish_date || undefined,
  expiry_date: r.expiry_date || undefined, is_published: r.is_published !== false,
  created_at: r.created_at || undefined,
  attachment_url: r.attachment_url || undefined, attachment_name: r.attachment_name || undefined,
});

export default function Notices() {
  const { session, roles, loading, student } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [notices, setNotices] = useState<NoticeExt[]>(getDB().notices);
  const [notes, setNotes] = useState<AppNotification[]>([]);
  const [myStudentId, setMyStudentId] = useState<string | null>(null);
  const [myBatchIds, setMyBatchIds] = useState<string[]>([]);
  const [myCourseIds, setMyCourseIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState(""); const [body, setBody] = useState("");
  const [scope, setScope] = useState<Scope>("general");
  const [targetId, setTargetId] = useState("");
  const [publishDate, setPublishDate] = useState(todayISO());
  const [expiryDate, setExpiryDate] = useState("");
  const [pinned, setPinned] = useState(false);
  const [isPublished, setIsPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  // Result-sheet PDF attachment (device upload only — no URL field).
  // Uploaded to the public 'course-materials' bucket under result-sheets/
  // (staff-upload + public-read policies from migration 019 already exist).
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentName, setAttachmentName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const handleAttachmentFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError("");
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setUploadError(t("শুধু PDF ফাইল আপলোড করা যাবে।", "Only PDF files can be uploaded."));
      return;
    }
    setUploading(true);
    const res = await uploadCourseThumbnail(file, "result-sheets");
    setUploading(false);
    if (!res.url) {
      setUploadError(res.error ? t("আপলোড হয়নি: ", "Upload failed: ") + res.error : t("আপলোড হয়নি — আবার চেষ্টা করুন।", "Upload failed — please try again."));
      return;
    }
    setAttachmentUrl(res.url);
    setAttachmentName(file.name);
  };

  const staff = roles.some((r) => ["super_admin", "admin"].includes(r));

  useEffect(() => {
    loadFromSupabase().then((d) => d && setDb({ ...d }));
  }, []);

  // Load notices + the logged-in student's identity + notifications.
  useEffect(() => {
    if (!session && !student) return;
    let cancelled = false;
    (async () => {
      // Resolve "me as a student": profile link first, then email / name.
      // A roll-number student session skips the Supabase lookups (no auth
      // user) and is resolved from the local DB below instead.
      let studentId: string | null = null;
      let batchIds: string[] = [];
      let courseIds: string[] = [];
      if (isConfigured && supabase && session) {
        const email = (session.user.email || "").toLowerCase();
        const fullName = ((session.user.user_metadata as any)?.full_name || "").trim();
        const s = await supabase.from("students").select("id, profile_id, email, full_name, batch_id").eq("profile_id", session.user.id).maybeSingle();
        let row: any = !s.error ? s.data : null;
        if (!row && email) {
          const s2 = await supabase.from("students").select("id, profile_id, email, full_name, batch_id").ilike("email", email).limit(1);
          row = !s2.error ? s2.data?.[0] : null;
        }
        if (!row && fullName) {
          const s3 = await supabase.from("students").select("id, profile_id, email, full_name, batch_id").eq("full_name", fullName).limit(1);
          row = !s3.error ? s3.data?.[0] : null;
        }
        if (row) {
          studentId = row.id;
          if (row.batch_id) batchIds = [row.batch_id];
          const en = await supabase.from("student_enrollments").select("batch_id, course_id").eq("student_id", row.id).eq("status", "active");
          if (!en.error && en.data?.length) {
            batchIds = [...new Set([...batchIds, ...en.data.map((e: any) => e.batch_id).filter(Boolean)])];
            courseIds = [...new Set(en.data.map((e: any) => e.course_id).filter(Boolean))];
          }
        }
        // My notifications.
        const nt = await supabase.from("notifications").select("*").eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(50);
        if (!cancelled && !nt.error && nt.data) {
          setNotes(nt.data.map((r: any) => ({ id: r.id, user_id: r.user_id, student_id: r.student_id, title: r.title, body: r.body || "", kind: r.kind, related_id: r.related_id || undefined, is_read: !!r.is_read, created_at: (r.created_at || "").slice(0, 10) })));
        }
      }
      if (isConfigured && supabase) {
        // Notices from Supabase (best-effort; fallback is the demo list).
        // Anon can read notices (018 grant + 025 policy), so this works
        // for roll-number logins too. On failure, report it (the banner)
        // instead of silently showing the empty demo list — that silent
        // failure is why the student board looked empty (finding C).
        const n = await supabase.from("notices").select("*").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(200);
        if (!cancelled && !n.error && n.data) setNotices(n.data.map(mapNotice));
        else if (!cancelled && n.error) reportLiveError("নোটিশ লোড হয়নি — Supabase সংযোগ দেখুন।");
      }
      if (cancelled) return;
      // Demo fallback for "me as a student" when Supabase gave nothing.
      if (!studentId) {
        const d = getDB();
        const st = findStudentByIdentity(d, session, student);
        if (st) {
          studentId = st.id;
          batchIds = [st.batch_id, ...d.enrollments.filter((e) => e.student_id === st.id && e.status === "active").map((e) => e.batch_id)].filter(Boolean) as string[];
          courseIds = d.enrollments.filter((e) => e.student_id === st.id && e.status === "active").map((e) => e.course_id);
          const b = d.batches.find((x) => x.id === st.batch_id);
          if (b) courseIds = [...new Set([...courseIds, b.course_id])];
        }
      }
      setMyStudentId(studentId); setMyBatchIds(batchIds); setMyCourseIds(courseIds);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, student?.id]);

  const visibleNotices = useMemo(() => {
    const sorted = [...notices].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.date || "").localeCompare(a.date || ""));
    if (staff) return sorted;
    // Students: published, not expired, not scheduled for the future, and
    // in scope (general, or my batch / course / student id).
    return sorted.filter((n) => {
      if (n.is_published === false || isExpired(n) || isScheduled(n)) return false;
      const sc = n.scope || "general";
      if (sc === "general") return true;
      if (sc === "batch") return !!n.batch_id && myBatchIds.includes(n.batch_id);
      if (sc === "course") return !!n.course_id && myCourseIds.includes(n.course_id);
      if (sc === "student") return !!n.student_id && n.student_id === myStudentId;
      return false;
    });
  }, [notices, staff, myStudentId, myBatchIds, myCourseIds]);

  const unreadCount = notes.filter((n) => !n.is_read).length;

  const resetForm = () => {
    setEditingId(null); setTitle(""); setBody(""); setScope("general"); setTargetId("");
    setPublishDate(todayISO()); setExpiryDate(""); setPinned(false); setIsPublished(true);
    setAttachmentUrl(""); setAttachmentName(""); setUploadError("");
  };

  const startEdit = (n: NoticeExt) => {
    setEditingId(n.id); setTitle(n.title); setBody(n.body || "");
    setScope(n.scope || "general");
    setTargetId(n.scope === "batch" ? (n.batch_id || "") : n.scope === "course" ? (n.course_id || "") : n.scope === "student" ? (n.student_id || "") : "");
    setPublishDate(n.publish_date || n.date || todayISO()); setExpiryDate(n.expiry_date || "");
    setPinned(!!n.pinned); setIsPublished(n.is_published !== false);
    setAttachmentUrl(n.attachment_url || ""); setAttachmentName(n.attachment_name || ""); setUploadError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const scopeLabel = (n: NoticeExt) => {
    const sc = n.scope || "general";
    if (sc === "general") return t("সবাই", "Everyone");
    if (sc === "batch") return `${t("ব্যাচ", "Batch")}: ${db.batches.find((b) => b.id === n.batch_id)?.name || n.batch_id || "—"}`;
    if (sc === "course") return `${t("কোর্স", "Course")}: ${db.courses.find((c) => c.id === n.course_id)?.title_bn || n.course_id || "—"}`;
    return `${t("শিক্ষার্থী", "Student")}: ${db.students.find((s) => s.id === n.student_id)?.full_name || n.student_id || "—"}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true); setMsg("");
    const rec: NoticeExt = {
      id: editingId || uid(), title: title.trim(), body: body.trim(), date: publishDate || todayISO(),
      pinned, scope, batch_id: scope === "batch" ? targetId || undefined : undefined,
      course_id: scope === "course" ? targetId || undefined : undefined,
      student_id: scope === "student" ? targetId || undefined : undefined,
      publish_date: publishDate || todayISO(), expiry_date: expiryDate || undefined,
      is_published: isPublished,
      attachment_url: attachmentUrl || undefined, attachment_name: attachmentName || undefined,
    };
    const sbId = await saveNoticeToSupabase(rec);
    if (!sbId && isConfigured) {
      // Live mode: do not silently keep a notice Supabase rejected.
      setMsg(t("নোটিশ সংরক্ষণ হয়নি — আবার চেষ্টা করুন।", "Notice was not saved — please try again."));
      setSaving(false);
      return;
    }
    if (sbId) void logActivity(editingId ? "update" : "create", "notice", sbId, { title: rec.title, scope: rec.scope });
    const finalId = sbId || rec.id;
    mutate((d) => {
      const i = d.notices.findIndex((x) => x.id === editingId || x.id === finalId);
      const demoRec: Notice = { id: finalId, title: rec.title, body: rec.body, date: rec.date, pinned: rec.pinned, attachment_url: rec.attachment_url, attachment_name: rec.attachment_name };
      if (i >= 0) d.notices[i] = demoRec; else d.notices.unshift(demoRec);
    });
    setNotices((prev) => {
      const i = prev.findIndex((x) => x.id === editingId || x.id === finalId);
      const next = [...prev];
      if (i >= 0) next[i] = { ...rec, id: finalId }; else next.unshift({ ...rec, id: finalId });
      return next;
    });
    // Notify a directly-targeted student (in-app only; no email/SMS).
    if (scope === "student" && rec.student_id) {
      const st: any = db.students.find((s) => s.id === rec.student_id);
      await sendNotificationHook("notice", { student_id: rec.student_id, user_id: (st as any)?.profile_id || null, title: rec.title, body: rec.body, related_id: finalId });
    }
    setSaving(false); resetForm();
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t("এই নোটিশটি মুছে ফেলবেন?", "Delete this notice?"))) return;
    if (isConfigured && isUuid(id)) {
      const ok = await deleteNoticeFromSupabase(id);
      if (!ok) {
        setMsg(t("নোটিশ মুছা যায়নি — আবার চেষ্টা করুন।", "Could not delete the notice — please try again."));
        return;
      }
    } else {
      await deleteNoticeFromSupabase(id);
    }
    void logActivity("delete", "notice", id, {});
    mutate((d) => { d.notices = d.notices.filter((x) => x.id !== id); });
    setNotices((prev) => prev.filter((x) => x.id !== id));
    if (editingId === id) resetForm();
  };

  const markRead = async (id: string) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    if (isConfigured && supabase && isUuid(id)) {
      try { await supabase.from("notifications").update({ is_read: true }).eq("id", id); } catch { /* local state already updated */ }
    }
  };

  const markAllRead = async () => {
    setNotes((prev) => prev.map((n) => ({ ...n, is_read: true })));
    if (isConfigured && supabase) {
      try { await supabase.from("notifications").update({ is_read: true }).eq("user_id", session?.user.id).eq("is_read", false); } catch { /* ignore */ }
    }
  };

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("নোটিশ বোর্ড", "Notice board")}</h1>
      {msg && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{msg}</p>}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          {visibleNotices.length ? visibleNotices.map((n) => (
            <div key={n.id} className="py-3 border-b last:border-0">
              <div className="flex gap-2 items-center flex-wrap">
                <b>{n.title}</b>
                {n.pinned && <Badge tone="amber">{t("গুরুত্বপূর্ণ", "Pinned")}</Badge>}
                {(n.scope || "general") !== "general" && <Badge tone="blue">{scopeLabel(n)}</Badge>}
                {staff && n.is_published === false && <Badge tone="slate">{t("অপ্রকাশিত", "Unpublished")}</Badge>}
                {staff && isExpired(n) && <Badge tone="red">{t("মেয়াদোত্তীর্ণ", "Expired")}</Badge>}
                {staff && isScheduled(n) && <Badge tone="slate">{t("নির্ধারিত", "Scheduled")}</Badge>}
              </div>
              <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{n.body}</p>
              {n.attachment_url && (
                <p className="mt-2">
                  <a href={n.attachment_url} target="_blank" rel="noreferrer" download={n.attachment_name || "result-sheet.pdf"} className="inline-flex items-center gap-1.5 text-sm font-semibold text-royal bg-royal/10 px-3 py-1.5 rounded-lg hover:bg-royal/20">
                    📄 {t("ফলাফল শিট (PDF) ডাউনলোড", "Download result sheet (PDF)")} — {n.attachment_name || "result-sheet.pdf"}
                  </a>
                </p>
              )}
              <p className="text-xs text-slate-400 mt-1">{n.publish_date || n.date}{n.expiry_date ? ` — ${t("মেয়াদ:", "Expires:")} ${n.expiry_date}` : ""}</p>
              {staff && (
                <div className="flex gap-2 mt-2">
                  <button className={btnGhost + " !px-3 !py-1 text-sm"} onClick={() => startEdit(n)}>{t("সম্পাদনা", "Edit")}</button>
                  <button className={btnGhost + " !px-3 !py-1 text-sm !text-red-600"} onClick={() => handleDelete(n.id)}>{t("মুছুন", "Delete")}</button>
                </div>
              )}
            </div>
          )) : <Empty text={loaded ? t("কোনো নোটিশ নেই।", "No notices.") : t("লোড হচ্ছে...", "Loading...")} />}
        </Card>
        {staff && (
          <Card>
            <h2 className="font-bold mb-3">{editingId ? t("নোটিশ সম্পাদনা", "Edit notice") : t("নতুন নোটিশ", "New notice")}</h2>
            <form className="space-y-3" onSubmit={handleSubmit}>
              <input className={inputCls} placeholder={t("শিরোনাম *", "Title *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
              <textarea className={inputCls} rows={4} placeholder={t("বিস্তারিত", "Details")} value={body} onChange={(e) => setBody(e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm">{t("কার জন্য", "Scope")}
                  <select className={inputCls + " mt-1"} value={scope} onChange={(e) => { setScope(e.target.value as Scope); setTargetId(""); }}>
                    <option value="general">{t("সবাই", "Everyone")}</option>
                    <option value="batch">{t("ব্যাচ", "Batch")}</option>
                    <option value="course">{t("কোর্স", "Course")}</option>
                    <option value="student">{t("একজন শিক্ষার্থী", "One student")}</option>
                  </select>
                </label>
                {scope === "batch" && (
                  <label className="text-sm">{t("ব্যাচ", "Batch")}
                    <select className={inputCls + " mt-1"} value={targetId} onChange={(e) => setTargetId(e.target.value)} required>
                      <option value="">{t("ব্যাচ বাছুন", "Choose a batch")}</option>
                      {db.batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
                    </select>
                  </label>
                )}
                {scope === "course" && (
                  <label className="text-sm">{t("কোর্স", "Course")}
                    <select className={inputCls + " mt-1"} value={targetId} onChange={(e) => setTargetId(e.target.value)} required>
                      <option value="">{t("কোর্স বাছুন", "Choose a course")}</option>
                      {db.courses.map((c) => <option key={c.id} value={c.id}>{c.title_bn}</option>)}
                    </select>
                  </label>
                )}
                {scope === "student" && (
                  <label className="text-sm">{t("শিক্ষার্থী", "Student")}
                    <select className={inputCls + " mt-1"} value={targetId} onChange={(e) => setTargetId(e.target.value)} required>
                      <option value="">{t("শিক্ষার্থী বাছুন", "Choose a student")}</option>
                      {db.students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.student_id})</option>)}
                    </select>
                  </label>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm">{t("প্রকাশের তারিখ", "Publish date")}
                  <input type="date" className={inputCls + " mt-1"} value={publishDate} onChange={(e) => setPublishDate(e.target.value)} />
                </label>
                <label className="text-sm">{t("মেয়াদ শেষ (ঐচ্ছিক)", "Expiry date (optional)")}
                  <input type="date" className={inputCls + " mt-1"} value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
                </label>
              </div>
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />{t("গুরুত্বপূর্ণ (পিন)", "Pinned")}</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />{t("প্রকাশিত", "Published")}</label>
              </div>
              <div>
                <label className="text-sm font-medium">{t("ফলাফল শিট (PDF) — ডিভাইস থেকে আপলোড করুন", "Result sheet (PDF) — upload from device")}</label>
                <input type="file" accept="application/pdf,.pdf" className={inputCls + " mt-1"} onChange={(e) => handleAttachmentFile(e.target.files?.[0])} />
                {uploading && <p className="text-sm text-slate-500 mt-1">{t("আপলোড হচ্ছে...", "Uploading...")}</p>}
                {uploadError && <p className="text-sm text-red-600 mt-1">{uploadError}</p>}
                {attachmentUrl && (
                  <p className="text-sm mt-2 flex items-center gap-2 flex-wrap">
                    <span className="text-emerald-700 font-medium">📄 {attachmentName || t("ফলাফল শিট", "Result sheet")}</span>
                    <a href={attachmentUrl} target="_blank" rel="noreferrer" className="text-royal underline underline-offset-2">{t("দেখুন", "View")}</a>
                    <button type="button" className="text-red-600" onClick={() => { setAttachmentUrl(""); setAttachmentName(""); }}>{t("সরান", "Remove")}</button>
                  </p>
                )}
                <p className="text-xs text-slate-500 mt-1">{t("পরীক্ষার ফলাফলের PDF শিট এখানে দিলে নোটিশে ডাউনলোড লিংক হিসেবে দেখাবে।", "Attach the exam result-sheet PDF here and it will appear as a download link on the notice.")}</p>
              </div>
              <div className="flex gap-2">
                <button className={btnPrimary} disabled={saving}>{saving ? t("সংরক্ষণ হচ্ছে...", "Saving...") : editingId ? t("আপডেট করুন", "Update") : t("প্রকাশ করুন", "Publish")}</button>
                {editingId && <button type="button" className={btnGhost} onClick={resetForm}>{t("বাতিল", "Cancel")}</button>}
              </div>
            </form>
          </Card>
        )}
      </div>

      {/* In-app notifications */}
      <Card>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="font-bold">{t("আমার নোটিফিকেশন", "My notifications")} {unreadCount > 0 && <Badge tone="red">{t("অপঠিত", "Unread")}: {unreadCount}</Badge>}</h2>
          {notes.some((n) => !n.is_read) && <button className={btnGhost + " !px-3 !py-1 text-sm"} onClick={markAllRead}>{t("সব পড়া হয়েছে", "Mark all read")}</button>}
        </div>
        <p className="text-xs text-slate-500 mt-1">{t("নোটিফিকেশন শুধু অ্যাপের ভেতরে দেখানো হয়। ইমেইল / SMS / WhatsApp পাঠানো এখনো চালু হয়নি — সেগুলো ভবিষ্যতের কাজ।", "Notifications are shown inside the app only. Email / SMS / WhatsApp sending is not enabled yet — those are future work.")}</p>
        <div className="mt-3">
          {notes.length ? notes.map((n) => (
            <div key={n.id} className={`py-3 border-b last:border-0 flex gap-3 items-start ${n.is_read ? "opacity-70" : ""}`}>
              <div className="flex-1">
                <div className="flex gap-2 items-center flex-wrap"><b className="text-sm">{n.title}</b><Badge tone="blue">{n.kind}</Badge>{!n.is_read && <Badge tone="amber">{t("নতুন", "New")}</Badge>}</div>
                {n.body && <p className="text-sm text-slate-600 mt-1">{n.body}</p>}
                <p className="text-xs text-slate-400 mt-1">{n.created_at}</p>
              </div>
              {!n.is_read && <button className={btnGhost + " !px-3 !py-1 text-sm shrink-0"} onClick={() => markRead(n.id)}>{t("পড়া হয়েছে", "Mark read")}</button>}
            </div>
          )) : <Empty text={t("কোনো নোটিফিকেশন নেই।", "No notifications.")} />}
        </div>
      </Card>
    </div>
  );
}
