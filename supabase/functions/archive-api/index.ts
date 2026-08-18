import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store, max-age=0"
};

const CATEGORIES = ["laboratoire-principal","développement-de-toxines","analyses","études-des-démons","dossier-de-mission","recherche-sur-les-lames","équipements"];
const PRIORITIES = ["Faible","Normale","Élevée","Critique"];
const CONFIDENTIALITIES = ["Interne","Restreint","Sensible","Très sensible"];
const STATUSES = ["En attente","En étude","Validé","À réviser","Classé"];
const SECTION_KEYS = ["objective","context","hypothesis","protocol","observations","results","conclusion","risks","recommendations"];

Deno.serve(async (req) => {
  if(req.method === "OPTIONS") return new Response("ok", {headers:corsHeaders});
  if(req.method !== "POST") return json({error:"Méthode non autorisée."},405);

  try{
    const body = await req.json();
    const action = String(body.action || "");
    const role = body.role === "responsable" ? "responsable" : body.role === "member" ? "member" : "";
    const password = String(body.password || "");
    const actorName = clean(body.actorName,50);

    if(!role || !actorName) return json({error:"Identité ou rôle invalide."},400);
    if(!isValidPassword(role,password)) return json({error:"Mot de passe incorrect."},401);
    if(action === "login") return json({ok:true});

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = createClient(supabaseUrl, serviceRole, {auth:{persistSession:false}});

    if(action === "list"){
      const {data:rows,error} = await db.from("scientific_archives").select("*").order("created_at",{ascending:false});
      if(error) throw error;
      const {data:reviews,error:reviewError} = await db.from("scientific_archive_reviews").select("*").order("created_at",{ascending:false});
      if(reviewError) throw reviewError;
      const archives = (rows || []).map((a:any) => ({...a,reviews:(reviews || []).filter((r:any)=>r.archive_id===a.id)}));
      return json({archives});
    }

    if(action === "create"){
      const archive = sanitizeArchive(body.archive, role);
      if(!archive.title || !archive.subject) return json({error:"Titre et sujet obligatoires."},400);
      const code = await nextCode(db);
      const {data,error} = await db.from("scientific_archives").insert({code,author_name:actorName,author_role:role,...archive,status:"En attente"}).select("*").single();
      if(error) throw error;
      return json({archive:data});
    }

    if(role !== "responsable") return json({error:"Action réservée aux responsables."},403);

    if(action === "update"){
      const archiveId = String(body.archiveId || "");
      const archive = sanitizeArchive(body.archive, role);
      const {data,error} = await db.from("scientific_archives").update({...archive,updated_at:new Date().toISOString()}).eq("id",archiveId).select("*").single();
      if(error) throw error;
      return json({archive:data});
    }

    if(action === "delete"){
      const {error} = await db.from("scientific_archives").delete().eq("id",String(body.archiveId||""));
      if(error) throw error;
      return json({ok:true});
    }

    if(action === "add_review"){
      const score = Number(body.score);
      if(!Number.isFinite(score) || score < 0 || score > 10) return json({error:"Note invalide."},400);
      const verdict = clean(body.verdict,60);
      const comment = clean(body.comment,1200);
      if(!comment) return json({error:"Commentaire obligatoire."},400);
      const {data,error} = await db.from("scientific_archive_reviews").insert({
        archive_id:String(body.archiveId||""), responsible_name:actorName, score, verdict, comment
      }).select("*").single();
      if(error) throw error;
      return json({review:data});
    }

    if(action === "delete_review"){
      const {error} = await db.from("scientific_archive_reviews").delete().eq("id",String(body.reviewId||""));
      if(error) throw error;
      return json({ok:true});
    }

    return json({error:"Action inconnue."},400);
  }catch(error){
    console.error(error);
    return json({error:"Erreur interne du registre scientifique."},500);
  }
});

function isValidPassword(role:string,password:string){
  const expected = role === "responsable" ? Deno.env.get("RESPONSABLE_PASSWORD") : Deno.env.get("MEMBER_PASSWORD");
  return !!expected && password === expected;
}
function sanitizeArchive(input:any,role:string){
  const sections:any = {};
  for(const key of SECTION_KEYS) sections[key] = clean(input?.sections?.[key],5000);
  return {
    title:clean(input?.title,120), category:CATEGORIES.includes(input?.category)?input.category:CATEGORIES[0],
    priority:PRIORITIES.includes(input?.priority)?input.priority:"Normale",
    confidentiality:CONFIDENTIALITIES.includes(input?.confidentiality)?input.confidentiality:"Interne",
    status:role === "responsable" && STATUSES.includes(input?.status) ? input.status : "En attente",
    subject:clean(input?.subject,180), location:clean(input?.location,140), sections
  };
}
function clean(value:any,max:number){ return String(value ?? "").trim().slice(0,max); }
async function nextCode(db:any){
  const year = new Date().getUTCFullYear();
  const prefix = `SCI-${year}-`;
  const {data,error} = await db.from("scientific_archives").select("code").like("code",`${prefix}%`).order("code",{ascending:false}).limit(1);
  if(error) throw error;
  const last = data?.[0]?.code || "";
  const n = Number(last.split("-").pop()) || 0;
  return `${prefix}${String(n+1).padStart(4,"0")}`;
}
function json(payload:any,status=200){ return new Response(JSON.stringify(payload),{status,headers:{...corsHeaders,"Content-Type":"application/json; charset=utf-8"}}); }
