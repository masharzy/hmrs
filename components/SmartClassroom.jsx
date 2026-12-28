"use client";
import {useEffect,useRef,useState} from "react";
import {Pencil, Eraser, Circle, Triangle, Minus, Undo2, Redo2, Trash2, Type, Volume2, Save, BookOpen, Calculator, Ruler, Square} from "lucide-react";

const formulas=[
 ["(a+b)²","(a + b)² = a² + 2ab + b²"],["(a-b)²","(a - b)² = a² - 2ab + b²"],
 ["a²-b²","a² - b² = (a+b)(a-b)"],["ত্রিভুজের ক্ষেত্রফল","ক্ষেত্রফল = ½ × ভূমি × উচ্চতা"],
 ["বৃত্তের ক্ষেত্রফল","A = πr²"],["বৃত্তের পরিধি","C = 2πr"],["পিথাগোরাস","a² + b² = c²"],["দ্বিঘাত সূত্র","x = (−b ± √(b²−4ac)) / 2a"]
];
const ipa={hello:"həˈloʊ",school:"skuːl",teacher:"ˈtiːtʃər",student:"ˈstuːdənt", mathematics:"ˌmæθəˈmætɪks", book:"bʊk", apple:"ˈæpəl", beautiful:"ˈbjuːtɪfəl", english:"ˈɪŋɡlɪʃ", water:"ˈwɔːtər", good:"ɡʊd", morning:"ˈmɔːrnɪŋ"};
function fitShape(points){
 if(points.length<8)return null;
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),w=maxX-minX,h=maxY-minY;
 if(w<18||h<18)return null;
 const close=Math.hypot(points[0].x-points.at(-1).x,points[0].y-points.at(-1).y)<Math.max(w,h)*.23;
 if(!close)return null;
 const ratio=Math.min(w,h)/Math.max(w,h);
 if(ratio>.72)return {type:"ellipse",x:minX,y:minY,w,h};
 const corners=points.filter((p,i)=>i>0&&i<points.length-1&&Math.hypot(p.x-points[i-1].x,p.y-points[i-1].y)>Math.max(w,h)*.18);
 if(corners.length>=2)return {type:"triangle",x:minX,y:minY,w,h};
 return null;
}
export default function SmartClassroom(){
 const canvasRef=useRef(null),[tool,setTool]=useState("pen"),[color,setColor]=useState("#173b50"),[size,setSize]=useState(3),[strokes,setStrokes]=useState([]),[redo,setRedo]=useState([]),[text,setText]=useState(""),[phonetic,setPhonetic]=useState(""),[notice,setNotice]=useState(""),[mode,setMode]=useState("board");
 const draw=(ctx,list)=>{
  const c=canvasRef.current;if(!c)return;ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
  list.forEach(s=>{ctx.save();ctx.strokeStyle=s.color;ctx.lineWidth=s.size;ctx.lineCap="round";ctx.lineJoin="round";
   if(s.type==="text"){ctx.fillStyle=s.color;ctx.font="24px Arial";ctx.fillText(s.text,s.x,s.y)}
   else if(s.type==="ellipse"){ctx.beginPath();ctx.ellipse(s.x+s.w/2,s.y+s.h/2,s.w/2,s.h/2,0,0,Math.PI*2);ctx.stroke()}
   else if(s.type==="triangle"){ctx.beginPath();ctx.moveTo(s.x+s.w/2,s.y);ctx.lineTo(s.x+s.w,s.y+s.h);ctx.lineTo(s.x,s.y+s.h);ctx.closePath();ctx.stroke()}
   else if(s.type==="square")ctx.strokeRect(s.x,s.y,s.w,s.h);
   else if(s.type==="line"){ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(s.x+s.w,s.y+s.h);ctx.stroke()}
   else if(s.type==="line"){ctx.beginPath();ctx.moveTo(s.points[0].x,s.points[0].y);ctx.lineTo(s.points.at(-1).x,s.points.at(-1).y);ctx.stroke()}
   else if(s.points?.length){ctx.beginPath();ctx.moveTo(s.points[0].x,s.points[0].y);s.points.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.stroke()}
   ctx.restore();
  });
 };
 useEffect(()=>{const c=canvasRef.current;if(!c)return;const resize=()=>{const old=strokes;c.width=c.clientWidth*devicePixelRatio;c.height=c.clientHeight*devicePixelRatio;const ctx=c.getContext("2d");ctx.scale(devicePixelRatio,devicePixelRatio);draw(ctx,old)};resize();const ro=new ResizeObserver(resize);ro.observe(c);return()=>ro.disconnect()},[strokes]);
 const point=e=>{const r=canvasRef.current.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}};
 const start=e=>{if(tool==="text")return; e.currentTarget.setPointerCapture(e.pointerId);const p=point(e);setStrokes(v=>[...v,{type:tool==="eraser"?"eraser":"pen",color:tool==="eraser"?"#ffffff":color,size:tool==="eraser"?size*5:size,points:[p]}]);};
 const move=e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const p=point(e);setStrokes(v=>{const n=[...v],last={...n[n.length-1],points:[...n[n.length-1].points,p]};n[n.length-1]=last;return n})};
 const end=()=>setStrokes(v=>{if(!v.length)return v;const last=v[v.length-1];if(last.type!=="pen")return v;const shape=fitShape(last.points);if(!shape)return v;const next=[...v.slice(0,-1),{...shape,color:last.color,size:last.size}];return next});
 const addText=()=>{if(!text.trim())return;setStrokes(v=>[...v,{type:"text",text:text.trim(),x:35,y:55+v.filter(s=>s.type==="text").length*34,color,size}]);setText("")};
 const addFormula=f=>setStrokes(v=>[...v,{type:"text",text:f,x:35,y:55+v.filter(s=>s.type==="text").length*34,color,size}]);
 const addShape=type=>{const c=canvasRef.current;if(!c)return;const x=c.clientWidth/2-65,y=c.clientHeight/2-65;setStrokes(v=>[...v,{type,x,y,w:130,h:130,color,size}])};
 const speak=t=>{if(typeof window==="undefined"||!("speechSynthesis"in window)){setNotice("এই ব্রাউজারে কণ্ঠে পড়ার সুবিধা নেই।");return}window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang="en-US";window.speechSynthesis.speak(u)};
 const lookup=()=>{const w=phonetic.trim().toLowerCase();setNotice(ipa[w]?"IPA: /"+ipa[w]+"/":"এই শব্দের IPA এখনো স্থানীয় তালিকায় নেই। Speak বাটনে উচ্চারণ শোনা যাবে।")};
 const undo=()=>{if(!strokes.length)return;setRedo(v=>[...v,strokes.at(-1)]);setStrokes(v=>v.slice(0,-1))};
 const redoOne=()=>{if(!redo.length)return;setStrokes(v=>[...v,redo.at(-1)]);setRedo(v=>v.slice(0,-1))};
 const save=()=>{const a=document.createElement("a");a.download="HMRS-classroom-board.png";a.href=canvasRef.current.toDataURL("image/png");a.click();setNotice("বোর্ডের ছবি ডাউনলোডের জন্য প্রস্তুত।")};
 return <div className="hmrs-classroom">
  <header className="hmrs-classroom-head"><div><span>HMRS · DIGITAL LEARNING</span><h2>স্মার্ট ডিজিটাল ক্লাসরুম</h2><p>শিক্ষকের ডিজিটাল পাঠদান বোর্ড</p></div><button onClick={save}><Save size={16}/> বোর্ড সংরক্ষণ</button></header>
  <div className="hmrs-classroom-tabs"><button className={mode==="board"?"active":""} onClick={()=>setMode("board")}><Pencil size={16}/> হোয়াইটবোর্ড</button><button className={mode==="english"?"active":""} onClick={()=>setMode("english")}><BookOpen size={16}/> ইংরেজি শিক্ষা</button><button className={mode==="math"?"active":""} onClick={()=>setMode("math")}><Calculator size={16}/> গণিত টুলস</button></div>
  {mode==="english"&&<section className="hmrs-classroom-panel"><h3>ইংরেজি উচ্চারণ ও Phonetics</h3><p>Letter, word অথবা sentence লিখে উচ্চারণ শুনুন।</p><div className="hmrs-classroom-entry"><input value={phonetic} onChange={e=>setPhonetic(e.target.value)} placeholder="যেমন: Hello / Good morning"/><button onClick={lookup}>IPA দেখুন</button><button onClick={()=>speak(phonetic)}><Volume2 size={16}/> উচ্চারণ শুনুন</button></div>{notice&&<p className="hmrs-classroom-notice">{notice}</p>}<div className="hmrs-classroom-letters">{[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map(l=><button key={l} onClick={()=>{setPhonetic(l);speak(l)}}>{l}</button>)}</div><small>IPA তালিকাটি প্রাথমিক নমুনা; পূর্ণ শব্দভান্ডার ও বাক্যের নির্ভুল phonetic transcription যোগ করতে উচ্চারণ-ডেটাবেস/API সংযুক্ত করতে হবে।</small></section>}
  {mode==="math"&&<section className="hmrs-classroom-panel"><h3><Calculator size={18}/> গণিতের সূত্র শর্টকাট</h3><div className="hmrs-classroom-formulas">{formulas.map(([name,f])=><button key={name} onClick={()=>{addFormula(f);setMode("board")}}><b>{name}</b><span>{f}</span></button>)}</div><p className="hmrs-classroom-notice">সূত্রে ক্লিক করলে হোয়াইটবোর্ডে যুক্ত হবে।</p></section>}
  {mode==="board"&&<><div className="hmrs-classroom-toolbar"><button className={tool==="pen"?"active":""} onClick={()=>setTool("pen")}><Pencil size={16}/> পেন</button><button className={tool==="eraser"?"active":""} onClick={()=>setTool("eraser")}><Eraser size={16}/> রাবার</button><button onClick={()=>addShape("ellipse")}><Circle size={16}/> বৃত্ত</button><button onClick={()=>addShape("triangle")}><Triangle size={16}/> ত্রিভুজ</button><button onClick={()=>addShape("square")}><Square size={16}/> বর্গ</button><button onClick={()=>addShape("line")}><Minus size={16}/> রেখা</button><button onClick={()=>addFormula("∠  π  √  x²")}><Ruler size={16}/> চিহ্ন</button><button onClick={undo}><Undo2 size={16}/> Undo</button><button onClick={redoOne}><Redo2 size={16}/> Redo</button><button onClick={()=>{setStrokes([]);setRedo([])}}><Trash2 size={16}/> পরিষ্কার</button><label>রং <input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label><label>পেন <input type="range" min="1" max="10" value={size} onChange={e=>setSize(+e.target.value)}/></label></div><div className="hmrs-classroom-textentry"><input value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addText()} placeholder="এখানে টাইপ করে বোর্ডে লিখুন"/><button onClick={addText}><Type size={16}/> বোর্ডে লিখুন</button></div><canvas ref={canvasRef} className="hmrs-classroom-canvas" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} aria-label="Touch-enabled whiteboard"/><p className="hmrs-classroom-foot">মোবাইলে আঙুল বা স্টাইলাস দিয়ে লিখুন। বন্ধ আকৃতির বৃত্ত ও ত্রিভুজ আঁকলে বোর্ড স্বয়ংক্রিয়ভাবে সোজা করার চেষ্টা করবে।</p></>}
  {notice&&mode!=="english"&&<p className="hmrs-classroom-notice">{notice}</p>}
  <style jsx>{`
   .hmrs-classroom{display:grid;gap:14px;color:#203a48}.hmrs-classroom-head{display:flex;justify-content:space-between;align-items:center;gap:12px;background:#fff;border:1px solid #e1e9ed;border-radius:13px;padding:18px}.hmrs-classroom-head span{font-size:10px;letter-spacing:1px;color:#0d8075;font-weight:800}.hmrs-classroom-head h2{font-size:22px;margin:3px 0;font-weight:800}.hmrs-classroom-head p{font-size:12px;color:#75858d;margin:0}.hmrs-classroom button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid #dce6e9;background:white;color:#31505b;border-radius:8px;padding:9px 11px;font-size:12px;font-weight:700}.hmrs-classroom button.active{background:#e8f5f1;border-color:#9bd5c7;color:#087468}.hmrs-classroom-tabs,.hmrs-classroom-toolbar{display:flex;gap:7px;flex-wrap:wrap}.hmrs-classroom-toolbar{align-items:center;background:white;border:1px solid #e3eaed;padding:9px;border-radius:10px}.hmrs-classroom-toolbar label{display:flex;align-items:center;gap:5px;font-size:11px;color:#647780}.hmrs-classroom-toolbar input[type=color]{width:30px;height:26px;border:0;padding:0}.hmrs-classroom-toolbar input[type=range]{width:70px}.hmrs-classroom-textentry,.hmrs-classroom-entry{display:flex;gap:8px;flex-wrap:wrap}.hmrs-classroom input:not([type=color]):not([type=range]){flex:1;min-width:180px;border:1px solid #dce5e9;border-radius:8px;padding:10px;font-size:13px}.hmrs-classroom-canvas{width:100%;height: min(62vh,650px);min-height:360px;background:white;border:1px solid #dce5e9;border-radius:12px;touch-action:none;box-shadow:0 2px 12px #183b4a0c}.hmrs-classroom-foot,.hmrs-classroom-panel p,.hmrs-classroom-panel small{font-size:11px;color:#72838c}.hmrs-classroom-panel{display:grid;gap:12px;background:white;border:1px solid #e1e9ed;border-radius:13px;padding:18px}.hmrs-classroom-panel h3{display:flex;align-items:center;gap:8px;margin:0;font-size:16px}.hmrs-classroom-letters{display:flex;flex-wrap:wrap;gap:5px}.hmrs-classroom-letters button{min-width:38px}.hmrs-classroom-formulas{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}.hmrs-classroom-formulas button{display:grid;text-align:left;justify-content:start;gap:5px}.hmrs-classroom-formulas span{font-family:serif;font-size:14px}.hmrs-classroom-notice{background:#f1f8f6;padding:9px;border-radius:8px;color:#17685f!important}@media(max-width:600px){.hmrs-classroom-head{align-items:flex-start;flex-direction:column}.hmrs-classroom-canvas{height:52vh;min-height:300px}.hmrs-classroom-toolbar button{padding:8px;font-size:11px}}`}</style>
 </div>;
}
