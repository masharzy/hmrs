"use client";

import { useEffect, useState } from "react";
import { loadPublicData } from "../lib/public-client";

export default function HomeDonors() {
  const [donors, setDonors] = useState([]);

  useEffect(() => {
    let active = true;
    loadPublicData()
      .then(data => {
        const items = Array.isArray(data?.settings?.donors) ? data.settings.donors : [];
        if (active) setDonors(items.filter(item => item && typeof item.name === "string" && item.name.trim()));
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (!donors.length) return null;

  const groups = ["স্থায়ী দাতা", "প্রতিষ্ঠাকালীন দাতা সদস্য"];
  return (
    <section className="hmrs-home-donors" aria-label="বিদ্যালয়ের দাতা সদস্যবৃন্দ">
      <div className="hmrs-home-donors-heading">
        <span>OUR DONORS</span>
        <h2>বিদ্যালয়ের দাতা সদস্যবৃন্দ</h2>
      </div>
      {groups.map(category => {
        const items = donors.filter(item => item.category === category);
        if (!items.length) return null;
        return (
          <div className="hmrs-home-donor-group" key={category}>
            <h3>{category}</h3>
            <div className="hmrs-home-donor-grid">
              {items.map(item => (
                <article className="hmrs-home-donor-card" key={item.id}>
                  {item.photoUrl && <img src={item.photoUrl} alt={item.name} loading="lazy" />}
                  <h4>{item.name}</h4>
                  {item.description && <p>{item.description}</p>}
                </article>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
