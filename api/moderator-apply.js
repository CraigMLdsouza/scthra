import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
const clean=(s,n)=>String(s||"").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,n);
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const allowed=["AI","TECH","SCIENCE","BUSINESS","COSMOS","EARTH","ART","HISTORY","CULTURE","ARCHIVE","BOOKS","WRITING","FACT_CHECKING"];
async function sendOwnerEmail(app){
 if(!process.env.RESEND_API_KEY||!process.env.RESEND_FROM_EMAIL)return false;
 const html="<h2>New SCTHRA moderator application</h2><p><b>Applicant:</b> "+escape(app.display_name)+" (@"+escape(app.username||"not set")+")</p><p><b>Email:</b> "+escape(app.email)+"</p><p><b>Expertise:</b> "+escape(app.expertise.join(", "))+"</p><p><b>Availability:</b> "+escape(app.availability)+"</p><h3>Motivation</h3><p>"+escape(app.motivation)+"</p><h3>Experience</h3><p>"+escape(app.experience||"Not provided")+"</p><p><a href='https://scthra.vercel.app/moderator-portal.html'>Open moderator portal</a></p>";
 const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL,to:["dsouzacraigmichael@gmail.com"],subject:"SCTHRA moderator application · "+app.display_name,html})});
 if(!r.ok)throw new Error("Resend returned "+r.status);return true;
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});
 try{
 const user=await requireUser(req);if(!user)return authRequired(res);const sql=neon(process.env.DATABASE_URL),b=req.body||{};
 const motivation=clean(b.motivation,1600),experience=clean(b.experience,1600),availability=String(b.availability||"flexible"),expertise=Array.isArray(b.expertise)?[...new Set(b.expertise.filter(x=>allowed.includes(x)))].slice(0,8):[];
 if(motivation.length<100)return res.status(400).json({error:"Please explain your motivation in at least 100 characters"});
 if(!["flexible","1-3h","3-6h","6-10h","10h-plus"].includes(availability))return res.status(400).json({error:"Choose an availability range"});
 await sql`INSERT INTO profiles(player_id,display_name) VALUES(${user.id},${"Explorer "+user.id.slice(0,4).toUpperCase()}) ON CONFLICT(player_id) DO NOTHING`;
 const p=await sql`SELECT display_name,username FROM profiles WHERE player_id=${user.id} LIMIT 1`;
 const row=await sql`INSERT INTO moderator_applications(user_id,email,motivation,experience,expertise,availability,status,updated_at) VALUES(${user.id},${user.email||""},${motivation},${experience},${expertise},${availability},'pending',NOW()) ON CONFLICT(user_id) DO UPDATE SET email=EXCLUDED.email,motivation=EXCLUDED.motivation,experience=EXCLUDED.experience,expertise=EXCLUDED.expertise,availability=EXCLUDED.availability,status=CASE WHEN moderator_applications.status IN ('approved','declined') THEN moderator_applications.status ELSE 'pending' END,updated_at=NOW() RETURNING id,status,created_at`;
 let emailSent=false;try{emailSent=await sendOwnerEmail({...row[0],...p[0],email:user.email||"",motivation,experience,expertise,availability})}catch(e){console.error("moderator application email failed",e.message)}
 return res.status(201).json({application:row[0],emailSent,emailNotice:emailSent?null:"Application saved. Owner email notifications will activate once the transactional email settings are configured; the application is available in the owner portal."});
 }catch(e){console.error("moderator application",e);return res.status(503).json({error:"Could not save the application"});
 }
}