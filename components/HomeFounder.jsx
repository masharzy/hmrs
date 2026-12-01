"use client";

import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { loadPublicData } from "../lib/public-client";

export default function HomeFounder() {
  const [founder, setFounder] = useState(null);

  useEffect(() => {
    let active = true;
    loadPublicData()
      .then(data => {
        const settings = data?.settings || {};
        const name = typeof settings.founderName === "string" ? settings.founderName.trim() : "";
        const designation = typeof settings.founderDesignation === "string" && settings.founderDesignation.trim()
          ? settings.founderDesignation.trim()
          : "প্রতিষ্ঠাতা";
        const photo = typeof settings.founderPhotoUrl === "string" && /^https:\/\/[^\s]+$/i.test(settings.founderPhotoUrl)
          ? settings.founderPhotoUrl
          : "";
        if (active && (name || photo)) setFounder({ name, designation, photo });
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (!founder) return null;

  return (
    <section className="hmrs-home-founder" aria-label="বিদ্যালয়ের প্রতিষ্ঠাতা">
      <div className="hmrs-home-founder-photo">
        {founder.photo ? <img src={founder.photo} alt={founder.name || founder.designation} /> : <UserRound size={48} />}
      </div>
      <div className="hmrs-home-founder-copy">
        <span>OUR FOUNDER</span>
        <h2>{founder.designation}</h2>
        {founder.name && <p>{founder.name}</p>}
      </div>
    </section>
  );
}
