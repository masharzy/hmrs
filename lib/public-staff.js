import { TEACHER_SUBJECT_OPTIONS, cleanAssignedClasses } from "./teacher-subjects.js";

const SUBJECT_NAMES = new Map(TEACHER_SUBJECT_OPTIONS.map(s => [s.id, s.name]));
const ROLE_LABELS = { principal: "প্রধান শিক্ষক", assistant_principal: "সহকারী প্রধান শিক্ষক", staff_manager: "স্টাফ ম্যানেজার", class_teacher: "শ্রেণি শিক্ষক", teacher: "বিষয় শিক্ষক" };
const httpsUrl = value => typeof value === "string" && /^https:\/\/[^\s]+$/i.test(value.trim()) ? value.trim().slice(0, 1000) : "";
const publicPhone = value => {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return "";
  return digits.startsWith("00") ? digits.slice(2) : digits;
};

/**
 * Public homepage view of teacher accounts. Contact number is included only to
 * enable direct teacher contact; PINs, UIDs and internal account data stay private.
 */
export function publicTeachers(users) {
  return (Array.isArray(users) ? users : [])
    .filter(u => u && u.active !== false && !u.deleting && !(Array.isArray(u.roles) ? u.roles : [u.role]).includes("principal") && typeof u.name === "string" && u.name.trim())
    .map(u => {
      const roles = Array.isArray(u.roles) && u.roles.length ? u.roles : [u.role];
      const homeroom = roles.includes("class_teacher") ? cleanAssignedClasses(u.classTeacherClasses || u.assignedClasses) : [];
      return {
        name: u.name.trim().slice(0, 120),
        designation: (roles.includes("class_teacher") ? ROLE_LABELS.class_teacher : roles.map(role => ROLE_LABELS[role]).find(Boolean)) || "শিক্ষক-কর্মচারী",
        photoUrl: httpsUrl(u.photoUrl),
        phone: publicPhone(u.phone || u.mobile || u.phoneNumber),
        isClassTeacher: roles.includes("class_teacher"),
        homeroom,
        subjects: (Array.isArray(u.teachingSubjects) ? u.teachingSubjects : [])
          .map(id => SUBJECT_NAMES.get(String(id))).filter(Boolean).slice(0, 4)
      };
    })
    .sort((a, b) => Number(b.isClassTeacher) - Number(a.isClassTeacher) || a.name.localeCompare(b.name, "bn"));
}
