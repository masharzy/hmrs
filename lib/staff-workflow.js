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
export function distanceBetweenPointsMeters(a,b){
 const rad=value=>value*Math.PI/180;
 const dLat=rad(Number(b.latitude)-Number(a.latitude)),dLon=rad(Number(b.longitude)-Number(a.longitude));
 const lat1=rad(Number(a.latitude)),lat2=rad(Number(b.latitude));
 const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
 return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
export function checkStaffGeofence(location,settings){
 const latitude=Number(settings?.staffGeofenceLatitude),longitude=Number(settings?.staffGeofenceLongitude);
 const radius=Number(settings?.staffGeofenceRadiusMeters);
 if(!Number.isFinite(latitude)||latitude< -90||latitude>90||!Number.isFinite(longitude)||longitude< -180||longitude>180||!Number.isFinite(radius)||radius<50||radius>1000)
  return {ok:false,error:"প্রধান শিক্ষককে আগে বিদ্যালয়ের অবস্থান ও হাজিরার সীমানা নির্ধারণ করতে হবে।"};
 if(!location||!Number.isFinite(Number(location.accuracyMeters))||Number(location.accuracyMeters)>100)
  return {ok:false,error:"GPS-এর নির্ভুলতা যথেষ্ট নয় (সর্বোচ্চ ১০০ মিটার)। খোলা জায়গায় গিয়ে আবার চেষ্টা করুন।"};
 const distance=distanceBetweenPointsMeters(location,{latitude,longitude});
 if(distance+Number(location.accuracyMeters)>radius)
  return {ok:false,error:"আপনার বর্তমান অবস্থান বিদ্যালয়ের নির্ধারিত হাজিরা এলাকার মধ্যে নিশ্চিত করা যায়নি।"};
 return {ok:true,distanceMeters:Math.round(distance)};
}

export function remainingLeaveDays(entitledDays,approvedDays){
 const quota=Number(entitledDays),used=Number(approvedDays);
 if(!Number.isFinite(quota)||!Number.isFinite(used))return 0;
 return Math.max(0,Math.floor(quota)-Math.max(0,Math.floor(used)));
}
