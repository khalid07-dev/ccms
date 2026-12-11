import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { Card, Empty, inputCls, btnPrimary, btnGhost, Badge } from "../components/ui";
import { canPerm } from "../lib/permissions";
import {
  loadCMSContents, loadTestimonials, saveCMSContent, deleteCMSContent,
  saveTestimonial, deleteTestimonial, uploadCMSImage,
  type WebsiteContent, type Testimonial,
} from "../lib/cms";

// Staff-only page. Content-editing gate (canPerm, Phase D):
//  - super_admin is always allowed.
//  - admin is allowed only when their admin permissions allow content
//    (can_content); an admin without it is sent back to the dashboard.
//  - Every other role (accountant / teacher / student / guardian) is sent
//    back to the dashboard. RLS in migration 011 is the real enforcement:
//    only staff (super_admin / admin) can write website_contents/testimonials.
type TabId = "hero" | "about" | "announcement" | "testimonials" | "gallery" | "achievement" | "faq" | "contact" | "header";

const TABS: { id: TabId; bn: string; en: string }[] = [
  { id: "hero", bn: "হিরো", en: "Hero" },
  { id: "about", bn: "আমাদের সম্পর্কে", en: "About" },
  { id: "announcement", bn: "ঘোষণা", en: "Announcements" },
  { id: "testimonials", bn: "মতামত", en: "Testimonials" },
  { id: "gallery", bn: "গ্যালারি", en: "Gallery" },
  { id: "achievement", bn: "অর্জন", en: "Achievements" },
  { id: "faq", bn: "জিজ্ঞাসা", en: "FAQ" },
  { id: "contact", bn: "যোগাযোগ ও সোশ্যাল", en: "Contact & Social" },
  { id: "header", bn: "হেডার / ফুটার", en: "Header/Footer" },
];

// Which website_contents sections a tab manages.
const TAB_SECTIONS: Record<TabId, string[]> = {
  hero: ["hero"],
  about: ["about"],
  announcement: ["announcement"],
  testimonials: [],
  gallery: ["gallery"],
  achievement: ["achievement"],
  faq: ["faq"],
  contact: ["contact", "social"],
  header: ["header", "footer"],
};

const CONTACT_KEYS = ["phone", "email", "address", "facebook", "whatsapp", "linkedin"];

export default function CMS() {
  const { session, roles, loading, perms } = useAuth();
  const { t } = useLang();
  const [tab, setTab] = useState<TabId>("hero");
  const [contents, setContents] = useState<WebsiteContent[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [editing, setEditing] = useState<WebsiteContent | null>(null);
  const [editingT, setEditingT] = useState<Testimonial | null>(null);
  const [msg, setMsg] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState("");

  useEffect(() => {
    loadCMSContents().then(setContents);
    loadTestimonials().then(setTestimonials);
  }, []);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!canPerm(perms, "can_content", roles)) return <Navigate to="/dashboard" replace />;

  const sections = TAB_SECTIONS[tab];
  const items = contents.filter((c) => sections.includes(c.section));
  const sorted = [...items].sort((a, b) => a.sort_order - b.sort_order);

  async function onUpload(file: File, setUrl: (u: string) => void) {
    setUploading(true);
    setUploadNote("");
    const { url, error } = await uploadCMSImage(file);
    setUploading(false);
    if (url) {
      setUrl(url);
      setUploadNote(t("ছবি আপলোড হয়েছে।", "Image uploaded."));
    } else if (error) {
      setUploadNote(t(`ছবি আপলোড হয়নি: ${error}`, `Image upload failed: ${error}`));
    } else {
      setUploadNote(t("ছবি আপলোড হয়নি — আবার চেষ্টা করুন।", "Image upload failed — please try again."));
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("ওয়েবসাইট কনটেন্ট (CMS)", "Website content (CMS)")}</h1>
      <p className="text-sm text-slate-500">
        {t("হোমপেজের হিরো, ঘোষণা, গ্যালারি, মতামত, জিজ্ঞাসা ও যোগাযোগের তথ্য এখান থেকে বদলান। প্রকাশিত (Published) আইটেমই শুধু হোমপেজে দেখাবে।",
          "Edit the homepage hero, announcements, gallery, testimonials, FAQ and contact info here. Only published items appear on the homepage.")}
      </p>

      <div className="flex gap-2 flex-wrap">
        {TABS.map((tb) => (
          <button key={tb.id} onClick={() => { setTab(tb.id); setEditing(null); setEditingT(null); setMsg(""); setUploadNote(""); }}
            className={`px-3 py-1.5 rounded-full text-sm border ${tab === tb.id ? "bg-navy text-white border-navy" : "bg-white border-slate-300 hover:bg-slate-50"}`}>
            {t(tb.bn, tb.en)}
          </button>
        ))}
      </div>

      {msg && <p className="text-sm text-emerald">{msg}</p>}

      {tab === "testimonials" ? (
        <TestimonialTab
          testimonials={testimonials} setTestimonials={setTestimonials}
          editing={editingT} setEditing={setEditingT} setMsg={setMsg}
          onUpload={onUpload} uploading={uploading} uploadNote={uploadNote}
        />
      ) : (
        <ContentTab
          tab={tab} sections={sections} items={sorted}
          setContents={setContents} editing={editing} setEditing={setEditing}
          setMsg={setMsg} onUpload={onUpload} uploading={uploading} uploadNote={uploadNote}
        />
      )}
    </div>
  );
}

function ContentTab({ tab, sections, items, setContents, editing, setEditing, setMsg, onUpload, uploading, uploadNote }: {
  tab: TabId; sections: string[]; items: WebsiteContent[];
  setContents: React.Dispatch<React.SetStateAction<WebsiteContent[]>>;
  editing: WebsiteContent | null; setEditing: (c: WebsiteContent | null) => void;
  setMsg: (m: string) => void;
  onUpload: (f: File, setUrl: (u: string) => void) => Promise<void>;
  uploading: boolean; uploadNote: string;
}) {
  const { t } = useLang();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ section: sections[0] ?? "hero", title: "", body: "", image_url: "", link_url: "", sort_order: 0, is_published: true });

  function startAdd() {
    setEditing(null);
    setShowForm(true);
    setForm({ section: sections[0] ?? "hero", title: "", body: "", image_url: "", link_url: "", sort_order: items.length, is_published: true });
  }
  function startEdit(c: WebsiteContent) {
    setEditing(c);
    setShowForm(true);
    setForm({ section: c.section, title: c.title, body: c.body ?? "", image_url: c.image_url ?? "", link_url: c.link_url ?? "", sort_order: c.sort_order, is_published: c.is_published });
  }
  async function save() {
    if (!form.title.trim()) return;
    try {
      const saved = await saveCMSContent({ ...(editing ? { id: editing.id } : {}), ...form, title: form.title.trim() });
      setContents((prev) => {
        const next = prev.filter((c) => c.id !== saved.id);
        next.push(saved);
        return next;
      });
      setEditing(null);
      setShowForm(false);
      setMsg(t("সংরক্ষণ হয়েছে।", "Saved."));
    } catch (e: any) {
      setMsg(t("সংরক্ষণ হয়নি: ", "Save failed: ") + (e?.message || ""));
    }
  }
  async function togglePublish(c: WebsiteContent) {
    try {
      const saved = await saveCMSContent({ ...c, is_published: !c.is_published });
      setContents((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
    } catch (e: any) {
      setMsg(t("সংরক্ষণ হয়নি: ", "Save failed: ") + (e?.message || ""));
    }
  }
  async function remove(c: WebsiteContent) {
    if (!window.confirm(t(`"${c.title}" মুছে ফেলবেন?`, `Delete "${c.title}"?`))) return;
    try {
      await deleteCMSContent(c.id);
    } catch (e: any) {
      setMsg(t("মুছা যায়নি: ", "Delete failed: ") + (e?.message || ""));
      return;
    }
    setContents((prev) => prev.filter((x) => x.id !== c.id));
    if (editing?.id === c.id) { setEditing(null); setShowForm(false); }
  }

  const titleHint = tab === "faq"
    ? t("প্রশ্ন লিখুন (title = প্রশ্ন, body = উত্তর)", "Write the question (title = question, body = answer)")
    : tab === "contact"
      ? t("phone / email / address / facebook / whatsapp / linkedin", "phone / email / address / facebook / whatsapp / linkedin")
      : t("শিরোনাম", "Title");

  return (
    <div className="grid lg:grid-cols-2 gap-4 items-start">
      <Card>
        {items.length ? items.map((c) => (
          <div key={c.id} className="py-3 border-b last:border-0">
            <div className="flex gap-2 items-center flex-wrap">
              <b>{c.title}</b>
              <Badge tone="slate">{c.section}</Badge>
              {c.is_published
                ? <Badge tone="green">{t("প্রকাশিত", "Published")}</Badge>
                : <Badge tone="amber">{t("খসড়া", "Draft")}</Badge>}
            </div>
            {c.body && <p className="text-sm text-slate-600 mt-1 line-clamp-2">{c.body}</p>}
            {c.image_url && <img src={c.image_url} alt={c.title} loading="lazy" decoding="async" className="mt-2 h-20 w-32 object-cover rounded-lg bg-slate-100" />}
            <div className="mt-2 flex gap-2 flex-wrap">
              <button className={btnGhost} onClick={() => startEdit(c)}>{t("সম্পাদনা", "Edit")}</button>
              <button className={btnGhost} onClick={() => togglePublish(c)}>{c.is_published ? t("আনপাবলিশ", "Unpublish") : t("প্রকাশ করুন", "Publish")}</button>
              <button className={btnGhost} onClick={() => remove(c)}>{t("মুছুন", "Delete")}</button>
            </div>
          </div>
        )) : <Empty text={t("এই অংশে এখনো কিছু নেই — নতুন আইটেম যোগ করুন।", "Nothing here yet — add a new item.")} />}
        <button className={btnPrimary + " mt-4"} onClick={startAdd}>{t("নতুন যোগ করুন", "Add new")}</button>
      </Card>

      {showForm && (
        <Card><h2 className="font-bold mb-3">{editing ? t("সম্পাদনা করুন", "Edit item") : t("নতুন আইটেম", "New item")}</h2>
          <div className="space-y-3">
            {sections.length > 1 && (
              <><label className="text-sm font-medium">{t("ধরন", "Section")}</label>
                <select className={inputCls} value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })}>
                  {sections.map((s) => <option key={s} value={s}>{s}</option>)}
                </select></>
            )}
            <label className="text-sm font-medium">{titleHint}</label>
            {tab === "contact" ? (
              <input className={inputCls} list="cms-contact-keys" placeholder={titleHint} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            ) : (
              <input className={inputCls} placeholder={titleHint} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            )}
            <datalist id="cms-contact-keys">{CONTACT_KEYS.map((k) => <option key={k} value={k} />)}</datalist>
            <label className="text-sm font-medium">{t("বিস্তারিত", "Details")}</label>
            <textarea className={inputCls} rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            <div>
              <label className="text-sm font-medium">{t("ছবি আপলোড করুন", "Upload an image")}</label>
              <input type="file" accept="image/*" className="block mt-1 text-sm" disabled={uploading}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void onUpload(f, (u) => setForm((p) => ({ ...p, image_url: u }))); e.target.value = ""; }} />
              {uploading && <p className="text-xs text-slate-500 mt-1">{t("আপলোড হচ্ছে...", "Uploading...")}</p>}
              {uploadNote && <p className="text-xs text-slate-500 mt-1">{uploadNote}</p>}
              {form.image_url && <img src={form.image_url} alt="" loading="lazy" decoding="async" className="mt-2 h-24 w-full max-w-xs object-cover rounded-lg bg-slate-100" />}
            </div>
            <label className="text-sm font-medium">{t("লিংক (ঐচ্ছিক)", "Link (optional)")}</label>
            <input className={inputCls} placeholder={t("লিংকের ঠিকানা লিখুন", "Enter the link address")} value={form.link_url} onChange={(e) => setForm({ ...form, link_url: e.target.value })} />
            <label className="text-sm font-medium">{t("ক্রম", "Order")}</label>
            <input type="number" className={inputCls} value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) || 0 })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} /> {t("প্রকাশিত", "Published")}</label>
            <div className="flex gap-2">
              <button className={btnPrimary} onClick={() => void save()}>{t("সংরক্ষণ করুন", "Save")}</button>
              <button className={btnGhost} onClick={() => { setEditing(null); setShowForm(false); }}>{t("বাতিল", "Cancel")}</button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function TestimonialTab({ testimonials, setTestimonials, editing, setEditing, setMsg, onUpload, uploading, uploadNote }: {
  testimonials: Testimonial[];
  setTestimonials: React.Dispatch<React.SetStateAction<Testimonial[]>>;
  editing: Testimonial | null; setEditing: (t: Testimonial | null) => void;
  setMsg: (m: string) => void;
  onUpload: (f: File, setUrl: (u: string) => void) => Promise<void>;
  uploading: boolean; uploadNote: string;
}) {
  const { t } = useLang();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ student_name: "", course: "", review_text: "", division: "", merit_position: "", photo_url: "", is_published: true });

  function startAdd() {
    setEditing(null);
    setShowForm(true);
    setForm({ student_name: "", course: "", review_text: "", division: "", merit_position: "", photo_url: "", is_published: true });
  }
  function startEdit(x: Testimonial) {
    setEditing(x);
    setShowForm(true);
    setForm({ student_name: x.student_name, course: x.course ?? "", review_text: x.review_text, division: x.division ?? "", merit_position: x.merit_position ?? "", photo_url: x.photo_url ?? "", is_published: x.is_published });
  }
  async function save() {
    if (!form.student_name.trim() || !form.review_text.trim()) return;
    // Rating is no longer edited — keep the old value (or 5 for new rows).
    try {
      const saved = await saveTestimonial({ ...(editing ? { id: editing.id, rating: editing.rating } : { rating: 5 }), ...form, student_name: form.student_name.trim(), review_text: form.review_text.trim() });
      setTestimonials((prev) => {
        const next = prev.filter((x) => x.id !== saved.id);
        next.unshift(saved);
        return next;
      });
      setEditing(null);
      setShowForm(false);
      setMsg(t("সংরক্ষণ হয়েছে।", "Saved."));
    } catch (e: any) {
      setMsg(t("সংরক্ষণ হয়নি: ", "Save failed: ") + (e?.message || ""));
    }
  }
  async function togglePublish(x: Testimonial) {
    try {
      const saved = await saveTestimonial({ ...x, is_published: !x.is_published });
      setTestimonials((prev) => prev.map((y) => (y.id === saved.id ? saved : y)));
    } catch (e: any) {
      setMsg(t("সংরক্ষণ হয়নি: ", "Save failed: ") + (e?.message || ""));
    }
  }
  async function remove(x: Testimonial) {
    if (!window.confirm(t(`"${x.student_name}"-এর মতামত মুছে ফেলবেন?`, `Delete ${x.student_name}'s testimonial?`))) return;
    try {
      await deleteTestimonial(x.id);
    } catch (e: any) {
      setMsg(t("মুছা যায়নি: ", "Delete failed: ") + (e?.message || ""));
      return;
    }
    setTestimonials((prev) => prev.filter((y) => y.id !== x.id));
    if (editing?.id === x.id) { setEditing(null); setShowForm(false); }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-4 items-start">
      <Card>
        {testimonials.length ? testimonials.map((x) => (
          <div key={x.id} className="py-3 border-b last:border-0">
            <div className="flex gap-2 items-center flex-wrap">
              <b>{x.student_name}</b>
              {x.course && <span className="text-xs text-slate-500">({x.course})</span>}
              {(x.division || x.merit_position) && <span className="text-xs font-semibold bg-royal/10 text-royal px-2 py-0.5 rounded-full">{[x.division, x.merit_position].filter(Boolean).join(" • ")}</span>}
              {x.is_published ? <Badge tone="green">{t("প্রকাশিত", "Published")}</Badge> : <Badge tone="amber">{t("খসড়া", "Draft")}</Badge>}
            </div>
            <p className="text-sm text-slate-600 mt-1">{x.review_text}</p>
            <div className="mt-2 flex gap-2 flex-wrap">
              <button className={btnGhost} onClick={() => startEdit(x)}>{t("সম্পাদনা", "Edit")}</button>
              <button className={btnGhost} onClick={() => togglePublish(x)}>{x.is_published ? t("আনপাবলিশ", "Unpublish") : t("প্রকাশ করুন", "Publish")}</button>
              <button className={btnGhost} onClick={() => remove(x)}>{t("মুছুন", "Delete")}</button>
            </div>
          </div>
        )) : <Empty text={t("এখনো কোনো মতামত নেই — নতুন মতামত যোগ করুন।", "No testimonials yet — add one.")} />}
        <button className={btnPrimary + " mt-4"} onClick={startAdd}>{t("নতুন মতামত", "Add testimonial")}</button>
      </Card>

      {showForm && (
        <Card><h2 className="font-bold mb-3">{editing ? t("মতামত সম্পাদনা", "Edit testimonial") : t("নতুন মতামত", "New testimonial")}</h2>
          <div className="space-y-3">
            <label className="text-sm font-medium">{t("শিক্ষার্থীর নাম *", "Student name *")}</label>
            <input className={inputCls} value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} required />
            <label className="text-sm font-medium">{t("বিশ্ববিদ্যালয়", "University")}</label>
            <input className={inputCls} value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} placeholder={t("যেমন: ঢাকা বিশ্ববিদ্যালয়", "e.g. University of Dhaka")} />
            <label className="text-sm font-medium">{t("মতামত *", "Review *")}</label>
            <textarea className={inputCls} rows={4} value={form.review_text} onChange={(e) => setForm({ ...form, review_text: e.target.value })} required />
            <label className="text-sm font-medium">{t("বিভাগ", "Division")}</label>
            <input className={inputCls} value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} placeholder={t("যেমন: বিজ্ঞান, মানবিক, বাণিজ্য", "e.g. Science, Humanities, Business Studies")} />
            <label className="text-sm font-medium">{t("ভর্তি পরীক্ষায় স্থান", "Merit position in admission exam")}</label>
            <input className={inputCls} value={form.merit_position} onChange={(e) => setForm({ ...form, merit_position: e.target.value })} placeholder={t("যেমন: ১ম স্থান, ৩য় স্থান, ১২তম", "e.g. 1st, 3rd, 12th")} />
            <div>
              <label className="text-sm font-medium">{t("ছবি আপলোড করুন", "Upload a photo")}</label>
              <input type="file" accept="image/*" className="block mt-1 text-sm" disabled={uploading}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void onUpload(f, (u) => setForm((p) => ({ ...p, photo_url: u }))); e.target.value = ""; }} />
              {uploading && <p className="text-xs text-slate-500 mt-1">{t("আপলোড হচ্ছে...", "Uploading...")}</p>}
              {uploadNote && <p className="text-xs text-slate-500 mt-1">{uploadNote}</p>}
              {form.photo_url && <img src={form.photo_url} alt="" loading="lazy" decoding="async" className="mt-2 w-14 h-14 rounded-full object-cover bg-slate-100" />}
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} /> {t("প্রকাশিত", "Published")}</label>
            <div className="flex gap-2">
              <button className={btnPrimary} onClick={() => void save()}>{t("সংরক্ষণ করুন", "Save")}</button>
              <button className={btnGhost} onClick={() => { setEditing(null); setShowForm(false); }}>{t("বাতিল", "Cancel")}</button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
