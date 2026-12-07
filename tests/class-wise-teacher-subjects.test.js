import test from "node:test";
import assert from "node:assert/strict";
import { subjectsForClass, cleanSubjectAssignments } from "../lib/teacher-subjects.js";
import { teacherAssignments, canManageSubject, allowedSubjects } from "../lib/staff-permissions.js";

test("subject picker returns only subjects offered in the selected class",()=>{
 const grade6=subjectsForClass(6).map(s=>s.id);
 const grade9=subjectsForClass(9).map(s=>s.id);
 assert.ok(grade6.includes("math"));
 assert.ok(!grade6.includes("physics"));
 assert.ok(grade9.includes("physics"));
 assert.ok(grade9.includes("accounting"));
});

test("subject assignments are normalized separately for each class",()=>{
 const normalized=cleanSubjectAssignments({"6":["math","physics"],"9":["physics","accounting","not-a-subject"]});
 assert.deepEqual(normalized["6"],["math"]);
 assert.deepEqual(normalized["9"],["physics","accounting"]);
 assert.equal(normalized["7"],undefined);
});

test("teacher can only view and enter the subjects assigned for that exact class",()=>{
 const actor=teacherAssignments({
  roles:["teacher"],teachingClasses:["6","7"],
  subjectAssignments:{"6":["math"],"7":["science"]}
 });
 const class6={id:"s6",grade:6};
 const class7={id:"s7",grade:7};
 assert.deepEqual(allowedSubjects(actor,class6).map(s=>s.id),["math"]);
 assert.equal(canManageSubject(actor,class6,"science"),false);
 assert.equal(canManageSubject(actor,class7,"science"),true);
 assert.equal(canManageSubject(actor,class7,"math"),false);
});
