import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
const admins=()=>String(process.env.SCTHRA_MODERATOR_EMAILS||"").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean);
const isAdmin=u=>!!u?.email&&admins().includes(u.email.toLowerCase());
const clean=s=>String(s||"").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,1000);
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!["GET","POST"].includes(req.method))return res.status(405).json({error:"Method not allowed"});
 try{
 const user=await requireUser(req);if(!user)return authRequired(res);const sql=neon(process.env.DATABASE_URL),admin=isAdmin(user);
 const mine=await sql`SELECT role,availability,active,max_active_assignments FROM moderators WHERE user_id=${user.id} LIMIT 1`;
 if(!admin&&!mine.length)return res.status(403).json({error:"Moderator portal access is restricted to appointed moderators"});
 if(req.method==="GET"){
  const [applications,moderators,queue]=await Promise.all([
   admin?sql`SELECT a.id,a.user_id,a.email,a.motivation,a.experience,a.expertise,a.availability,a.status,a.admin_note,a.created_at,p.display_name,p.username,p.avatar_url FROM moderator_applications a JOIN profiles p ON p.player_id=a.user_id ORDER BY CASE WHEN a.status='pending' THEN 0 ELSE 1 END,a.created_at DESC LIMIT 100`:Promise.resolve([]),
   admin?sql`SELECT m.user_id,m.role,m.availability,m.active,m.max_active_assignments,m.last_assigned_at,p.display_name,p.username,(SELECT COUNT(*)::int FROM community_cards c WHERE c.assigned_moderator_id=m.user_id AND c.status IN ('pending','under_review')) active_assignments FROM moderators m JOIN profiles p ON p.player_id=m.user_id ORDER BY m.active DESC,m.last_assigned_at NULLS FIRST`:sql`SELECT m.user_id,m.role,m.availability,m.active,m.max_active_assignments,m.last_assigned_at,p.display_name,p.username,(SELECT COUNT(*)::int FROM community_cards c WHERE c.assigned_moderator_id=m.user_id AND c.status IN ('pending','under_review')) active_assignments FROM moderators m JOIN profiles p ON p.player_id=m.user_id WHERE m.user_id=${user.id}`,
   admin?sql`SELECT c.id,c.title,c.category,c.status,c.submitted_at,c.assigned_moderator_id,p.display_name author_name FROM community_cards c JOIN profiles p ON p.player_id=c.author_id WHERE c.status IN ('pending','under_review') ORDER BY c.submitted_at ASC LIMIT 100`:sql`SELECT c.id,c.title,c.category,c.status,c.submitted_at,c.assigned_moderator_id,p.display_name author_name FROM community_cards c JOIN profiles p ON p.player_id=c.author_id WHERE c.assigned_moderator_id=${user.id} AND c.status IN ('pending','under_review') ORDER BY c.submitted_at ASC LIMIT 100`
  ]);
  return res.status(200).json({admin,applications,moderators,queue,me:mine[0]||null});
 }
 if(!admin)return res.status(403).json({error:"Only the SCTHRA owner can appoint moderators or review applications"});
 const b=req.body||{},action=String(b.action||""),target=String(b.userId||"");
 if(action==="application"){
  const appId=String(b.applicationId||""),decision=String(b.decision||""),note=clean(b.note);
  if(!["approved","declined","reviewing"].includes(decision))return res.status(400).json({error:"Invalid application decision"});
  const row=await sql`UPDATE moderator_applications SET status=${decision},admin_note=${note||null},updated_at=NOW() WHERE id=${appId} RETURNING user_id,status`;
  if(!row.length)return res.status(404).json({error:"Application not found"});
  if(decision==="approved"){
   await sql`INSERT INTO moderators(user_id,appointed_by,availability,active) VALUES(${row[0].user_id},${user.id},'available',true) ON CONFLICT(user_id) DO UPDATE SET active=true,availability='available'`;
   await sql`INSERT INTO user_notifications(user_id,kind,title,message,target_url) VALUES(${row[0].user_id},'moderator','You have been appointed','Your SCTHRA moderator application was approved. Welcome to the editorial team.','/moderator-portal.html')`;
  }else if(decision==="declined"){
   await sql`INSERT INTO user_notifications(user_id,kind,title,message,target_url) VALUES(${row[0].user_id},'moderator','Moderator application update',${note||"Thank you for applying. We are unable to appoint you at this time."},'/apply-moderator.html')`;
  }
  return res.status(200).json({application:row[0]});
 }
 if(action==="appoint"){
  if(!target)return res.status(400).json({error:"Choose a user"});
  const role=b.role==="lead"?"lead":"moderator",capacity=Math.max(1,Math.min(30,Number(b.capacity)||5));
  await sql`INSERT INTO moderators(user_id,role,max_active_assignments,appointed_by) VALUES(${target},${role},${capacity},${user.id}) ON CONFLICT(user_id) DO UPDATE SET role=EXCLUDED.role,max_active_assignments=EXCLUDED.max_active_assignments,active=true,availability='available'`;
  await sql`INSERT INTO user_notifications(user_id,kind,title,message,target_url) VALUES(${target},'moderator','You have been appointed','You have been appointed as an SCTHRA moderator. Open your portal to set your availability.','/moderator-portal.html')`;
  return res.status(200).json({appointed:true});
 }
 if(action==="availability"){
  const availability=String(b.availability||"");if(!["available","limited","away","offline"].includes(availability))return res.status(400).json({error:"Invalid availability"});
  await sql`UPDATE moderators SET availability=${availability} WHERE user_id=${target} AND active=true`;return res.status(200).json({availability});
 }
 if(action==="capacity"){
  const capacity=Math.max(1,Math.min(30,Number(b.capacity)||5));await sql`UPDATE moderators SET max_active_assignments=${capacity} WHERE user_id=${target}`;return res.status(200).json({capacity});
 }
 if(action==="reassign"){
  const rows=await sql`SELECT id FROM community_cards WHERE status IN ('pending','under_review') AND assigned_moderator_id IS NULL ORDER BY submitted_at ASC LIMIT 100`;
  let assigned=0;
  for(const row of rows){
   const result=await sql`WITH candidate AS (SELECT m.user_id FROM moderators m WHERE m.active=true AND m.availability IN ('available','limited') AND (SELECT COUNT(*) FROM community_cards c WHERE c.assigned_moderator_id=m.user_id AND c.status IN ('pending','under_review'))<m.max_active_assignments ORDER BY (SELECT COUNT(*) FROM community_cards c WHERE c.assigned_moderator_id=m.user_id AND c.status IN ('pending','under_review')) ASC,m.last_assigned_at NULLS FIRST LIMIT 1 FOR UPDATE SKIP LOCKED), upd AS (UPDATE community_cards SET assigned_moderator_id=(SELECT user_id FROM candidate),assigned_at=NOW(),assignment_state=CASE WHEN EXISTS(SELECT 1 FROM candidate) THEN 'assigned' ELSE 'unassigned' END WHERE id=${row.id} AND assigned_moderator_id IS NULL RETURNING assigned_moderator_id) UPDATE moderators SET last_assigned_at=NOW() WHERE user_id=(SELECT assigned_moderator_id FROM upd) RETURNING user_id`;
   if(result.length)assigned++;
  }
  return res.status(200).json({assigned,checked:rows.length});
 }
 return res.status(400).json({error:"Unknown admin action"});
 }catch(e){console.error("moderator admin",e);return res.status(503).json({error:"Moderator management unavailable"});}
}