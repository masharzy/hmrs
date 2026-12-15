"use client";
import { useEffect, useState } from "react";
import { MessageCircle, Phone } from "lucide-react";
import { loadPublicData } from "../lib/public-client";

const GRADE_SHORT = { 6: "৬ষ্ঠ", 7: "৭ম", 8: "৮ম", 9: "৯ম", 10: "১০ম" };
const TONES = ["blue", "emerald", "violet", "amber", "coral"];

function whatsappNumber(value) {
  let digits = String(value || "").replace(/\\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) digits = "88" + digits;
  if (digits.length === 10 && digits.startsWith("1")) digits = "880" + digits;
  return /^8801[3-9]\\d{8}$/.test(digits) ? digits : "";
}

function Avatar({ name, photoUrl, tone }) {
  const [failed, setFailed] = useState(false);
  return <span className={"hmrs-teacher-avatar tone-" + tone}>
    {photoUrl && !failed
      ? <img src={photoUrl} alt={name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <b aria-hidden="true">{[...name][0]}</b>}
  </span>;
}

export default function HomeTeachers() {
  const [teachers, setTeachers] = useState(null);
  useEffect(() => {
    let live = true;
    loadPublicData().then(data => { if (live) setTeachers(Array.isArray(data?.teachers) ? data.teachers : []); })
      .catch(() => { if (live) setTeachers([]); });
    return () => { live = false; };
  }, []);
  if (!teachers || !teachers.length) return null;
  return <section className="container hmrs-home-teachers" id="teachers">
    <div className="hmrs-home-section-heading"><div>
      <span className="hmrs-home-eyebrow tone-amber">OUR TEACHERS</span>
      <h2 className="section-title">আমাদের শিক্ষক-কর্মচারীবৃন্দ</h2>
      <p>বিদ্যালয়ের শিক্ষক ও কর্মচারীবৃন্দ</p>
    </div></div>
    <div className="hmrs-teacher-grid">
      {teachers.map((t, i) => {
        const phone = whatsappNumber(t.phone);
        const message = encodeURIComponent("আসসালামু আলাইকুম " + t.name + ", আমি Hazi Matiur Rahman Sarker High School থেকে যোগাযোগ করছি।");
        return <article className="hmrs-teacher-card" key={i + "-" + t.name}>
          <Avatar name={t.name} photoUrl={t.photoUrl} tone={TONES[i % TONES.length]} />
          <h3>{t.name}</h3>
          <span className={"hmrs-teacher-role" + (t.isClassTeacher ? " is-homeroom" : "")}>
            {t.designation || (t.isClassTeacher ? "শ্রেণি শিক্ষক" : "বিষয় শিক্ষক")}{t.isClassTeacher && t.homeroom?.length ? " · " + t.homeroom.map(g => GRADE_SHORT[g] || g).join(", ") : ""}
          </span>
          {t.subjects?.length > 0 && <p>{t.subjects.join(" • ")}</p>}
          {phone && <div className="inline-actions hmrs-teacher-contact" aria-label={t.name + " এর সঙ্গে যোগাযোগ"}>
            <a className="btn sm" href={"https://wa.me/" + phone + "?text=" + message}
              target="_blank" rel="noopener noreferrer" aria-label={t.name + " কে WhatsApp মেসেজ বা কল করুন"}>
              <MessageCircle size={15} /> WhatsApp
            </a>
            <a className="btn sm" href={"tel:+" + phone} aria-label={t.name + " কে মোবাইলে কল করুন"}>
              <Phone size={15} /> মোবাইল কল
            </a>
          </div>}
        </article>;
      })}
    </div>
  </section>;
}
