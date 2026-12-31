"use client";
import {useEffect,useRef,useState} from "react";
import {Pencil, Eraser, Circle, Compass, Triangle, Minus, Undo2, Redo2, Trash2, Type, Volume2, Save, BookOpen, Calculator, Ruler, Square, Clock, FileText, Sparkles, ScanText, Grid3X3, Shapes} from "lucide-react";
import { firebaseAuth } from "../lib/firebase-client";

const imageCache=new Map();

function evaluateScientificExpression(source, degrees){
 const tokens=source.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-zA-Z]+|[(),+\-*/^!]/gi)||[];
 if(tokens.join("").toLowerCase()!==source.replace(/\s+/g,"").toLowerCase())throw new Error("গণিতের প্রকাশটি সঠিক নয়");
 let i=0;const peek=()=>tokens[i],take=()=>tokens[i++];
 const factorial=n=>{if(n<0||!Number.isInteger(n)||n>170)throw new Error("ফ্যাক্টোরিয়ালের জন্য ০–১৭০-এর পূর্ণসংখ্যা দিন");let v=1;for(let k=2;k<=n;k++)v*=k;return v};
 const primary=()=>{let t=take(),v;if(t===undefined)throw new Error("অসম্পূর্ণ হিসাব");
  if(t==="("){v=add();if(take()!==")")throw new Error("বন্ধনী বন্ধ করুন")}
  else if(/^\d|^\./.test(t))v=Number(t);
  else if(/^[a-z]+$/i.test(t)){const name=t.toLowerCase();if(name==="pi")v=Math.PI;else if(name==="e")v=Math.E;else if(peek()==="("){take();const a=add();let b=null;if(peek()===","){take();b=add()}if(take()!==")")throw new Error("বন্ধনী বন্ধ করুন");const x=degrees?a*Math.PI/180:a;const f={sin:()=>Math.sin(x),cos:()=>Math.cos(x),tan:()=>Math.tan(x),asin:()=>degrees?Math.asin(a)*180/Math.PI:Math.asin(a),acos:()=>degrees?Math.acos(a)*180/Math.PI:Math.acos(a),atan:()=>degrees?Math.atan(a)*180/Math.PI:Math.atan(a),sinh:()=>Math.sinh(a),cosh:()=>Math.cosh(a),tanh:()=>Math.tanh(a),asinh:()=>Math.asinh(a),acosh:()=>Math.acosh(a),atanh:()=>Math.atanh(a),sqrt:()=>Math.sqrt(a),abs:()=>Math.abs(a),log:()=>Math.log10(a),logb:()=>{if(b===null||a<=0||b<=0||b===1)throw new Error("ভিত্তি ও সংখ্যার মান ধনাত্মক হতে হবে; ভিত্তি ১ হতে পারবে না");return Math.log(a)/Math.log(b)},ln:()=>Math.log(a),exp:()=>Math.exp(a),floor:()=>Math.floor(a),ceil:()=>Math.ceil(a),ncr:()=>{if(b===null||!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||b>a)throw new Error("nCr-এর জন্য n ≥ r ≥ 0 পূর্ণসংখ্যা দিন");let z=1;for(let k=1;k<=b;k++)z=z*(a-k+1)/k;return z},npr:()=>{if(b===null||!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||b>a)throw new Error("nPr-এর জন্য n ≥ r ≥ 0 পূর্ণসংখ্যা দিন");let z=1;for(let k=0;k<b;k++)z*=a-k;return z}}[name];if(!f)throw new Error("অজানা ফাংশন: "+name);v=f()}else throw new Error("অজানা ধ্রুবক: "+name)}
  else throw new Error("প্রকাশটি পরীক্ষা করুন");while(peek()==="!"){take();v=factorial(v)}return v};
 const unary=()=>{if(peek()==="+"){take();return unary()}if(peek()==="-"){take();return -unary()}return primary()};
 const power=()=>{let a=unary();if(peek()==="^"){take();a=Math.pow(a,power())}return a};
 const mul=()=>{let a=power();while(peek()==="*"||peek()==="/"){const op=take(),b=power();a=op==="*"?a*b:a/b}return a};
 const add=()=>{let a=mul();while(peek()==="+"||peek()==="-"){const op=take(),b=mul();a=op==="+"?a+b:a-b}return a};
 if(!tokens.length)throw new Error("হিসাব লিখুন");const result=add();if(i!==tokens.length)throw new Error("প্রকাশটি সঠিক নয়");if(!Number.isFinite(result))throw new Error("এই হিসাবের বাস্তব ফল পাওয়া যায়নি");return Number(result.toPrecision(12));
}
const ipa={hello:"həˈloʊ",school:"skuːl",teacher:"ˈtiːtʃər",student:"ˈstuːdənt", mathematics:"ˌmæθəˈmætɪks", book:"bʊk", apple:"ˈæpəl", beautiful:"ˈbjuːtɪfəl", english:"ˈɪŋɡlɪʃ", water:"ˈwɔːtər", good:"ɡʊd", morning:"ˈmɔːrnɪŋ"};
function simplifyStroke(points, epsilon){
 const distanceToSegment=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y;if(!dx&&!dy)return Math.hypot(p.x-a.x,p.y-a.y);const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy))};
 if(points.length<=2)return points;
 let max=0,index=0;for(let i=1;i<points.length-1;i++){const d=distanceToSegment(points[i],points[0],points.at(-1));if(d>max){max=d;index=i}}
 if(max>epsilon){const left=simplifyStroke(points.slice(0,index+1),epsilon),right=simplifyStroke(points.slice(index),epsilon);return [...left.slice(0,-1),...right]}
 return [points[0],points.at(-1)];
}
function drawCompassInstrument(ctx,cx,cy,r,angle,inkColor,size){
 const ex=cx+Math.cos(angle)*r,ey=cy+Math.sin(angle)*r;
 const nx=-Math.sin(angle),ny=Math.cos(angle),hinge={x:cx+Math.cos(angle)*r*.43+nx*r*.13,y:cy+Math.sin(angle)*r*.43+ny*r*.13};
 const metal="#647783",light="#dce5e9",dark="#344b58";
 ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
 // Needle leg: steel shaft, ferrule and sharp point
 ctx.strokeStyle=dark;ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(hinge.x,hinge.y);ctx.lineTo(cx+nx*2,cy+ny*2);ctx.stroke();
 ctx.strokeStyle=light;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(hinge.x,hinge.y);ctx.lineTo(cx+nx*2,cy+ny*2);ctx.stroke();
 ctx.fillStyle=dark;ctx.beginPath();ctx.moveTo(cx+nx*2,cy+ny*2);ctx.lineTo(cx-nx*3,cy-ny*3);ctx.lineTo(cx+Math.cos(angle+Math.PI/2)*1,cy+Math.sin(angle+Math.PI/2)*1);ctx.closePath();ctx.fill();
 // Pencil leg with brass ferrule and visible wooden pencil
 ctx.strokeStyle=metal;ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(hinge.x,hinge.y);ctx.lineTo(ex,ey);ctx.stroke();
 ctx.strokeStyle="#e9c36a";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(hinge.x+nx*1.5,hinge.y+ny*1.5);ctx.lineTo(ex-nx*2,ey-ny*2);ctx.stroke();
 const px=ex-Math.cos(angle)*8,py=ey-Math.sin(angle)*8;
 ctx.strokeStyle="#c98a43";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(ex,ey);ctx.stroke();
 ctx.strokeStyle="#303b40";ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(ex-Math.cos(angle)*3,ey-Math.sin(angle)*3);ctx.lineTo(ex,ey);ctx.stroke();
 // Riveted hinge, adjustment wheel and small highlights
 ctx.strokeStyle=dark;ctx.lineWidth=2;ctx.beginPath();ctx.arc(hinge.x,hinge.y,8,0,Math.PI*2);ctx.stroke();
 ctx.fillStyle="#d5b15e";ctx.beginPath();ctx.arc(hinge.x,hinge.y,5,0,Math.PI*2);ctx.fill();
 ctx.fillStyle="#fff0bd";ctx.beginPath();ctx.arc(hinge.x-1.5,hinge.y-1.5,1.6,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle=light;ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(hinge.x+nx*10,hinge.y+ny*10);ctx.lineTo(hinge.x+nx*16,hinge.y+ny*16);ctx.stroke();
 ctx.restore();
}
function fitShape(points){
 if(points.length<12)return null;
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),w=maxX-minX,h=maxY-minY,diag=Math.hypot(w,h);
 if(w<22||h<22)return null;
 if(Math.hypot(points[0].x-points.at(-1).x,points[0].y-points.at(-1).y)>Math.max(w,h)*.22)return null;
 const cx=points.reduce((s,p)=>s+p.x,0)/points.length,cy=points.reduce((s,p)=>s+p.y,0)/points.length;
 const radii=points.map(p=>Math.hypot(p.x-cx,p.y-cy)),mean=radii.reduce((s,v)=>s+v,0)/radii.length;
 const radialError=Math.sqrt(radii.reduce((s,v)=>s+(v-mean)**2,0)/radii.length)/(mean||1);
 if(Math.min(w,h)/Math.max(w,h)>.58&&radialError<.22)return {type:"ellipse",x:minX,y:minY,w,h};
 const clean=points.filter((p,i)=>i===0||Math.hypot(p.x-points[i-1].x,p.y-points[i-1].y)>2);
 const vertices=simplifyStroke([...clean,clean[0]],Math.max(5,diag*.045)).slice(0,-1);
 if(vertices.length<3||vertices.length>6)return null;
 const area=Math.abs(vertices.reduce((s,p,i)=>{const q=vertices[(i+1)%vertices.length];return s+p.x*q.y-q.x*p.y},0))/2;
 if(area<diag*diag*.035)return null;
 if(vertices.length===4){
  const [p0,p1,p2,p3]=vertices,mid={x:(p0.x+p1.x+p2.x+p3.x)/4,y:(p0.y+p1.y+p2.y+p3.y)/4};
  const u={x:((p1.x-p0.x)+(p2.x-p3.x))/2,y:((p1.y-p0.y)+(p2.y-p3.y))/2};
  const v={x:((p3.x-p0.x)+(p2.x-p1.x))/2,y:((p3.y-p0.y)+(p2.y-p1.y))/2};
  const lu=Math.hypot(u.x,u.y),lv=Math.hypot(v.x,v.y),cos=Math.abs((u.x*v.x+u.y*v.y)/(lu*lv||1));
  if(cos<.28){
   const square=Math.max(lu,lv)/Math.max(1,Math.min(lu,lv))<1.2;
   const side=square?(lu+lv)/2:lu;
   const ux={x:u.x/(lu||1)*side,y:u.y/(lu||1)*side},vy={x:v.x/(lv||1)*(square?side:lv),y:v.y/(lv||1)*(square?side:lv)};
   return {type:"polygon",points:[{x:mid.x-ux.x/2-vy.x/2,y:mid.y-ux.y/2-vy.y/2},{x:mid.x+ux.x/2-vy.x/2,y:mid.y+ux.y/2-vy.y/2},{x:mid.x+ux.x/2+vy.x/2,y:mid.y+ux.y/2+vy.y/2},{x:mid.x-ux.x/2+vy.x/2,y:mid.y-ux.y/2+vy.y/2}]};
  }
  return {type:"polygon",points:[{x:mid.x-u.x/2-v.x/2,y:mid.y-u.y/2-v.y/2},{x:mid.x+u.x/2-v.x/2,y:mid.y+u.y/2-v.y/2},{x:mid.x+u.x/2+v.x/2,y:mid.y+u.y/2+v.y/2},{x:mid.x-u.x/2+v.x/2,y:mid.y-u.y/2+v.y/2}]};
 }
 return {type:"polygon",points:vertices};
}
export default function SmartClassroom(){
 const canvasRef=useRef(null),[tool,setTool]=useState("pen"),[color,setColor]=useState("#173b50"),[size,setSize]=useState(3),[strokes,setStrokes]=useState([]),[redo,setRedo]=useState([]),[text,setText]=useState(""),[phonetic,setPhonetic]=useState(""),[notice,setNotice]=useState(""),[mode,setMode]=useState("board"),[lessonTitle,setLessonTitle]=useState(""),[lessonClass,setLessonClass]=useState(""),[lessonSubject,setLessonSubject]=useState(""),[lessonNotes,setLessonNotes]=useState(""),[duration,setDuration]=useState(5),[seconds,setSeconds]=useState(300),[timerRunning,setTimerRunning]=useState(false),[calcExpression,setCalcExpression]=useState(""),[calcResult,setCalcResult]=useState(""),[angleMode,setAngleMode]=useState("DEG"),[showMathTools,setShowMathTools]=useState(false),[showCalculator,setShowCalculator]=useState(false),[calcMode,setCalcMode]=useState("COMP"),[calcMenu,setCalcMenu]=useState(false),[calcShift,setCalcShift]=useState(false),[calcAlpha,setCalcAlpha]=useState(false),[calcHyp,setCalcHyp]=useState(false),[calcMemory,setCalcMemory]=useState(0),[calcAnswer,setCalcAnswer]=useState(0),[pendingGeometry,setPendingGeometry]=useState(null),[aiBusy,setAiBusy]=useState(false),[aiText,setAiText]=useState(""),[aiImage,setAiImage]=useState(""),[draft,setDraft]=useState(null),[showGrid,setShowGrid]=useState(false),[compassAction,setCompassAction]=useState("circle");
 const draw=(ctx,list,preview=null,grid=false)=>{
  const c=canvasRef.current;if(!c)return;ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
  if(grid){ctx.save();ctx.strokeStyle="#e8eef2";ctx.lineWidth=.7;for(let x=0;x<c.clientWidth;x+=25){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,c.clientHeight);ctx.stroke()}for(let y=0;y<c.clientHeight;y+=25){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(c.clientWidth,y);ctx.stroke()}ctx.restore()}
  list.forEach(s=>{ctx.save();ctx.strokeStyle=s.color;ctx.lineWidth=s.size;ctx.lineCap="round";ctx.lineJoin="round";
   if(s.type==="text"){ctx.fillStyle=s.color;ctx.font='24px "Noto Sans Bengali","Nirmala UI",sans-serif';ctx.fillText(s.text,s.x,s.y)}
   else if(s.type==="image"){let img=imageCache.get(s.src);if(!img){img=new Image();imageCache.set(s.src,img);img.onload=()=>{const canvas=canvasRef.current;if(canvas){const context=canvas.getContext("2d");draw(context,list)}};img.src=s.src}else if(img.complete)ctx.drawImage(img,s.x,s.y,s.w,s.h)}
   else if(s.type==="ellipse"){ctx.beginPath();ctx.ellipse(s.x+s.w/2,s.y+s.h/2,s.w/2,s.h/2,0,0,Math.PI*2);ctx.stroke()}
   else if(s.type==="compass-circle"){ctx.beginPath();ctx.arc(s.cx,s.cy,s.r,0,Math.PI*2);ctx.stroke()}
   else if(s.type==="compass-arc"){ctx.beginPath();ctx.arc(s.cx,s.cy,s.r,s.start,s.end,!!s.anticlockwise);ctx.stroke()}
   else if(s.type==="triangle"){ctx.beginPath();ctx.moveTo(s.x+s.w/2,s.y);ctx.lineTo(s.x+s.w,s.y+s.h);ctx.lineTo(s.x,s.y+s.h);ctx.closePath();ctx.stroke()}
   else if(s.type==="square")ctx.strokeRect(s.x,s.y,s.w,s.h);
   else if(s.type==="line"){ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(s.x+s.w,s.y+s.h);ctx.stroke()}
   else if(s.type==="angle"){const a=s.angle;ctx.beginPath();ctx.moveTo(s.cx,s.cy);ctx.lineTo(s.cx+85,s.cy);ctx.moveTo(s.cx,s.cy);ctx.lineTo(s.cx+85*Math.cos(a),s.cy+85*Math.sin(a));ctx.stroke();ctx.beginPath();ctx.arc(s.cx,s.cy,27,Math.min(0,a),Math.max(0,a));ctx.stroke();ctx.fillStyle=s.color;ctx.font="13px sans-serif";ctx.fillText(Math.round(Math.abs(a)*180/Math.PI)+"°",s.cx+35,s.cy-8)}
   else if(s.type==="axes"){const w=c.clientWidth,h=c.clientHeight;ctx.beginPath();ctx.moveTo(18,s.y);ctx.lineTo(w-18,s.y);ctx.moveTo(s.x,18);ctx.lineTo(s.x,h-18);ctx.stroke();ctx.fillStyle=s.color;ctx.font="12px sans-serif";ctx.fillText("x",w-18,s.y-8);ctx.fillText("y",s.x+8,20);ctx.fillText("O",s.x+7,s.y+15);for(let x=s.x+25;x<w-18;x+=25){ctx.beginPath();ctx.moveTo(x,s.y-4);ctx.lineTo(x,s.y+4);ctx.stroke()}for(let x=s.x-25;x>18;x-=25){ctx.beginPath();ctx.moveTo(x,s.y-4);ctx.lineTo(x,s.y+4);ctx.stroke()}for(let y=s.y+25;y<h-18;y+=25){ctx.beginPath();ctx.moveTo(s.x-4,y);ctx.lineTo(s.x+4,y);ctx.stroke()}for(let y=s.y-25;y>18;y-=25){ctx.beginPath();ctx.moveTo(s.x-4,y);ctx.lineTo(s.x+4,y);ctx.stroke()}}
   else if(s.type==="polygon"&&s.points?.length){ctx.beginPath();ctx.moveTo(s.points[0].x,s.points[0].y);s.points.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.closePath();ctx.stroke()}
   else if(s.points?.length){ctx.beginPath();ctx.moveTo(s.points[0].x,s.points[0].y);s.points.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.stroke()}
   ctx.restore();
  });
  if((preview?.start&&preview?.end)||preview?.type==="arc-rotate"){
   const a=preview.start??{x:preview.cx,y:preview.cy},b=preview.end??{x:preview.cx+Math.cos(preview.startAngle+preview.sweep)*preview.r,y:preview.cy+Math.sin(preview.startAngle+preview.sweep)*preview.r},dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),angle=Math.atan2(dy,dx);
   ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
   if(preview.type==="arc-rotate"){const finish=preview.startAngle+preview.sweep;ctx.strokeStyle="#16806f";ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(preview.cx,preview.cy,preview.r,preview.startAngle,finish,preview.sweep<0);ctx.stroke();drawCompassInstrument(ctx,preview.cx,preview.cy,preview.r,finish,"#16806f",2)}
   else if(preview.type==="angle"){const angleValue=Math.atan2(dy,dx),center=preview.start;ctx.strokeStyle="#176b9a";ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(center.x,center.y);ctx.lineTo(center.x+85,center.y);ctx.moveTo(center.x,center.y);ctx.lineTo(center.x+85*Math.cos(angleValue),center.y+85*Math.sin(angleValue));ctx.stroke();ctx.beginPath();ctx.arc(center.x,center.y,27,Math.min(0,angleValue),Math.max(0,angleValue));ctx.stroke();ctx.fillStyle="#176b9a";ctx.font="13px sans-serif";ctx.fillText(Math.round(Math.abs(angleValue)*180/Math.PI)+"°",center.x+35,center.y-8)}
   else if(preview.type==="ruler"){
    const nx=len?(-dy/len):0,ny=len?(dx/len):1,half=19;
    ctx.fillStyle="rgba(241,196,92,.24)";ctx.strokeStyle="#b58a37";ctx.lineWidth=1.2;
    ctx.beginPath();ctx.moveTo(a.x+nx*half,a.y+ny*half);ctx.lineTo(b.x+nx*half,b.y+ny*half);ctx.lineTo(b.x-nx*half,b.y-ny*half);ctx.lineTo(a.x-nx*half,a.y-ny*half);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.strokeStyle="#8b6a2b";ctx.lineWidth=1;
    for(let i=0;i<=Math.floor(len/8);i++){const t=Math.min(1,i*8/(len||1)),x=a.x+dx*t,y=a.y+dy*t,major=i%5===0,minor=major?13:7;ctx.beginPath();ctx.moveTo(x+nx*half,y+ny*half);ctx.lineTo(x+nx*(half-minor),y+ny*(half-minor));ctx.stroke();if(major&&len>65){ctx.save();ctx.translate(x-nx*5,y-ny*5);ctx.rotate(angle);ctx.fillStyle="#795d2b";ctx.font="8px sans-serif";ctx.fillText(String(i/5),0,0);ctx.restore()}}
    ctx.strokeStyle="#245d9c";ctx.lineWidth=2.4;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
   }else{
    const endAngle=Math.atan2(dy,dx),finish=endAngle<0?endAngle+Math.PI*2:endAngle;
    if(preview.type==="compass"){
     ctx.save();ctx.globalAlpha=.28;ctx.setLineDash([5,4]);ctx.strokeStyle="#16806f";ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(a.x,a.y,len,0,Math.PI*2);ctx.stroke();ctx.restore();
     drawCompassInstrument(ctx,a.x,a.y,len,endAngle,"#16806f",2);
    }else{
     ctx.strokeStyle="#16806f";ctx.lineWidth=1.7;ctx.setLineDash([6,4]);ctx.beginPath();ctx.arc(a.x,a.y,len,0,finish);ctx.stroke();ctx.setLineDash([]);
     drawCompassInstrument(ctx,a.x,a.y,len,endAngle,"#16806f",2);
    }
   }
   ctx.restore();
  }
 };
 useEffect(()=>{const c=canvasRef.current;if(!c)return;const resize=()=>{const old=strokes;c.width=c.clientWidth*devicePixelRatio;c.height=c.clientHeight*devicePixelRatio;const ctx=c.getContext("2d");ctx.scale(devicePixelRatio,devicePixelRatio);draw(ctx,old,draft,showGrid)};resize();const ro=new ResizeObserver(resize);ro.observe(c);return()=>ro.disconnect()},[strokes,draft,showGrid]);
 useEffect(()=>{if(!timerRunning)return;const id=window.setInterval(()=>setSeconds(v=>{if(v<=1){window.clearInterval(id);setTimerRunning(false);setNotice("নির্ধারিত সময় শেষ হয়েছে।");return 0}return v-1}),1000);return()=>window.clearInterval(id)},[timerRunning]);
 const point=e=>{const r=canvasRef.current.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}};
 const start=e=>{if(tool==="text")return;e.currentTarget.setPointerCapture(e.pointerId);const p=point(e);
  if(draft?.type==="arc-setup"){const angle=Math.atan2(p.y-draft.cy,p.x-draft.cx);setDraft({...draft,type:"arc-rotate",sweep:0,lastAngle:angle});return}
  if(["compass","ruler","angle"].includes(tool)){setDraft({type:tool==="compass"&&compassAction==="arc"?"arc":tool,start:p,end:p});return}
  setStrokes(v=>[...v,{type:tool==="eraser"?"eraser":"pen",color:tool==="eraser"?"#ffffff":color,size:tool==="eraser"?size*5:size,points:[p]}]);
 };
 const move=e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const p=point(e);
  if(draft?.type==="arc-rotate"){const angle=Math.atan2(p.y-draft.cy,p.x-draft.cx);setDraft(v=>{if(!v||v.type!=="arc-rotate")return v;let delta=angle-v.lastAngle;if(delta>Math.PI)delta-=Math.PI*2;if(delta< -Math.PI)delta+=Math.PI*2;return {...v,lastAngle:angle,sweep:Math.max(-Math.PI*1.995,Math.min(Math.PI*1.995,v.sweep+delta))}});return}
  if(draft){setDraft(v=>v?{...v,end:p}:v);return}
  setStrokes(v=>{if(!v.length)return v;const n=[...v],last={...n[n.length-1],points:[...n[n.length-1].points,p]};n[n.length-1]=last;return n});
 };
 const end=()=>{if(draft?.type==="arc-rotate"){const sweep=draft.sweep;setStrokes(v=>[...v,{type:"compass-arc",cx:draft.cx,cy:draft.cy,r:draft.r,start:draft.startAngle,end:draft.startAngle+sweep,anticlockwise:sweep<0,color,size}]);setDraft(null);setNotice("কম্পাস ঘোরানোর গতিপথ অনুসরণ করে বৃত্তচাপ আঁকা হয়েছে।");return}
  if(draft){const {type,start,end}=draft,dx=end.x-start.x,dy=end.y-start.y,r=Math.hypot(dx,dy);
   if(type==="arc"){if(r<5){setDraft(null);setNotice("কম্পাসের কেন্দ্র থেকে পেন্সিলের মাথা পর্যন্ত ব্যাসার্ধ নির্ধারণ করুন।");return}setDraft({type:"arc-setup",cx:start.x,cy:start.y,r,startAngle:Math.atan2(dy,dx)});setNotice("এবার পেন্সিলের মাথায় চাপ দিয়ে কম্পাসটি যে দিকে ঘোরাবেন, সেদিকেই বৃত্তচাপ আঁকা হবে।");return}
   setDraft(null);if(r<5){setNotice("যন্ত্রটি ব্যবহার করতে একটু দূর পর্যন্ত টেনে আঁকুন।");return}
   if(type==="compass")setStrokes(v=>[...v,{type:"compass-circle",cx:start.x,cy:start.y,r,angle:Math.atan2(dy,dx),color,size}]);
   else if(type==="angle")setStrokes(v=>[...v,{type:"angle",cx:start.x,cy:start.y,angle:Math.atan2(dy,dx),color,size}]);
   else setStrokes(v=>[...v,{type:"line",x:start.x,y:start.y,w:dx,h:dy,color,size}]);
   setNotice(type==="compass"?"কম্পাস দিয়ে বৃত্ত আঁকা হয়েছে।":type==="arc"?"কম্পাস দিয়ে বৃত্তচাপ আঁকা হয়েছে (শুরু বিন্দু ডান পাশে)।":type==="angle"?"কোণ আঁকা হয়েছে; ডিগ্রি মান দেখানো হয়েছে।":"স্কেল দিয়ে রেখাংশ আঁকা হয়েছে।");return;
  }
  setStrokes(v=>{if(!v.length)return v;const last=v[v.length-1];if(last.type!=="pen")return v;const shape=fitShape(last.points);if(!shape)return v;return [...v.slice(0,-1),{...shape,color:last.color,size:last.size}]});
 };
 const addText=()=>{if(!text.trim())return;setStrokes(v=>[...v,{type:"text",text:text.trim(),x:35,y:55+v.filter(s=>s.type==="text").length*34,color,size}]);setText("")};
 const runBoardAI=async action=>{const canvas=canvasRef.current;if(!canvas||aiBusy)return;setAiBusy(true);setNotice("AI হাতের লেখা পড়ছে বা স্কেচ পরিপাটি করছে...");setAiText("");setAiImage("");try{const user=firebaseAuth().currentUser;if(!user)throw new Error("প্রথমে শিক্ষক অ্যাকাউন্টে লগইন করুন");const token=await user.getIdToken();const response=await fetch("/api/smart-classroom-ai",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({mode:action,imageData:canvas.toDataURL("image/jpeg",0.84)})});const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||data.message||"AI অনুরোধ ব্যর্থ হয়েছে");if(action==="recognize"){setAiText(data.text);setNotice("লেখা শনাক্ত হয়েছে। প্রয়োজন হলে সম্পাদনা করে বোর্ডে বসান।")}else{setAiImage(data.imageData);setNotice("স্কেচের নতুন সংস্করণ তৈরি হয়েছে। গ্রহণ করলে মূল আঁকার ওপর আলাদা স্তর হিসেবে বসবে।")}}catch(error){setNotice(error.message||"AI কাজটি সম্পন্ন করা যায়নি")}finally{setAiBusy(false)}};
 const acceptAIImage=()=>{if(!aiImage)return;const c=canvasRef.current;setStrokes(v=>[...v,{type:"image",src:aiImage,x:0,y:0,w:c.clientWidth,h:c.clientHeight,color,size}]);setAiImage("");setNotice("AI-এর পরিমার্জিত ছবি বোর্ডে যোগ হয়েছে; Undo দিয়ে আগের অবস্থায় ফিরতে পারবেন।")};
 const addRecognizedText=()=>{if(!aiText.trim())return;setStrokes(v=>[...v,{type:"text",text:aiText.trim(),x:35,y:55+v.filter(s=>s.type==="text").length*34,color,size}]);setAiText("");setNotice("শনাক্ত করা লেখা বোর্ডে যোগ হয়েছে।")};
 const addFormula=f=>setStrokes(v=>[...v,{type:"text",text:f,x:35,y:55+v.filter(s=>s.type==="text").length*34,color,size}]);
 const addShape=type=>{const c=canvasRef.current;if(!c)return;const x=c.clientWidth/2-65,y=c.clientHeight/2-65;setStrokes(v=>[...v,{type,x,y,w:130,h:130,color,size}])};
 const addPolygon=kind=>{const c=canvasRef.current;if(!c)return;const cx=c.clientWidth/2,cy=c.clientHeight/2,rx=kind==="parallelogram"||kind==="trapezoid"?85:65,ry=65;let pts=[];
  if(kind==="parallelogram")pts=[{x:cx-rx*.55,y:cy-ry},{x:cx+rx,y:cy-ry},{x:cx+rx*.55,y:cy+ry},{x:cx-rx,y:cy+ry}];
  else if(kind==="rhombus")pts=[{x:cx,y:cy-ry},{x:cx+rx,y:cy},{x:cx,y:cy+ry},{x:cx-rx,y:cy}];
  else if(kind==="trapezoid")pts=[{x:cx-rx*.55,y:cy-ry},{x:cx+rx*.55,y:cy-ry},{x:cx+rx,y:cy+ry},{x:cx-rx,y:cy+ry}];
  else if(kind==="rectangle")pts=[{x:cx-85,y:cy-55},{x:cx+85,y:cy-55},{x:cx+85,y:cy+55},{x:cx-85,y:cy+55}];
  else {const n=kind==="equilateral"?3:kind==="pentagon"?5:6;for(let i=0;i<n;i++){const a=-Math.PI/2+i*2*Math.PI/n;pts.push({x:cx+65*Math.cos(a),y:cy+65*Math.sin(a)})}}
  setStrokes(v=>[...v,{type:"polygon",points:pts,color,size}]);setNotice("পরিষ্কার "+({parallelogram:"সামান্তরিক",rhombus:"রম্বস",trapezoid:"ট্রাপিজিয়াম",rectangle:"আয়তক্ষেত্র",pentagon:"পঞ্চভুজ",hexagon:"ষড়ভুজ",equilateral:"সমবাহু ত্রিভুজ"}[kind]||"জ্যামিতিক চিত্র")+" বোর্ডে যোগ হয়েছে।")};
 const addAxes=()=>{const c=canvasRef.current;if(!c)return;setStrokes(v=>[...v,{type:"axes",x:c.clientWidth/2,y:c.clientHeight/2,color,size}])};
 const launchGeometry=kind=>{if(["compass","arc","ruler","angle"].includes(kind)){setTool(kind);setMode("board")}else{setPendingGeometry(kind);setMode("board")}};
 useEffect(()=>{if(mode!=="board"||!pendingGeometry||!canvasRef.current)return;const kind=pendingGeometry;setPendingGeometry(null);if(kind==="axes")addAxes();else if(["equilateral","pentagon","hexagon","rectangle","parallelogram","rhombus","trapezoid"].includes(kind))addPolygon(kind);else addShape(kind)},[mode,pendingGeometry]);
 const calcPress=value=>{
  if(value==="SHIFT"){setCalcShift(v=>!v);setCalcAlpha(false);return}
  if(value==="ALPHA"){setCalcAlpha(v=>!v);setCalcShift(false);return}
  if(value==="MODE"){setCalcMenu(v=>!v);setCalcShift(false);setCalcAlpha(false);return}
  if(value==="ON"){setCalcExpression("");setCalcResult("");setCalcMenu(false);return}
  if(value==="AC"){setCalcExpression("");setCalcResult("");setCalcMenu(false);setCalcShift(false);setCalcAlpha(false);return}
  if(value==="DEL"){setCalcExpression(v=>v.slice(0,-1));return}
  if(value==="="){try{const result=evaluateScientificExpression(calcExpression,angleMode==="DEG");setCalcAnswer(result);setCalcResult(String(result))}catch(e){setCalcResult(e.message)}setCalcShift(false);setCalcAlpha(false);return}
  if(value==="M+"){try{setCalcMemory(v=>v+evaluateScientificExpression(calcExpression,angleMode==="DEG"));setNotice("M+ : মেমোরিতে যোগ হয়েছে।")}catch(e){setNotice("আগে একটি সঠিক হিসাব করুন।")}return}
  if(value==="M-"){try{setCalcMemory(v=>v-evaluateScientificExpression(calcExpression,angleMode==="DEG"));setNotice("M− : মেমোরি থেকে বিয়োগ হয়েছে।")}catch(e){setNotice("আগে একটি সঠিক হিসাব করুন।")}return}
  if(value==="RCL"){setCalcExpression(v=>v+String(calcMemory));return}
  if(value==="STO"){try{setCalcMemory(evaluateScientificExpression(calcExpression,angleMode==="DEG"));setNotice("STO : বর্তমান ফলাফল মেমোরিতে সংরক্ষিত হয়েছে।")}catch(e){setNotice("আগে একটি সঠিক হিসাব করুন।")}return}
  if(value==="DEG"||value==="RAD"){setAngleMode(value);return}
  if(value==="S⇔D"){try{setCalcResult(String(evaluateScientificExpression(calcExpression,angleMode==="DEG")))}catch(e){setCalcResult(e.message)}return}
  if(value==="hyp"){setCalcHyp(v=>!v);return}
  if(value==="ENG"){try{const n=evaluateScientificExpression(calcExpression,angleMode==="DEG");if(!n){setCalcResult("0");return}const exponent=Math.floor(Math.log10(Math.abs(n))/3)*3;setCalcResult((n/Math.pow(10,exponent)).toPrecision(8)+" × 10^"+exponent)}catch(e){setCalcResult(e.message)}return}
  let token=value;
  if(calcShift){const map={"sin":"asin(","cos":"acos(","tan":"atan(","log":"10^(","ln":"exp(","x²":"sqrt(","x⁻¹":"^(-1)","x^":"^"};token=map[value]??value;setCalcShift(false)}
  else if(calcHyp){const map={"sin":"sinh(","cos":"cosh(","tan":"tanh("};token=map[value]??value;setCalcHyp(false)}
  else if(calcAlpha){const map={"(-)":"A","sin":"B","cos":"C","tan":"D","log":"E","ln":"F","x²":"X","x^":"Y","M+":"M"};token=map[value]??value;setCalcAlpha(false)}
  const direct={"×":"*","÷":"/","−":"-","(-)":"-","π":"pi","e":"e","×10ˣ":"*10^","Ans":String(calcAnswer),"x²":"^2","x⁻¹":"^(-1)","x^":"^","√":"sqrt(","nCr":"ncr(","nPr":"npr(","logₐ(b)":"logb(","a b/c":"/","°′″":""};
  token=direct[token]??token;
  setCalcExpression(v=>v+token);
 };
 const speak=t=>{if(typeof window==="undefined"||!("speechSynthesis"in window)){setNotice("এই ব্রাউজারে কণ্ঠে পড়ার সুবিধা নেই।");return}window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang="en-US";window.speechSynthesis.speak(u)};
 const lookup=()=>{const w=phonetic.trim().toLowerCase();setNotice(ipa[w]?"IPA: /"+ipa[w]+"/":"এই শব্দের IPA এখনো স্থানীয় তালিকায় নেই। Speak বাটনে উচ্চারণ শোনা যাবে।")};
 const undo=()=>{if(!strokes.length)return;setRedo(v=>[...v,strokes.at(-1)]);setStrokes(v=>v.slice(0,-1))};
 const redoOne=()=>{if(!redo.length)return;setStrokes(v=>[...v,redo.at(-1)]);setRedo(v=>v.slice(0,-1))};
 const save=()=>{const a=document.createElement("a");a.download="HMRS-classroom-board.png";a.href=canvasRef.current.toDataURL("image/png");a.click();setNotice("বোর্ডের ছবি ডাউনলোডের জন্য প্রস্তুত।")};
 return <div className="hmrs-classroom">
  <header className="hmrs-classroom-head"><div><span>HMRS · DIGITAL LEARNING</span><h2>স্মার্ট ডিজিটাল ক্লাসরুম</h2><p>শিক্ষকের ডিজিটাল পাঠদান বোর্ড</p></div><button onClick={save}><Save size={16}/> বোর্ড সংরক্ষণ</button></header>
  <div className="hmrs-classroom-tabs"><button className={mode==="board"?"active":""} onClick={()=>setMode("board")}><Pencil size={16}/> হোয়াইটবোর্ড</button><button className={mode==="english"?"active":""} onClick={()=>setMode("english")}><BookOpen size={16}/> ইংরেজি শিক্ষা</button><button className={mode==="teacher"?"active":""} onClick={()=>setMode("teacher")}><FileText size={16}/> শিক্ষক টুলস</button></div>
  {mode==="english"&&<section className="hmrs-classroom-panel"><h3>ইংরেজি উচ্চারণ ও Phonetics</h3><p>Letter, word অথবা sentence লিখে উচ্চারণ শুনুন।</p><div className="hmrs-classroom-entry"><input value={phonetic} onChange={e=>setPhonetic(e.target.value)} placeholder="যেমন: Hello / Good morning"/><button onClick={lookup}>IPA দেখুন</button><button onClick={()=>speak(phonetic)}><Volume2 size={16}/> উচ্চারণ শুনুন</button></div>{notice&&<p className="hmrs-classroom-notice">{notice}</p>}<div className="hmrs-classroom-letters">{[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map(l=><button key={l} onClick={()=>{setPhonetic(l);speak(l)}}>{l}</button>)}</div><small>IPA তালিকাটি প্রাথমিক নমুনা; পূর্ণ শব্দভান্ডার ও বাক্যের নির্ভুল phonetic transcription যোগ করতে উচ্চারণ-ডেটাবেস/API সংযুক্ত করতে হবে।</small></section>}
  {mode==="teacher"&&<section className="hmrs-classroom-panel"><h3><FileText size={18}/> পাঠ পরিকল্পনা ও ক্লাস টাইমার</h3><div className="hmrs-classroom-entry"><input value={lessonTitle} onChange={e=>setLessonTitle(e.target.value)} placeholder="পাঠের শিরোনাম"/><input value={lessonClass} onChange={e=>setLessonClass(e.target.value)} placeholder="শ্রেণি (যেমন: দশম)"/><input value={lessonSubject} onChange={e=>setLessonSubject(e.target.value)} placeholder="বিষয়"/></div><textarea value={lessonNotes} onChange={e=>setLessonNotes(e.target.value)} placeholder="আজকের পাঠের উদ্দেশ্য, মূল আলোচনা, উদাহরণ ও বাড়ির কাজ লিখুন..." rows={6}/><button onClick={()=>{const content="পাঠ: "+lessonTitle+"\nশ্রেণি: "+lessonClass+"\nবিষয়: "+lessonSubject+"\n\n"+lessonNotes;const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type:"text/plain;charset=utf-8"}));a.download="HMRS-lesson-plan.txt";a.click();URL.revokeObjectURL(a.href);setNotice("পাঠ পরিকল্পনা ডাউনলোড হয়েছে।")}}><Save size={16}/> পাঠ পরিকল্পনা ডাউনলোড</button><div className="hmrs-classroom-timer"><b><Clock size={17}/> ক্লাস টাইমার</b><div className="hmrs-classroom-entry"><input type="number" min="1" max="180" value={duration} onChange={e=>{const n=Math.max(1,Math.min(180,Number(e.target.value)||1));setDuration(n);setSeconds(n*60);setTimerRunning(false)}}/><span>মিনিট</span><strong>{String(Math.floor(seconds/60)).padStart(2,"0")}:{String(seconds%60).padStart(2,"0")}</strong><button onClick={()=>{if(seconds===0)setSeconds(duration*60);setTimerRunning(v=>!v)}}>{timerRunning?"বিরতি":"শুরু"}</button><button onClick={()=>{setTimerRunning(false);setSeconds(duration*60)}}>রিসেট</button></div></div><p>পাঠ পরিকল্পনা আপনার ডিভাইসে TXT ফাইল হিসেবে সংরক্ষিত হবে। টাইমারটি এই ব্রাউজার ট্যাব খোলা থাকা অবস্থায় কাজ করবে।</p></section>}
  {mode==="board"&&<><div className="hmrs-classroom-toolbar"><button className={tool==="pen"?"active":""} onClick={()=>setTool("pen")}><Pencil size={16}/> পেন</button><button className={tool==="eraser"?"active":""} onClick={()=>setTool("eraser")}><Eraser size={16}/> রাবার</button><button className={showMathTools?"active":""} onClick={()=>setShowMathTools(v=>!v)}><Shapes size={16}/> গণিত টুলস</button><button className={showCalculator?"active":""} onClick={()=>setShowCalculator(v=>!v)}><Calculator size={16}/> ক্যালকুলেটর</button><button onClick={()=>addFormula("∠  π  √  x²")}><Ruler size={16}/> চিহ্ন</button><button onClick={undo}><Undo2 size={16}/> Undo</button><button onClick={redoOne}><Redo2 size={16}/> Redo</button><button onClick={()=>{setStrokes([]);setRedo([])}}><Trash2 size={16}/> পরিষ্কার</button><label>রং <input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label><label>পেন <input type="range" min="1" max="10" value={size} onChange={e=>setSize(+e.target.value)}/></label></div>{tool==="compass"&&<div className="hmrs-compass-modes"><span>কম্পাসের কাজ:</span><button className={compassAction==="circle"?"active":""} onClick={()=>setCompassAction("circle")}>বৃত্ত</button><button className={compassAction==="arc"?"active":""} onClick={()=>setCompassAction("arc")}>বৃত্তচাপ</button></div>}{showCalculator&&<section className="hmrs-classroom-panel hmrs-board-calculator"><div className="hmrs-board-math-head"><h3><Calculator size={18}/> Casio fx-991ES PLUS · সাইন্টিফিক ক্যালকুলেটর</h3><button onClick={()=>setShowCalculator(false)}>বন্ধ করুন</button></div>
   <div className="hmrs-scientific-display"><label>{calcMode} · {angleMode} · {calcShift?"SHIFT":calcAlpha?"ALPHA":calcHyp?"HYP":" "}</label><input aria-label="Calculator expression" value={calcExpression} onChange={e=>setCalcExpression(e.target.value)} onKeyDown={e=>e.key==="Enter"&&calcPress("=")} placeholder="হিসাব লিখুন বা নিচের বোতাম চাপুন"/><strong>{calcResult||"0"}</strong></div>
   <div className="hmrs-scientific-top"><button className={angleMode==="DEG"?"active":""} onClick={()=>calcPress("DEG")}>DEG</button><button className={angleMode==="RAD"?"active":""} onClick={()=>calcPress("RAD")}>RAD</button><button onClick={()=>calcPress("SHIFT")}>SHIFT</button><button onClick={()=>calcPress("ALPHA")}>ALPHA</button><button onClick={()=>calcPress("MODE")}>MODE / SETUP</button><small>Memory: {calcMemory}</small></div>
   {calcMenu&&<div className="hmrs-calc-mode-menu"><b>MODE নির্বাচন</b>{[["COMP","সাধারণ হিসাব"],["CMPLX","জটিল সংখ্যা"],["STAT","পরিসংখ্যান"],["BASE-N","বাইনারি/অক্টাল/হেক্স"],["EQN","সমীকরণ"],["MATRIX","ম্যাট্রিক্স"],["TABLE","ফাংশন টেবিল"],["VECTOR","ভেক্টর"]].map(([m,l])=><button key={m} className={calcMode===m?"active":""} onClick={()=>{setCalcMode(m);setCalcMenu(false);setNotice(m==="COMP"?"সাধারণ হিসাব মোড চালু হয়েছে।":m+" মোড নির্বাচন হয়েছে; উন্নত মোডের পূর্ণ সমাধান ইঞ্জিন আলাদাভাবে যুক্ত করতে হবে।")}}>{m} · {l}</button>)}</div>}
   <div className="hmrs-fx991-keys">{[
    ["ON","SHIFT","ALPHA","MODE","DEL","AC"],
    ["x⁻¹","nCr","nPr","a b/c","√","x²"],
    ["x^","log","logₐ(b)","ln","(-)","hyp"],
    ["sin","cos","tan","RCL","ENG","("],
    [")","S⇔D","M+","7","8","9"],
    ["M-","4","5","6","×","÷"],
    ["STO","1","2","3","+","−"],
    ["0",".","×10ˣ","Ans","=","π"]
   ].map((row,ri)=><div className="hmrs-fx991-row" key={ri}>{row.map(k=><button key={k} className={["=","AC","ON"].includes(k)?"fx-special":(["SHIFT","ALPHA","MODE"].includes(k)?"fx-function":"")} onClick={()=>calcPress(k)}>{k}</button>)}</div>)}</div>
   <p>ভিত্তিসহ লগারিদম: logₐ(b) বোতাম চাপুন, তারপর logb(সংখ্যা,ভিত্তি) লিখুন—যেমন logb(8,2) = 3। সাধারণ log হলো ১০ ভিত্তিক লগারিদম। fx-991ES PLUS-এর কী-প্যাড বিন্যাস অনুসরণে তৈরি। SHIFT/ALPHA, মৌলিক বৈজ্ঞানিক ফাংশন, nCr/nPr, মেমোরি ও মোড নির্বাচন অন্তর্ভুক্ত। উন্নত CMPLX/STAT/BASE-N/EQN/MATRIX/TABLE/VECTOR মোডের পূর্ণ গণনা-ইঞ্জিন এখনো সম্পূর্ণ নয়।</p>
</section>}{showMathTools&&<section className="hmrs-classroom-panel hmrs-board-math"><div className="hmrs-board-math-head"><h3><Shapes size={18}/> গণিত টুলস · জ্যামিতিক অঙ্কন</h3><button onClick={()=>setShowMathTools(false)}>বন্ধ করুন</button></div>
   <h3><Shapes size={18}/> জ্যামিতিক অঙ্কন টুলস</h3><div className="hmrs-geometry-grid">{[["compass","কম্পাস"],["ruler","স্কেল দিয়ে রেখাংশ"],["angle","কোণ ও ডিগ্রি"],["equilateral","সমবাহু ত্রিভুজ"],["triangle","ত্রিভুজ"],["square","বর্গক্ষেত্র"],["rectangle","আয়তক্ষেত্র"],["parallelogram","সামান্তরিক"],["rhombus","রম্বস"],["trapezoid","ট্রাপিজিয়াম"],["pentagon","পঞ্চভুজ"],["hexagon","ষড়ভুজ"],["ellipse","উপবৃত্ত"],["axes","স্থানাঙ্ক অক্ষ"],["grid","গ্রিড"]].map(([k,label])=><button key={k} onClick={()=>{setShowMathTools(false);if(k==="grid"){setShowGrid(v=>!v)}else launchGeometry(k)}}>{label}</button>)}</div></section>}<div className="hmrs-classroom-textentry"><input value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addText()} placeholder="এখানে টাইপ করে বোর্ডে লিখুন"/><button onClick={addText}><Type size={16}/> বোর্ডে লিখুন</button><button disabled={aiBusy} onClick={()=>runBoardAI("recognize")}><ScanText size={16}/> {aiBusy?"AI কাজ করছে...":"হাতের লেখা চিনুন"}</button><button disabled={aiBusy} onClick={()=>runBoardAI("refine")}><Sparkles size={16}/> স্কেচ সুন্দর করুন</button></div>{aiText&&<div className="hmrs-classroom-airesult"><label>AI শনাক্ত করা লেখা (প্রয়োজনে সংশোধন করুন)</label><textarea rows={3} value={aiText} onChange={e=>setAiText(e.target.value)}/><button onClick={addRecognizedText}>লেখাটি বোর্ডে বসান</button></div>}{aiImage&&<div className="hmrs-classroom-airesult"><b>AI-এর পরিমার্জিত স্কেচের প্রিভিউ</b><img src={aiImage} alt="AI পরিমার্জিত স্কেচ" /><div><button onClick={acceptAIImage}>বোর্ডে গ্রহণ করুন</button><button onClick={()=>setAiImage("")}>বাতিল</button></div></div>}<canvas ref={canvasRef} className="hmrs-classroom-canvas" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} aria-label="Touch-enabled whiteboard"/><p className="hmrs-classroom-foot">কম্পাস: গণিত টুলসে একটিমাত্র কম্পাস বাটন থেকে বৃত্ত অথবা বৃত্তচাপ নির্বাচন করুন। বৃত্তের জন্য কেন্দ্র থেকে ব্যাসার্ধের দিকে টেনে ছাড়ুন। বৃত্তচাপের জন্য প্রথমে কেন্দ্র থেকে পেন্সিলের মাথা পর্যন্ত টেনে ব্যাসার্ধ ঠিক করুন; এরপর পেন্সিলের মাথা থেকে টেনে কম্পাস যে দিকে ঘোরাবেন, সেই পথেই বৃত্তচাপ আঁকুন। স্কেল: স্কেল দিয়ে রেখাংশ আঁকতে শুরু ও শেষ বিন্দুতে টেনে ছাড়ুন। কোণ: শীর্ষবিন্দু থেকে বাহুর দিকে টেনে ছাড়লে কোণ ও ডিগ্রি দেখাবে। মোবাইলে আঙুল বা স্টাইলাস দিয়ে ব্যবহার করুন। বৃত্ত, ত্রিভুজ ও চতুর্ভুজের মতো বন্ধ আকৃতি কাছাকাছি আঁকলে বোর্ড সেটিকে পরিষ্কার জ্যামিতিক চিত্রে রূপ দেবে। অন্য মুক্তহস্ত আঁকা অপরিবর্তিত থাকবে।</p></>}
  {notice&&mode!=="english"&&<p className="hmrs-classroom-notice">{notice}</p>}
  <style jsx>{`
   .hmrs-classroom{display:grid;gap:14px;color:#203a48}.hmrs-classroom-head{display:flex;justify-content:space-between;align-items:center;gap:12px;background:#fff;border:1px solid #e1e9ed;border-radius:13px;padding:18px}.hmrs-classroom-head span{font-size:10px;letter-spacing:1px;color:#0d8075;font-weight:800}.hmrs-classroom-head h2{font-size:22px;margin:3px 0;font-weight:800}.hmrs-classroom-head p{font-size:12px;color:#75858d;margin:0}.hmrs-classroom button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid #dce6e9;background:white;color:#31505b;border-radius:8px;padding:9px 11px;font-size:12px;font-weight:700}.hmrs-classroom button.active{background:#e8f5f1;border-color:#9bd5c7;color:#087468}.hmrs-classroom-tabs,.hmrs-classroom-toolbar{display:flex;gap:7px;flex-wrap:wrap}.hmrs-classroom-toolbar{align-items:center;background:white;border:1px solid #e3eaed;padding:9px;border-radius:10px}.hmrs-classroom-toolbar label{display:flex;align-items:center;gap:5px;font-size:11px;color:#647780}.hmrs-classroom-toolbar input[type=color]{width:30px;height:26px;border:0;padding:0}.hmrs-classroom-toolbar input[type=range]{width:70px}.hmrs-classroom-textentry,.hmrs-classroom-entry{display:flex;gap:8px;flex-wrap:wrap}.hmrs-classroom-airesult{display:grid;gap:8px;background:#f5f9fb;border:1px solid #dce8ec;border-radius:10px;padding:12px}.hmrs-classroom-airesult textarea{width:100%;border:1px solid #dce5e9;border-radius:8px;padding:10px;font:inherit}.hmrs-classroom-airesult img{max-width:100%;max-height:360px;object-fit:contain;background:white;border:1px solid #dce5e9;border-radius:8px}.hmrs-classroom-airesult>div{display:flex;gap:8px;flex-wrap:wrap}.hmrs-classroom input:not([type=color]):not([type=range]){flex:1;min-width:180px;border:1px solid #dce5e9;border-radius:8px;padding:10px;font-size:13px}.hmrs-classroom-canvas{width:100%;height: min(62vh,650px);min-height:360px;background:white;border:1px solid #dce5e9;border-radius:12px;touch-action:none;box-shadow:0 2px 12px #183b4a0c}.hmrs-classroom-foot,.hmrs-classroom-panel p,.hmrs-classroom-panel small{font-size:11px;color:#72838c}.hmrs-classroom-panel textarea{width:100%;border:1px solid #dce5e9;border-radius:8px;padding:10px;font:inherit;resize:vertical}.hmrs-classroom-timer,.hmrs-classroom-calculator{display:grid;gap:10px;padding:12px;border:1px solid #e1e9ed;border-radius:10px}.hmrs-classroom-timer strong,.hmrs-classroom-calculator strong{font-size:20px;font-variant-numeric:tabular-nums}.hmrs-classroom-panel{display:grid;gap:12px;background:white;border:1px solid #e1e9ed;border-radius:13px;padding:18px}.hmrs-classroom-panel h3{display:flex;align-items:center;gap:8px;margin:0;font-size:16px}.hmrs-classroom-letters{display:flex;flex-wrap:wrap;gap:5px}.hmrs-classroom-letters button{min-width:38px}.hmrs-scientific-display{display:grid;gap:6px;padding:12px;background:#f5f8fa;border:1px solid #dce6e9;border-radius:10px}.hmrs-scientific-display input{width:100%;font-size:19px!important;font-family:monospace}.hmrs-scientific-display strong{min-height:26px;text-align:right;font-size:18px;overflow-wrap:anywhere}.hmrs-scientific-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.hmrs-fx991-keys{display:grid;gap:4px;max-width:760px;margin:0 auto;width:100%}.hmrs-fx991-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,58px),1fr));gap:4px}.hmrs-fx991-row button{min-height:34px;padding:5px 2px;font-size:12px;font-weight:800;background:#f7f9fa;color:#253e4c;box-shadow:0 2px 0 #d4dde1}.hmrs-fx991-row button.fx-function{background:#eaf1f5;color:#31566c}.hmrs-fx991-row button.fx-special{background:#dce8ee;color:#18394a}.hmrs-board-math-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.hmrs-calc-mode-menu{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:7px;padding:10px;background:#f5f8fa;border:1px solid #dce6e9;border-radius:9px}.hmrs-calc-mode-menu b{grid-column:1/-1}.hmrs-board-math{border:2px solid #b9d8d4}.hmrs-board-math>p{margin:0}.hmrs-compass-modes{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:12px;color:#647780}.hmrs-geometry-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,108px),1fr));gap:5px}.hmrs-geometry-grid button{min-height:34px;padding:6px 7px;font-size:11px}.hmrs-classroom-notice{background:#f1f8f6;padding:9px;border-radius:8px;color:#17685f!important}@media(max-width:600px){.hmrs-fx991-row{gap:3px}.hmrs-fx991-row button{min-height:32px;font-size:10px;padding:4px 1px}.hmrs-classroom-head{align-items:flex-start;flex-direction:column}.hmrs-classroom-canvas{height:52vh;min-height:300px}.hmrs-classroom-toolbar button{padding:8px;font-size:11px}}`}</style>
 </div>;
}
