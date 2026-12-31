import { neon } from "@neondatabase/serverless";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;
export default async function handler(req,res){
 res.setHeader("Cache-Control","public, s-maxage=45, stale-while-revalidate=180");
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
 try{
 const id=String(req.query?.id||"");if(!UUID.test(id))return res.status(400).json({error:"Invalid card"});
 const sql=neon(process.env.DATABASE_URL);
 const rows=await sql`SELECT c.id,c.title,c.category,c.summary,c.body,c.key_takeaway,c.sources,c.image_url,c.published_at,p.player_id author_id,p.display_name author_name,p.username author_username,p.avatar_url author_avatar FROM community_cards c JOIN profiles p ON p.player_id=c.author_id WHERE c.id=${id} AND c.status='approved' LIMIT 1`;
 if(!rows.length)return res.status(404).json({error:"Knowledge card not found"});
 const [likes,comments]=await Promise.all([
  sql`SELECT COUNT(*)::int total FROM community_card_likes WHERE card_id=${id}`,
  sql`SELECT c.id,c.body,c.created_at,p.display_name,p.username,p.avatar_url FROM community_card_comments c JOIN profiles p ON p.player_id=c.author_id WHERE c.card_id=${id} AND c.status='visible' ORDER BY c.created_at ASC LIMIT 100`
 ]);
 return res.status(200).json({card:rows[0],likes:likes[0]?.total||0,comments});
 }catch(e){console.error("card detail",e);return res.status(503).json({error:"Card could not be loaded"});}
}