export function leaveDayCount(startDate,endDate){
 const valid=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  !Number.isNaN(Date.parse(value+"T00:00:00Z"))&&new Date(value+"T00:00:00Z").toISOString().slice(0,10)===value;
 if(!valid(startDate)||!valid(endDate)||endDate<startDate||startDate.slice(0,4)!==endDate.slice(0,4))return 0;
 const days=(Date.parse(endDate+"T00:00:00Z")-Date.parse(startDate+"T00:00:00Z"))/86400000+1;
 return Number.isInteger(days)&&days<=366?days:0;
}
export function normalizeStaffLocation(value){
 const latitude=Number(value?.latitude),longitude=Number(value?.longitude),accuracy=Number(value?.accuracyMeters);
 if(!Number.isFinite(latitude)||latitude< -90||latitude>90||
    !Number.isFinite(longitude)||longitude< -180||longitude>180||
    !Number.isFinite(accuracy)||accuracy<0||accuracy>200)return null;
 return {latitude:Number(latitude.toFixed(6)),longitude:Number(longitude.toFixed(6)),accuracyMeters:Math.round(accuracy)};
}
export function remainingLeaveDays(entitledDays,approvedDays){
 const quota=Number(entitledDays),used=Number(approvedDays);
 if(!Number.isFinite(quota)||!Number.isFinite(used))return 0;
 return Math.max(0,Math.floor(quota)-Math.max(0,Math.floor(used)));
}
