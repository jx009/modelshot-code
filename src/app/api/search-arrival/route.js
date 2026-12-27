import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { clientAddress, errorResponse, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { engines, landingPattern } from "@/lib/seo/referrals";
import { prisma } from "@/lib/prisma";

const schema=z.object({
  landing:z.string().max(120).regex(landingPattern),
  source:z.enum(engines), signup:z.literal(true).optional(),at:z.number().int().positive().optional(),
}).strict();
export async function POST(request) {
  try {
    const {source,landing,signup,at}=await readJson(request,schema,400);
    await rateLimit("search-arrival",clientAddress(request),180,600);
    const now=Date.now();
    if (signup) {
      const {id:userId}=await requireUser();
      const user=await prisma.user.findUnique({where:{id:userId},select:{createdAt:true}});
      // A returning account must never be retroactively claimed by an arrival.
      if (user && at && at<=now && at>=now-1800000 && user.createdAt.getTime()>=at && user.createdAt.getTime()<=now) {
        await prisma.searchSignup.createMany({data:[{userId,source,landing,registeredAt:user.createdAt}],skipDuplicates:true});
      }
    } else {
      const date=new Date(Math.floor(now/86400000)*86400000);
      await prisma.searchArrival.upsert({where:{date_source_landing:{date,source,landing}},
        create:{date,source,landing},update:{visits:{increment:1}}});
    }
    return new Response(null,{status:204});
  } catch(error) {return errorResponse(error);}
}
