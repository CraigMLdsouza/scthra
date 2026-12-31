import { neon } from "@neondatabase/serverless";
import { requireUser, authRequired } from "../lib/auth.js";
const db=()=>neon(process.env.DATABASE_URL);
const clean=(v,n)=>String(v||"").replace(/[<>\u0000-\u001f]/g,"").trim().slice(0,n);
const username=v=>clean(v,24).toLowerCase().replace(/[^a-z0-9_.]/g,"");
const url=v=>{try{const u=new URL(String(v||""));if(u.protocol!=="https:"||u.username||u.password)return null;const h=u.hostname.toLowerCase();if(h==="localhost"||h.endsWith(".local")||/^127\.|^10\.|^192\.168\.|^169\.254\./.test(h)||/^172\.(1[6-9]|2\d|3[01])\./.test(h))return null;return u.href.slice(0,2048)}catch{return null}};
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!["GET","POST"].includes(req.method))return res.status(405).json({error:"Method not allowed"});
 try{
 const user=await requireUser(req, res);if(!user)return authRequired(res);const sql=db();
 await sql`INSERT INTO profiles(player_id,display_name) VALUES(${user.id},${"Explorer "+user.id.slice(0,4).toUpperCase()}) ON CONFLICT(player_id) DO NOTHING`;
 if(req.method==="GET"&&req.query?.username){
  const u=username(req.query.username),p=await sql`SELECT player_id,display_name,username,bio,avatar_url,website_url,is_private,is_verified,created_at FROM profiles WHERE lower(username)=${u} LIMIT 1`;
  if(!p.length)return res.status(404).json({error:"Profile not found"});
  const f=await sql`SELECT status FROM profile_follows WHERE follower_id=${user.id} AND followed_id=${p[0].player_id} LIMIT 1`;
  const following=f[0]?.status==="accepted",requested=f[0]?.status==="pending";
  if(p[0].is_private&&p[0].player_id!==user.id&&!following)return res.status(200).json({profile:{...p[0],private_locked:true},cards:[],stats:null,following:false,requested,isMe:false});
  const [cards,stats]=await Promise.all([
   sql`SELECT id,title,category,summary,image_url,published_at FROM community_cards WHERE author_id=${p[0].player_id} AND status='approved' ORDER BY published_at DESC LIMIT 24`,
   sql`SELECT (SELECT COUNT(*)::int FROM profile_follows WHERE followed_id=${p[0].player_id} AND status='accepted') followers,(SELECT COUNT(*)::int FROM profile_follows WHERE follower_id=${p[0].player_id} AND status='accepted') following,(SELECT COUNT(*)::int FROM community_cards WHERE author_id=${p[0].player_id} AND status='approved') cards`
  ]);
  return res.status(200).json({profile:p[0],cards,stats:stats[0],following,requested,isMe:p[0].player_id===user.id});
 }
 if(req.method==="GET"){
  const [p,saved,prefs,notifications,stats,followRequests,scores]=await Promise.all([
   sql`SELECT player_id,display_name,username,bio,avatar_url,website_url,is_private,is_verified,created_at FROM profiles WHERE player_id=${user.id}`,
   sql`SELECT item_id,title,source_url,domain,accent,saved_at FROM saved_items WHERE player_id=${user.id} ORDER BY saved_at DESC LIMIT 200`,
   sql`SELECT preferences FROM user_preferences WHERE player_id=${user.id} LIMIT 1`,
   sql`SELECT id,kind,title,message,target_url,created_at,read_at FROM user_notifications WHERE user_id=${user.id} ORDER BY created_at DESC LIMIT 30`,
   sql`SELECT (SELECT COUNT(*)::int FROM profile_follows WHERE followed_id=${user.id} AND status='accepted') followers,(SELECT COUNT(*)::int FROM profile_follows WHERE follower_id=${user.id} AND status='accepted') following,(SELECT COUNT(*)::int FROM community_cards WHERE author_id=${user.id} AND status='approved') cards`,
   sql`SELECT f.follower_id,p.display_name,p.username,p.avatar_url,f.created_at FROM profile_follows f JOIN profiles p ON p.player_id=f.follower_id WHERE f.followed_id=${user.id} AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50`,
   sql`SELECT challenge_date,points FROM daily_scores WHERE player_id=${user.id} ORDER BY challenge_date DESC LIMIT 365`
  ]);
  return res.status(200).json({profile:p[0],saved,preferences:prefs[0]?.preferences||null,notifications,stats:stats[0],followRequests,scores});
 }
 const b=req.body||{},a=String(b.action||"profile");
 if(a==="profile"){
  const name=clean(b.displayName,24),u=username(b.username),bio=clean(b.bio,240),avatar=url(b.avatarUrl),website=url(b.websiteUrl);
  if(name.length<2||u.length<3)return res.status(400).json({error:"Display name must be 2–24 characters and username 3–24 characters."});
  try{const p=await sql`UPDATE profiles SET display_name=${name},username=${u},bio=${bio},avatar_url=${avatar},website_url=${website},is_private=${b.isPrivate===true},updated_at=NOW() WHERE player_id=${user.id} RETURNING player_id,display_name,username,bio,avatar_url,website_url,is_private,is_verified,created_at`;return res.status(200).json({profile:p[0]})}
  catch(e){if(e.code==="23505")return res.status(409).json({error:"That username is already taken."});throw e}
 }
 if(a==="save"){const i=b.item||{},id=clean(i.id,256),title=clean(i.title,500),source=url(i.sourceUrl);if(!id||!title||!source)return res.status(400).json({error:"Invalid saved item"});await sql`INSERT INTO saved_items(player_id,item_id,title,source_url,domain,accent) VALUES(${user.id},${id},${title},${source},${clean(i.domain||"ARCHIVE",32)},${/^#[0-9a-f]{6}$/i.test(i.accent||"")?i.accent:null}) ON CONFLICT(player_id,item_id) DO UPDATE SET title=EXCLUDED.title,source_url=EXCLUDED.source_url,saved_at=NOW()`;return res.status(200).json({saved:true})}
 if(a==="unsave"){await sql`DELETE FROM saved_items WHERE player_id=${user.id} AND item_id=${clean(b.itemId,256)}`;return res.status(200).json({saved:false})}
 if(a==="preferences"){const p=b.preferences||{};await sql`INSERT INTO user_preferences(player_id,preferences) VALUES(${user.id},${JSON.stringify(p)}::jsonb) ON CONFLICT(player_id) DO UPDATE SET preferences=EXCLUDED.preferences,updated_at=NOW()`;return res.status(200).json({preferences:p})}
 return res.status(400).json({error:"Unknown action"});
 }catch(e){console.error("profile api",e);return res.status(503).json({error:"Profile service unavailable."})}
}