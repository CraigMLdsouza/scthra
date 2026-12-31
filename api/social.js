import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const clean=s=>String(s||"").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,1200);
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!["GET","POST"].includes(req.method))return res.status(405).json({error:"Method not allowed"});
 try{
 const user=await requireUser(req, res);if(!user)return authRequired(res);const sql=neon(process.env.DATABASE_URL);
 await sql`INSERT INTO profiles(player_id,display_name) VALUES(${user.id},${"Explorer "+user.id.slice(0,4).toUpperCase()}) ON CONFLICT(player_id) DO NOTHING`;
 if(req.method==="GET"){
  const id=String(req.query?.cardId||"");if(!UUID.test(id))return res.status(400).json({error:"Invalid card"});
  const published = await sql`SELECT 1 FROM community_cards WHERE id = ${id} AND status = 'approved' LIMIT 1`;
  if (!published.length) return res.status(404).json({error:"Card not found"});
  const [likes,mine,comments]=await Promise.all([
   sql`SELECT COUNT(*)::int total FROM community_card_likes WHERE card_id=${id}`,
   sql`SELECT 1 FROM community_card_likes WHERE card_id=${id} AND user_id=${user.id} LIMIT 1`,
   sql`SELECT c.id,c.body,c.created_at,p.username,p.display_name,p.avatar_url FROM community_card_comments c JOIN profiles p ON p.player_id=c.author_id WHERE c.card_id=${id} AND c.status='visible' ORDER BY c.created_at ASC LIMIT 80`
  ]);
  return res.status(200).json({likes:likes[0]?.total||0,liked:!!mine.length,comments});
 }
 const b=req.body||{},a=String(b.action||""),id=String(b.cardId||"");
 if(a==="follow"||a==="unfollow"){
  const target=String(b.userId||"");if(!UUID.test(target)||target===user.id)return res.status(400).json({error:"Invalid profile"});
  if(a==="follow"){const p=await sql`SELECT is_private FROM profiles WHERE player_id=${target} LIMIT 1`;if(!p.length)return res.status(404).json({error:"Profile not found"});const state=p[0].is_private?'pending':'accepted';await sql`INSERT INTO profile_follows(follower_id,followed_id,status) VALUES(${user.id},${target},${state}) ON CONFLICT(follower_id,followed_id) DO UPDATE SET status=EXCLUDED.status`;return res.status(200).json({following:state==='accepted',requested:state==='pending'})}
  await sql`DELETE FROM profile_follows WHERE follower_id=${user.id} AND followed_id=${target}`;return res.status(200).json({following:false});
 }
 if(a==="accept-follow"){
  const follower=String(b.userId||"");if(!UUID.test(follower))return res.status(400).json({error:"Invalid follower"});
  const row=await sql`UPDATE profile_follows SET status='accepted' WHERE follower_id=${follower} AND followed_id=${user.id} AND status='pending' RETURNING follower_id`;
  if(!row.length)return res.status(404).json({error:"Follow request not found"});
  await sql`INSERT INTO user_notifications(user_id,kind,title,message,target_url) VALUES(${follower},'follow','Follow request accepted','Your request to follow this private profile was accepted.','/profile.html')`;
  return res.status(200).json({accepted:true});
 }
 if(a==="like"||a==="unlike"){
  if(!UUID.test(id))return res.status(400).json({error:"Invalid card"});
  if(a==="like")await sql`INSERT INTO community_card_likes(user_id,card_id) SELECT ${user.id},id FROM community_cards WHERE id=${id} AND status='approved' ON CONFLICT DO NOTHING`;
  else await sql`DELETE FROM community_card_likes WHERE user_id=${user.id} AND card_id=${id}`;
  const n=await sql`SELECT COUNT(*)::int total FROM community_card_likes WHERE card_id=${id}`;return res.status(200).json({liked:a==="like",likes:n[0]?.total||0});
 }
 if(a==="comment"){
  if(!UUID.test(id))return res.status(400).json({error:"Invalid card"});const body=clean(b.body);if(body.length<2)return res.status(400).json({error:"Comment is too short"});
  const card=await sql`SELECT author_id FROM community_cards WHERE id=${id} AND status='approved' LIMIT 1`;if(!card.length)return res.status(404).json({error:"Card not found"});
  const count=await sql`SELECT COUNT(*)::int total FROM community_card_comments WHERE author_id=${user.id} AND created_at>NOW()-INTERVAL '1 hour'`;if(count[0].total>=20)return res.status(429).json({error:"Comment rate limit reached"});
  const row=await sql`INSERT INTO community_card_comments(card_id,author_id,body) VALUES(${id},${user.id},${body}) RETURNING id,body,created_at`;return res.status(201).json({comment:row[0]});
 }
 if(a==="notifications-read"){const nid=String(b.id||"");if(!UUID.test(nid))return res.status(400).json({error:"Invalid notification"});await sql`UPDATE user_notifications SET read_at=NOW() WHERE id=${nid} AND user_id=${user.id}`;return res.status(200).json({read:true})}
 if(a==="availability"){const v=String(b.availability||"");if(!["available","limited","away","offline"].includes(v))return res.status(400).json({error:"Invalid availability"});const row=await sql`UPDATE moderators SET availability=${v} WHERE user_id=${user.id} AND active=true RETURNING availability`;if(!row.length)return res.status(403).json({error:"You are not an appointed moderator"});return res.status(200).json({availability:v})}
 return res.status(400).json({error:"Unknown action"});
 }catch(e){console.error("social api",e);return res.status(503).json({error:"Social service unavailable"})}
}