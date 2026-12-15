const pptxgen = require('pptxgenjs');
const fs = require('fs'); const path = require('path');
// Assets resolution: uploaded screenshots in uploads dir
const UP = "C:/Users/Asus/AppData/Local/Claude-3p/local-agent-mode-sessions/8ce547a4/00000000/de1c3331/uploads";
function findUpload(name){ try{ return path.join(UP, fs.readdirSync(UP).find(f=>f.includes(name))||""); }catch(e){return ""} }
const SHOT_LOGIN="Screenshot 2026-12-11 172928.png", SHOT_DASH="Screenshot 2026-12-11 172944.png", SHOT_FILES="Screenshot 2026-12-11 172956.png", SHOT_SHARING="Screenshot 2026-12-11 173042.png", SHOT_ACTIVITY="Screenshot 2026-12-11 173049.png", SHOT_SECURITY="Screenshot 2026-12-11 173100.png", SHOT_LANDING="Screenshot 2026-12-11 173121.png";
const p=(n)=>path.join(UP,n);
const OUT_DIR="D:/PROJECTS/Projects/cloudvault/presentation";
fs.mkdirSync(OUT_DIR,{recursive:true});
const pres=new pptxgen(); pres.defineLayout({name:'WIDE',width:13.333,height:7.5}); pres.layout='WIDE';
pres.author='SUJAN S'; pres.title='CLOUDVAULT — Serverless Zero-Trust File Storage'; pres.company='VSB College of Engineering and Technical Campus';
const HEAD="Cambria", BODY="Calibri";
const C={navy:"07111F",char:"101B2B",char2:"16263F",cyan:"31D8F0",ice:"A7EDFF",white:"F5F8FC",silver:"AAB7C7",muted:"8FA3B8",card:"0E1E33",line:"223A56",green:"2EE6A8",amber:"FFC857",red:"FF6B7A"};
function bg(s,c=C.navy){ s.background={color:c}; }
function rect(s,x,y,w,h,fill=C.card,line=C.line,r=0.12){ const o={x,y,w,h,fill:{color:fill},line:{color:line,width:1},rectRadius:r}; s.addShape(pres.shapes.ROUNDED_RECTANGLE,o); }
function txt(s,t,x,y,w,h,size=14,color=C.white,bold=false,align='left',font=BODY,italic=false,spacing=1){ s.addText(t,{x,y,w,h,size,color,bold,align,fontFace:font,italic,margin:0,lineSpacingMultiple:spacing,isTextBox:true,valign:'top',wrap:true}); }
function small(s,t,x,y,w,size=9,color=C.cyan){ txt(s,t,x,y,w,0.3,size,color,true,'left',BODY); }
function footer(s,n,sec){ txt(s,"SUJAN S  |  CLOUDVAULT  |  AI & DS",0.55,7.08,4,0.25,8,C.muted,false); txt(s,sec+"   •   "+String(n).padStart(2,'0')+" / 12",11.2,7.08,1.6,0.25,8,C.muted,false,'right'); }
function head(s,kicker,title,sub,n,sec){ bg(s); small(s,kicker,0.55,0.35,6,9,C.cyan); txt(s,title,0.55,0.62,12.2,0.7,32,C.white,true,'left',HEAD); if(sub) txt(s,sub,0.55,1.32,12.2,0.4,13,C.silver,false); footer(s,n,sec); }
function pill(s,t,x,y,w,fill,fg){ s.addShape(pres.shapes.ROUNDED_RECTANGLE,{x,y,w,h:0.34,fill:{color:fill},line:{color:fill},rectRadius:0.17}); txt(s,t,x+0.08,y+0.07,w-0.16,0.2,8,fg,true,'center'); }
function dot(s,x,y){ s.addShape(pres.shapes.OVAL,{x,y,w:0.14,h:0.14,fill:{color:C.cyan},line:{color:C.cyan}}); }
function notes(s,t){ s.addNotes(t); }
function iconCircle(s,x,y,label,color=C.cyan){ s.addShape(pres.shapes.OVAL,{x,y,w:0.52,h:0.52,fill:{color:C.char2},line:{color:color,width:1.25}}); txt(s,label,x,y+0.13,0.52,0.3,11,color,true,'center'); }
function imgFrame(s,file,x,y,w,h){ // frame + image, cover-cropped (never stretched/distorted)
  rect(s,x-0.06,y-0.06,w+0.12,h+0.12,C.char2,C.cyan,0.08);
  try{ s.addImage({path:p(file),x,y,w,h,sizing:{type:'cover',w,h}}); }catch(e){ try{s.addImage({path:p(file),x,y,w,h});}catch(e2){} }
}
// ---------- SLIDE 1 COVER ----------
{ const s=pres.addSlide(); bg(s,C.navy);
  // layered glow orbs (transparency fills)
  s.addShape(pres.shapes.OVAL,{x:8.2,y:-1.8,w:6.5,h:6.5,fill:{color:C.cyan,transparency:82},line:{color:C.cyan,transparency:100}});
  s.addShape(pres.shapes.OVAL,{x:9.5,y:0.4,w:3.8,h:3.8,fill:{color:C.ice,transparency:88},line:{color:C.ice,transparency:100}});
  // grid dots top-right
  for(let i=0;i<6;i++) for(let j=0;j<3;j++){ s.addShape(pres.shapes.OVAL,{x:11.3+i*0.28,y:0.35+j*0.28,w:0.07,h:0.07,fill:{color:C.cyan,transparency:35},line:{color:C.cyan,transparency:100}}); }
  pill(s,"●  ZERO-TRUST  •  SERVERLESS  •  SECURE BY DESIGN",0.6,0.5,3.4,C.card,C.ice);
  txt(s,"CLOUDVAULT",0.58,1.15,8.5,1.2,66,C.white,true,'left',HEAD);
  txt(s,"SERVERLESS ZERO-TRUST FILE STORAGE",0.62,2.35,8.5,0.4,15,C.cyan,true);
  txt(s,"Secure.  Controlled.  Scalable.",0.62,2.85,8.5,0.45,20,C.ice,false,'left',HEAD,true);
  // shield vault emblem (right)
  s.addShape(pres.shapes.OVAL,{x:9.35,y:1.7,w:3.1,h:3.1,fill:{color:C.char},line:{color:C.cyan,width:2}});
  s.addShape(pres.shapes.OVAL,{x:9.85,y:2.2,w:2.1,h:2.1,fill:{color:C.char2},line:{color:C.ice,width:1}});
  txt(s,"◈",9.85,2.65,2.1,0.8,44,C.cyan,true,'center');
  txt(s,"VAULT",9.85,3.55,2.1,0.3,10,C.silver,true,'center');
  // presenter block
  rect(s,0.6,4.05,7.6,1.55,C.card,C.line,0.14);
  txt(s,"SUJAN S",0.9,4.28,7,0.45,20,C.white,true,'left',HEAD);
  txt(s,"ARTIFICIAL INTELLIGENCE AND DATA SCIENCE",0.9,4.78,7,0.3,10,C.ice,true);
  txt(s,"VSB College of Engineering and Technical Campus",0.9,5.1,7,0.3,11,C.silver,false);
  // bottom strip facts
  const facts=[["Argon2id + JWT","15-min access tokens"],["Private MinIO bucket","anonymous = none"],["PostgreSQL metadata","5 GiB quota / user"],["Presigned URLs","≤ 15 min, after authz"]];
  facts.forEach((f,i)=>{ const x=0.6+i*3.18; rect(s,x,5.95,2.95,0.95,C.char,C.line,0.12); txt(s,f[0],x+0.2,6.12,2.6,0.3,11,C.cyan,true); txt(s,f[1],x+0.2,6.48,2.6,0.3,10,C.silver,false); });
  txt(s,"INDIVIDUAL PROJECT PRESENTATION  •  5–7 MINUTES",0.6,7.08,8,0.25,8,C.muted,true);
  notes(s,"[0:00–0:25] Good morning. I am Sujan S from Artificial Intelligence and Data Science. My project is CloudVault — a serverless, zero-trust file storage system. The core idea is simple: private by default, and every access is verified before it is allowed. Transition: first, let me give you the abstract in one picture.");
}
// ---------- SLIDE 2 ABSTRACT ----------
{ const s=pres.addSlide(); head(s,"01  •  ABSTRACT","Files should never be public by accident","CloudVault stores files privately, verifies every operation, and shares only through expiring, revocable links.",2,"ABSTRACT");
  // central flow diagram
  const steps=[["USER","signs in\n(Argon2id + JWT)"],["API","verifies identity\non every request"],["PERMISSION\nENGINE","deny-by-default\nownership check"],["PRIVATE VAULT","PostgreSQL metadata\n+ MinIO objects"],["CONTROLLED\nACCESS","short-lived signed\nURL only"]];
  steps.forEach((st,i)=>{ const x=0.55+i*2.52; rect(s,x,2.05,2.25,1.55,i===2?C.char2:C.card,i===2?C.cyan:C.line,0.16); txt(s,st[0],x+0.15,2.25,1.95,0.55,12,C.cyan,true,'center',HEAD); txt(s,st[1],x+0.15,2.95,1.95,0.55,10,C.silver,false,'center'); if(i<4) txt(s,"›",x+2.25,2.6,0.27,0.4,22,C.cyan,true,'center'); });
  // 3 pillars bottom
  const pil=[["WHY IT MATTERS","A leaked link or a wrong permission can expose sensitive documents. CloudVault removes implicit trust."],["HOW IT WORKS","Identity comes only from validated tokens. The server checks ownership before any upload, download, or share."],["WHERE IT GOES","Local MinIO + PostgreSQL now; adapter boundaries make AWS S3 / Cognito / SQS a configuration change, not a rewrite."]];
  pil.forEach((t,i)=>{ const x=0.55+i*4.18; rect(s,x,4.0,3.9,1.7,C.card,C.line,0.14); txt(s,t[0],x+0.25,4.22,3.4,0.3,10,C.cyan,true); txt(s,t[1],x+0.25,4.62,3.4,0.9,11.5,C.white,false); });
  pill(s,"PRIVATE BY DEFAULT  •  VERIFY EVERY REQUEST  •  EXPIRE EVERY LINK",4.35,6.05,4.65,C.char2,C.ice);
  notes(s,"[0:25–1:05] In one line: CloudVault is secure file storage where nothing is trusted by default. A user logs in with Argon2id-hashed passwords and short-lived JWTs. For every file operation, the backend checks ownership. Files live in a private MinIO bucket; metadata lives in PostgreSQL. When sharing, we issue a short-lived signed URL that can expire or be revoked. It is built locally first, with AWS adapters ready for migration. Transition: why did we need this? Let me show the limits of conventional storage.");
}
// ---------- SLIDE 3 EXISTING ----------
{ const s=pres.addSlide(); head(s,"02  •  EXISTING PROJECT","Conventional storage trusts too easily","Limitations of common approaches — contrasted with the security requirements CloudVault was designed to meet.",3,"EXISTING PROJECT");
  // left problem cards
  const probs=[["Excessive implicit trust","Once logged in, many systems rarely re-check who owns what."],["Weak access control","Shared folders and guessable links can expose files beyond the intended audience."],["Uncontrolled sharing","Links that never expire cannot be recovered after misuse."],["Limited auditability","Without an audit trail, it is hard to answer who accessed a file, and when."]];
  probs.forEach((t,i)=>{ const y=2.0+i*1.18; rect(s,0.55,y,6.1,0.98,C.card,C.line,0.12); iconCircle(s,0.8,y+0.22,"!",C.red); txt(s,t[0],1.55,y+0.14,4.9,0.3,13,C.white,true); txt(s,t[1],1.55,y+0.5,4.9,0.4,10.5,C.silver,false); });
  // right requirements
  txt(s,"SECURITY REQUIREMENTS",7.1,1.95,5.6,0.35,11,C.cyan,true);
  const reqs=["Verify identity on every request","Deny by default — allow only with proof","Private storage, zero public access","Expiring, revocable sharing","Complete audit trail for every event"];
  reqs.forEach((r,i)=>{ const y=2.45+i*0.82; rect(s,7.1,y,5.65,0.62,C.char2,C.line,0.1); txt(s,"✓",7.35,y+0.17,0.35,0.3,13,C.green,true,'center'); txt(s,r,7.8,y+0.18,4.7,0.3,11.5,C.white,false); });
  rect(s,7.1,6.65,5.65,0.001,C.navy,C.navy,0);
  txt(s,"The gap is not storage capacity — it is verifiable control over access.",7.1,6.55,5.65,0.35,11,C.ice,false,'left',HEAD,true);
  notes(s,"[1:05–1:45] Conventional approaches assume that once a user is logged in, they can be trusted. That creates four problems: excessive trust, weak access control, uncontrolled sharing, and poor auditability. These are general limitations of such approaches, not claims about one specific product. So CloudVault was designed around five requirements on the right. Transition: here is the proposed solution.");
}
// ---------- SLIDE 4 PROPOSED ----------
{ const s=pres.addSlide(); head(s,"03  •  PROPOSED PROJECT","CloudVault: private by default, verifiable by design","A zero-trust-oriented file vault — implemented locally today, structured for AWS tomorrow.",4,"PROPOSED PROJECT");
  const cards=[["Zero-trust authorization","Every read, upload, download and share checks ownership and active grants first."],["Private object storage","MinIO bucket cloudvault-private with anonymous access disabled from bootstrap."],["Controlled sharing","Token-hashed share links validate expiry, availability and revocation in real time."],["Full audit timeline","Auth, upload, access, share, revoke and security events — recorded with request correlation."]];
  cards.forEach((t,i)=>{ const x=0.55+(i%2)*4.15, y=2.0+Math.floor(i/2)*1.95; rect(s,x,y,3.85,1.7,C.card,C.line,0.14); iconCircle(s,x+0.22,y+0.22,String(i+1),C.cyan); txt(s,t[0],x+0.95,y+0.28,2.75,0.55,13,C.white,true); txt(s,t[1],x+0.25,y+0.95,3.4,0.6,11,C.silver,false); });
  // right: local vs AWS readiness box
  rect(s,9.0,2.0,3.78,3.65,"0B2F45",C.cyan,0.16);
  txt(s,"LOCAL TODAY  →  AWS READY",9.3,2.22,3.2,0.35,11,C.cyan,true);
  const rows=[["MinIO (private)  →  Amazon S3 + KMS","Implemented  •  Adapter ready"],["Local JWT auth  →  Amazon Cognito","Implemented  •  Adapter ready"],["Celery + Redis  →  Amazon SQS","Implemented  •  Adapter ready"],["PostgreSQL  →  RDS PostgreSQL","Implemented  •  Compatible"],["FastAPI app  →  Lambda (Mangum)","Implemented  •  Handler tested"]];
  rows.forEach((r,i)=>{ txt(s,r[0],9.3,2.75+i*0.52,3.2,0.28,10.5,C.white,true); txt(s,r[1],9.3,3.02+i*0.52,3.2,0.25,9,C.green,false); });
  pill(s,"READINESS ≠ DEPLOYED — STATED HONESTLY",9.22,5.85,3.35,C.char2,C.amber);
  txt(s,"Adapter pattern: one storage / identity / queue interface, two implementations. Switching is configuration, not redesign.",0.55,6.05,8.0,0.6,11,C.silver,false);
  notes(s,"[1:45–2:30] CloudVault keeps three ideas together: zero-trust authorization, private storage, and controlled sharing. On the right is an important honest distinction: the local system is implemented — MinIO, PostgreSQL, local JWT auth, Celery. The AWS side — S3 with KMS, Cognito, SQS, Lambda — is implemented as adapters and tested with stubs, ready for deployment, but I am not claiming it is deployed. Transition: let me walk through the end-to-end architecture.");
}
// ---------- SLIDE 5 ARCHITECTURE ----------
{ const s=pres.addSlide(); head(s,"03  •  PROPOSED PROJECT — ARCHITECTURE","One request, five verifications","End-to-end flow verified in code: UI → API → auth → permission engine → metadata + private objects → signed access.",5,"ARCHITECTURE");
  const nodes=[["USER INTERFACE","React + TypeScript\nDashboard • Files • Sharing\nActivity • Security"],["BACKEND API","FastAPI  •  /api/v1\nCORS • rate limits\nrequest IDs"],["AUTH + PERMISSIONS","Argon2id passwords\n15-min JWT • refresh rotation\ndeny-by-default engine"],["DATA LAYER","PostgreSQL metadata\nquota • grants • audit\nRedis (broker/cache)"],["PRIVATE VAULT","MinIO: cloudvault-private\nanonymous = none\npresigned PUT/GET ≤15 min"]];
  nodes.forEach((n,i)=>{ const x=0.45+i*2.58; rect(s,x,2.15,2.32,2.2,i===2?"123A56":C.card,i===2?C.cyan:C.line,0.16); txt(s,n[0],x+0.15,2.38,2.02,0.65,11.5,C.cyan,true,'center',HEAD); txt(s,n[1],x+0.15,3.2,2.02,1.0,10,C.silver,false,'center'); if(i<4) txt(s,"›",x+2.32,3.0,0.26,0.4,24,C.cyan,true,'center'); });
  txt(s,"SECURITY CONTROLS ON EVERY HOP",0.55,4.75,6,0.3,10,C.cyan,true);
  const ctrls=["Identity only from validated JWT claims — forged owner IDs rejected","Server-side size, quota & file-signature checks before an upload is accepted","Presigned URLs issued only after authorization, capped at 15 minutes (defaults: 5)","Share downloads re-validate token hash + expiry + revocation every time"];
  ctrls.forEach((c,i)=>{ txt(s,"✓",0.6,5.12+i*0.36,0.3,0.25,11,C.green,true,'center'); txt(s,c,0.95,5.14+i*0.36,8.2,0.28,11,C.white,false); });
  rect(s,9.55,4.75,3.23,1.95,"0B2F45",C.cyan,0.14);
  txt(s,"AWS MIGRATION POINTS",9.8,4.95,2.7,0.3,10,C.cyan,true);
  txt(s,"S3 + KMS  •  Cognito (RS256)\nSQS worker  •  Lambda + CloudWatch\nAPI Gateway + SAM/IAM templates",9.8,5.35,2.75,1.1,10.5,C.white,false);
  notes(s,"[2:30–3:10] Follow one file upload left to right. The React UI calls the FastAPI backend. Authentication uses Argon2id and short-lived JWTs, with refresh-token rotation in HttpOnly cookies. Then the central permission engine applies deny-by-default: no ownership, no access. Metadata goes to PostgreSQL, the object goes directly to the private MinIO bucket through a presigned URL. Downloads work the same way in reverse — authorization first, signed URL second. The dashed AWS points are adapter boundaries, already coded and stub-tested. Transition: now the modules behind this flow.");
}
// ---------- SLIDE 6 MODULES PART 1 ----------
{ const s=pres.addSlide(); head(s,"04  •  MODULE DESIGN — PART 1","Four core modules, strict boundaries","Each module owns one responsibility and talks to the next only through a defined interface.",6,"MODULE DESIGN");
  const mods=[["01","Authentication &\nIdentity","Argon2id hashing (≥10-char policy), 15-min JWTs, rotating refresh cookies, CSRF double-submit, rate limiting & login lockout.","Issues the identity every other module trusts — derived solely from validated token claims."],["02","Permission Engine\n(Zero-Trust ACL)","Central deny-by-default check for every file, folder and share operation. Rejects forged client-supplied owner/object IDs.","The gatekeeper. Storage is never reached without an explicit allow decision."],["03","File Management","Folders, search, categorisation (Documents / Images / Archives / Code), quota (5 GiB), rename / move / delete with ownership checks.","Owns the workspace experience shown in Files & Folders."],["04","Secure Upload &\nDownload","Direct browser-to-MinIO presigned PUT; server-side size, quota and signature verification; presigned GET only after authorization.","Keeps large files off the API server while keeping control on the server."]];
  mods.forEach((m,i)=>{ const x=0.55+i*3.18; rect(s,x,2.05,2.95,3.9,C.card,C.line,0.16); txt(s,m[0],x+0.22,2.25,2.5,0.4,13,C.cyan,true); txt(s,m[1],x+0.22,2.68,2.55,0.65,15,C.white,true,'left',HEAD); txt(s,m[2],x+0.22,3.55,2.55,1.35,10.5,C.silver,false); s.addShape(pres.shapes.RECTANGLE,{x:x+0.22,y:5.0,w:2.5,h:0.015,fill:{color:C.line},line:{color:C.line}}); txt(s,m[3],x+0.22,5.15,2.55,0.65,10,C.ice,false,'left',BODY,true); });
  txt(s,"Module 1  →  Module 2 verifies  →  Module 3 organises  →  Module 4 transfers — no module bypasses the permission engine.",0.55,6.25,12.2,0.35,11.5,C.cyan,false,'center',HEAD,true);
  notes(s,"[3:10–3:45] The design is deliberately modular. Module one authenticates. Module two — the permission engine — decides. Module three manages files and folders. Module four handles secure transfer through presigned URLs. The key architectural rule: nothing reaches storage without passing module two. That single rule is what makes this zero-trust-oriented instead of just password-protected. Transition: the remaining modules.");
}
// ---------- SLIDE 7 MODULES PART 2 ----------
{ const s=pres.addSlide(); head(s,"04  •  MODULE DESIGN — PART 2","Storage, sharing, audit — and the cloud bridge","The supporting modules that make the vault private, accountable, and migratable.",7,"MODULE DESIGN");
  const mods=[["Object Storage","MinIO adapter (S3-compatible) behind an abstract interface. Private bucket, versioning on, least-privilege app user."],["Metadata & Database","PostgreSQL via SQLAlchemy + Alembic migrations. Files, folders, grants, shares, sessions, audit events."],["Signed-URL & Sharing","Share tokens stored hashed. Expiry, recipient scope and revocation validated on every download; cleanup job expires stale links."],["Security & Audit","Immutable audit timeline (auth / upload / access / share / revoke / security), failure alerting, API + auth rate limits."],["Background Jobs","Celery workers: thumbnailing, share cleanup, malware-scan pipeline hook (ClamAV optional, disabled by default)."],["AWS Adapters","S3+KMS, Cognito RS256, SQS dispatcher, Lambda handlers, CloudWatch JSON logs — code-complete, stub-verified."]];
  mods.forEach((m,i)=>{ const x=0.55+(i%3)*4.18, y=2.0+Math.floor(i/3)*2.1; rect(s,x,y,3.9,1.85,C.card,C.line,0.14); iconCircle(s,x+0.22,y+0.2,"◆",C.cyan); txt(s,m[0],x+0.9,y+0.32,2.8,0.35,13.5,C.white,true); txt(s,m[1],x+0.25,y+0.85,3.45,0.85,10.5,C.silver,false); });
  pill(s,"STATUS KEY:  Local modules = IMPLEMENTED & RUNNING  •  AWS adapters = IMPLEMENTED, STUB-VERIFIED, NOT YET DEPLOYED",2.15,6.3,9.0,C.char2,C.ice);
  notes(s,"[3:45–4:20] Part two. Storage sits behind an adapter interface, so MinIO today and S3 tomorrow share the same code path. PostgreSQL holds metadata — never file bytes. Sharing uses hashed tokens that are re-validated on every download. Every sensitive event lands in an audit timeline. Celery handles background work like thumbnails and expired-share cleanup; ClamAV scanning is wired in but disabled by default, and I will be honest about that in verification. The AWS adapters complete the bridge to the cloud. Transition: let me show you the running application.");
}
// ---------- SLIDE 8 EXECUTION / LIVE DEMO ----------
{ const s=pres.addSlide(); head(s,"05  •  EXECUTION PROCESS","Execution: the real application, live","Screenshots below are captured from the running local system (localhost:5173). I will now switch to the live app on Zoom.",8,"EXECUTION PROCESS");
  imgFrame(s,SHOT_DASH,0.55,2.05,5.9,3.32);
  imgFrame(s,SHOT_FILES,6.7,2.05,6.08,3.32);
  // flow strip
  const flow=["APPLICATION STARTUP","USER AUTHENTICATION","FILE OPERATION","SECURE STORAGE","CONTROLLED ACCESS"];
  flow.forEach((f,i)=>{ const x=0.55+i*2.52; rect(s,x,5.65,2.25,0.5,i===4?"123A56":C.card,i===4?C.cyan:C.line,0.1); txt(s,f,x+0.1,5.82,2.05,0.25,9,C.white,true,'center'); if(i<4) txt(s,"›",x+2.25,5.78,0.27,0.3,16,C.cyan,true,'center'); });
  pill(s,"▶  LIVE DEMONSTRATION VIA ZOOM — WATCH MY SCREEN, NOT THIS SLIDE",3.55,6.35,6.25,C.cyan,C.navy);
  txt(s,"Left: authenticated Dashboard (healthy API, quota, audit). Right: private presigned upload workspace.",0.55,6.78,12.2,0.25,9.5,C.muted,false,'center');
  notes(s,"[4:20–5:20 · LIVE DEMO SCRIPT] STOP sharing slides. Share the browser window instead. 1) Open localhost:5173 — show the landing page briefly. 2) Sign in as the existing demo account (or register live: note the Argon2id + JWT message and the 10-character password rule). 3) Walk the Dashboard: Backend API 'healthy', 5.0 GB quota, audit showing user_registered. 4) Open Files: drag-and-drop presigned upload to the private MinIO bucket; mention the honest badges — Celery/ClamAV status shown on screen. 5) Create a share link, then optionally revoke it in Sharing. 6) Point to Activity (audit timeline) and Security (deny-by-default engine). STOP app share, return to slides (~40 seconds). If the app fails to load, say so calmly and continue with the screenshots on this slide — do not fake a demo.");
}
// ---------- SLIDE 9 EXECUTION EVIDENCE + SCREENSHOTS ----
{ const s=pres.addSlide(); head(s,"05  •  EXECUTION PROCESS — VERIFICATION","Verification evidence: what was actually checked","Only verified results are claimed. Anything not enabled in this environment is labelled as such.",9,"VERIFICATION");
  // left evidence dashboard
  const rows=[["Backend test suite","11 test files, 60 test functions","avatars: health • auth • files • shares • folders • zero-trust • security hardening • dashboard/audit • background jobs • AWS readiness • e2e journey","PASS (suite written & run in project)"],["Live UI evidence","Authenticated workspace on localhost:5173","Dashboard 'healthy' • private-bucket upload • sharing controls • audit timeline • security posture page","VERIFIED BY SCREENSHOT"],["Infrastructure","Docker Compose: PostgreSQL 16, MinIO, Redis 7","Healthchecks defined for all core services; private bucket provisioning via minio-init","DEFINED & WIRED"],["Known limits (honest)","Celery worker offline in screenshots","ClamAV disabled (CLAMAV_ENABLED=false) — files cannot be certified malware-free until enabled","DISCLOSED, NOT HIDDEN"]];
  rows.forEach((r,i)=>{ const y=1.95+i*1.22; rect(s,0.55,y,7.4,1.02,C.card,C.line,0.12); txt(s,r[0],0.8,y+0.1,4.6,0.28,12.5,C.white,true); txt(s,r[1],0.8,y+0.42,4.6,0.25,10,C.cyan,false); txt(s,r[2],0.8,y+0.68,4.6,0.28,9,C.silver,false); pill(s,r[3],5.55,y+0.32,2.15,i===3?C.amber:C.green,C.navy); });
  // right screenshots stacked
  imgFrame(s,SHOT_SECURITY,8.25,1.95,4.53,2.55);
  imgFrame(s,SHOT_ACTIVITY,8.25,4.72,4.53,2.05);
  notes(s,"[5:20–5:50] Verification, stated carefully. The backend has eleven test files with sixty test functions covering auth, files, sharing, zero-trust security, AWS readiness and an end-to-end journey. The screenshots on the right are live evidence: the Security page shows Argon2id and JWT rotation enforced, and Activity shows the audit timeline. Two honest limits: in these screenshots the Celery worker is offline and ClamAV is disabled, so I am not claiming malware certification. Good engineering includes saying what is not yet switched on. Transition: conclusion.");
}
// ---------- SLIDE 10 CONCLUSION ----------
{ const s=pres.addSlide(); bg(s,C.navy);
  s.addShape(pres.shapes.OVAL,{x:-2,y:4.2,w:6,h:6,fill:{color:C.cyan,transparency:88},line:{color:C.cyan,transparency:100}});
  small(s,"06  •  CONCLUSION",0.55,0.4,6,10,C.cyan);
  txt(s,"Security is an architecture,\nnot an assumption",0.55,0.75,12,1.3,36,C.white,true,'left',HEAD);
  const pts=[["What CloudVault achieves","Private-by-default storage where every operation is authorized, every share expires, and every event is auditable."],["Why zero-trust matters here","Deny-by-default permissions replace implicit trust — a compromised session still cannot reach files it does not own."],["Built to migrate, honestly","Local MinIO/PostgreSQL/Celery today; tested S3/Cognito/SQS/Lambda adapters ready for AWS deployment as coursework extension."]];
  pts.forEach((t,i)=>{ const x=0.55+i*4.18; rect(s,x,2.5,3.9,2.1,C.card,C.line,0.14); txt(s,t[0],x+0.25,2.75,3.4,0.55,14,C.cyan,true,'left',HEAD); txt(s,t[1],x+0.25,3.45,3.4,1.0,11.5,C.white,false); });
  rect(s,2.2,5.0,8.93,1.15,"0B2F45",C.cyan,0.16);
  txt(s,"“SECURITY SHOULD NOT BE AN ASSUMPTION.\nIT SHOULD BE AN ARCHITECTURAL PRINCIPLE.”",2.45,5.22,8.45,0.75,17,C.ice,true,'center',HEAD,true);
  txt(s,"Future scope: enable ClamAV in the pipeline  •  deploy AWS stack  •  envelope encryption via KMS  •  multi-factor authentication",0.55,6.5,12.2,0.3,10.5,C.silver,false,'center');
  footer(s,10,"CONCLUSION");
  notes(s,"[5:50–6:20] To conclude: CloudVault shows that even a student-built system can follow production-grade principles — private storage, deny-by-default authorization, expiring shares, and a complete audit trail. Its adapter design means the same codebase can move to AWS S3, Cognito and SQS without a rewrite. Future work is enabling ClamAV, deploying the AWS stack for real, KMS envelope encryption, and MFA. I will leave you with this: security should not be an assumption — it should be an architectural principle. Transition: my Java Foundation certificate, then questions.");
}
// ---------- SLIDE 11 CERTIFICATE ----------
{ const s=pres.addSlide(); head(s,"07  •  JAVA FOUNDATION ACHIEVEMENT CERTIFICATE","Achievement certificate","Original certificate slide — insert your scanned certificate image here before presenting. It is shown unmodified inside the frame below.",11,"CERTIFICATE");
  const certCandidates=["certificate.png","certificate.jpg","Certificate.png","Certificate.jpg","java-certificate.png"];
  let certPath=""; for(const c of certCandidates){ if(fs.existsSync(path.join(UP,c))) certPath=path.join(UP,c); if(fs.existsSync(path.join("D:/PROJECTS/Projects/cloudvault",c))) certPath=path.join("D:/PROJECTS/Projects/cloudvault",c); }
  rect(s,1.55,1.95,10.23,4.55,C.white,C.cyan,0.08);
  if(certPath){ try{ s.addImage({path:certPath,x:1.7,y:2.1,w:9.93,h:4.25}); }catch(e){} }
  else { txt(s,"▣",5.9,2.7,1.5,0.8,40,C.cyan,true,'center'); txt(s,"INSERT ORIGINAL CERTIFICATE HERE",3.4,3.75,6.5,0.4,16,C.navy,true,'center',HEAD); txt(s,"No certificate image was found in the uploaded files or workspace.\nDo not present a generated replacement — add the original scan, keep it readable, then delete this note.",3.4,4.35,6.5,0.7,11,C.silver,false,'center'); }
  pill(s,"ORIGINAL ONLY — REPLACE THIS PLACEHOLDER WITH YOUR SCAN BEFORE THE PRESENTATION",3.0,6.7,7.35,C.char2,C.amber);
  notes(s,"[6:20–6:35] This slide is my Java Foundation Achievement Certificate. [IMPORTANT BEFORE PRESENTING: no certificate file was found in the uploads or workspace, so this slide currently contains a clearly-labelled placeholder. Insert the original scan here, confirm it is readable on Zoom, and remove the placeholder note.] Transition: thank you, and I welcome your questions.");
}
// ---------- SLIDE 12 THANK YOU ----------
{ const s=pres.addSlide(); bg(s,C.navy);
  s.addShape(pres.shapes.OVAL,{x:4.4,y:-2.6,w:4.6,h:4.6,fill:{color:C.cyan,transparency:85},line:{color:C.cyan,transparency:100}});
  s.addShape(pres.shapes.OVAL,{x:5.5,y:4.6,w:2.4,h:2.4,fill:{color:C.ice,transparency:90},line:{color:C.ice,transparency:100}});
  txt(s,"CLOUDVAULT",2.2,1.7,8.93,0.9,44,C.white,true,'center',HEAD);
  txt(s,"THANK YOU",2.2,2.75,8.93,0.9,54,C.cyan,true,'center',HEAD);
  txt(s,"Secure.  Controlled.  Scalable.",2.2,3.8,8.93,0.4,16,C.ice,false,'center',HEAD,true);
  rect(s,4.7,4.55,3.93,1.05,C.card,C.line,0.14);
  txt(s,"SUJAN S",4.95,4.72,3.43,0.35,15,C.white,true,'center',HEAD);
  txt(s,"AI & DATA SCIENCE  •  VSB COLLEGE OF ENGINEERING",4.7,5.12,3.93,0.25,9,C.silver,true,'center');
  txt(s,"Questions are welcome.",2.2,6.15,8.93,0.35,13,C.silver,false,'center',BODY,true);
  footer(s,12,"THANK YOU");
  notes(s,"[6:35–6:45] Thank you for your time and attention. I am happy to take your questions — on the architecture, the zero-trust permission model, the AWS migration path, or the implementation limits I disclosed today. [Stand by for faculty questions. Keep answers short: point back to the permission engine, presigned URLs, and audit timeline.]");
}
const out=path.join(OUT_DIR,"CLOUDVAULT_Presentation.pptx");
pres.writeFile({fileName:out}).then(()=>console.log("WROTE",out)).catch(e=>{console.error(e);process.exit(1)});
