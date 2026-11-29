import test from "node:test";
import assert from "node:assert/strict";
import {leaveDayCount,normalizeStaffLocation,remainingLeaveDays,checkStaffGeofence,distanceBetweenPointsMeters} from "../lib/staff-workflow.js";

test("leave days count both start and end dates",()=>{
 assert.equal(leaveDayCount("2026-11-29","2026-11-29"),1);
 assert.equal(leaveDayCount("2026-11-29","2026-12-01"),3);
});
test("invalid, reversed, or excessive leave ranges are rejected",()=>{
 assert.equal(leaveDayCount("2026-02-30","2026-03-01"),0);
 assert.equal(leaveDayCount("2026-12-01","2026-11-29"),0);
 assert.equal(leaveDayCount("2026-01-01","2027-01-01"),0);
});
test("staff location requires valid coordinates and acceptable accuracy",()=>{
 assert.deepEqual(normalizeStaffLocation({latitude:23.5,longitude:90.4,accuracyMeters:32.2}),{latitude:23.5,longitude:90.4,accuracyMeters:32});
 assert.equal(normalizeStaffLocation({latitude:100,longitude:90,accuracyMeters:10}),null);
 assert.equal(normalizeStaffLocation({latitude:23,longitude:90,accuracyMeters:500}),null);
});
test("remaining leave never returns a negative value",()=>{
 assert.equal(remainingLeaveDays(20,7),13);
 assert.equal(remainingLeaveDays(5,8),0);
});


test("staff geofence accepts positions inside the configured school radius",()=>{
 const settings={staffGeofenceLatitude:23.7,staffGeofenceLongitude:90.5,staffGeofenceRadiusMeters:150};
 assert.equal(checkStaffGeofence({latitude:23.7,longitude:90.5,accuracyMeters:20},settings).ok,true);
});
test("staff geofence rejects positions outside the school radius or inaccurate GPS",()=>{
 const settings={staffGeofenceLatitude:23.7,staffGeofenceLongitude:90.5,staffGeofenceRadiusMeters:150};
 assert.equal(checkStaffGeofence({latitude:23.71,longitude:90.5,accuracyMeters:10},settings).ok,false);
 assert.equal(checkStaffGeofence({latitude:23.7,longitude:90.5,accuracyMeters:120},settings).ok,false);
});
test("staff geofence requires school coordinates and a valid radius",()=>{
 assert.equal(checkStaffGeofence({latitude:23.7,longitude:90.5,accuracyMeters:10},{}).ok,false);
 assert.ok(distanceBetweenPointsMeters({latitude:23.7,longitude:90.5},{latitude:23.7,longitude:90.501})>90);
});
