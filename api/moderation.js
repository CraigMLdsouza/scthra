import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
const admins=()=>String(process.env.SCTHRA_MODERATOR_EMAILS||"").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean);
const clean=s=>String(s||"").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,1000);
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");
 if(!["GET","POST"].includes(req.method))return res.status(405).json({error:"Method not allowed"});
 try{
 const user=await requireUser(req, res);if(!user)return authRequired(res);const db=neon(process.env.DATABASE_URL);
 const admin=!!user.email&&admins().includes(user.email.toLowerCase());
 const moderator=await db`SELECT role,availability,active FROM moderators WHERE user_id=${user.id} LIMIT 1`;
 if(!admin&&(!moderator.length||!moderator[0].active))return res.status(403).json({error:"This account is not an appointed moderator"});
 if(req.method==="GET"){
  const rows=admin
   ?await db`SELECT c.id,c.author_id,c.title,c.category,c.summary,c.body,c.key_takeaway,c.sources,c.image_url,c.status,c.moderation_flags,c.moderation_note,c.submitted_at,c.published_at,c.assigned_moderator_id,p.display_name author_name,p.username author_username,COUNT(r.id)::int report_count,COALESCE(json_agg(json_build_object('reason',r.reason,'details',r.details,'created_at',r.created_at)) FILTER(WHERE r.id IS NOT NULL AND r.status='pending'),'[]'::json) reports FROM community_cards c JOIN profiles p ON p.player_id=c.author_id LEFT JOIN community_card_reports r ON r.card_id=c.id WHERE c.status IN ('pending','under_review') GROUP BY c.id,p.display_name,p.username ORDER BY CASE WHEN c.status='under_review' THEN 0 ELSE 1 END,c.submitted_at ASC LIMIT 100`
   :await db`SELECT c.id,c.author_id,c.title,c.category,c.summary,c.body,c.key_takeaway,c.sources,c.image_url,c.status,c.moderation_flags,c.moderation_note,c.submitted_at,c.published_at,c.assigned_moderator_id,p.display_name author_name,p.username author_username,COUNT(r.id)::int report_count,COALESCE(json_agg(json_build_object('reason',r.reason,'details',r.details,'created_at',r.created_at)) FILTER(WHERE r.id IS NOT NULL AND r.status='pending'),'[]'::json) reports FROM community_cards c JOIN profiles p ON p.player_id=c.author_id LEFT JOIN community_card_reports r ON r.card_id=c.id WHERE c.status IN ('pending','under_review') AND c.assigned_moderator_id=${user.id} GROUP BY c.id,p.display_name,p.username ORDER BY CASE WHEN c.status='under_review' THEN 0 ELSE 1 END,c.submitted_at ASC LIMIT 100`;
  return res.status(200).json({cards:rows,moderator:true,admin,availability:moderator[0]?.availability||"owner"});
 }
 const b=req.body||{},action=String(b.action||""),cardId=String(b.cardId||""),note=clean(b.note),UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 const states={approve:"approved",reject:"rejected",request_revision:"revision_requested",remove:"removed",restore:"approved",hold:"under_review"};
 if(!UUID.test(cardId)||!Object.hasOwn(states,action))return res.status(400).json({error:"Choose a valid moderation action"});
 if(!admin&&["remove","restore"].includes(action))return res.status(403).json({error:"Only the owner can remove or restore published content"});
 if(["reject","request_revision","remove","hold"].includes(action)&&note.length<8)return res.status(400).json({error:"Add a clear moderation note (at least 8 characters)"});
 const status=states[action];
 const changed=await db`UPDATE community_cards SET status=${status},moderation_note=${note||null},moderator_id=${user.id},assignment_state='accepted',reviewed_at=NOW(),published_at=CASE WHEN ${status}='approved' THEN COALESCE(published_at,NOW()) ELSE NULL END,updated_at=NOW() WHERE id=${cardId} AND (${admin} OR assigned_moderator_id=${user.id}) RETURNING id,author_id,status,title`;
 if(!changed.length)return res.status(404).json({error:"Card not found or not assigned to your queue"});
 await db`INSERT INTO community_moderation_actions(card_id,moderator_id,action,note) VALUES(${cardId},${user.id},${action},${note})`;
 if(["approve","reject","request_revision","remove","restore"].includes(action))await db`UPDATE community_card_reports SET status='resolved' WHERE card_id=${cardId} AND status='pending'`;
 const messages={approved:"Your knowledge card has been approved and is now published.",rejected:note||"Your knowledge card was not approved.",revision_requested:note||"A moderator has requested revisions to your knowledge card.",removed:note||"Your knowledge card was removed after editorial review."};
 await db`INSERT INTO user_notifications(user_id,kind,title,message,target_url) VALUES(${changed[0].author_id},'card_review',${status==='approved'?'Card approved':'Card review update'},${messages[status]||"Your card's review status has changed."},'/contribute.html#submissions')`;
 return res.status(200).json({card:changed[0],message:"Moderation decision saved"});
 }catch(e){console.error("SCTHRA moderation",e);return res.status(503).json({error:"Moderation service unavailable"});}
}