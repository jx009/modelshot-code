import {prisma} from '../../prisma.js';

export const animationWorkerId='animation-language-v1';
export async function backgroundReady(db=prisma) {
  const beat=await db.serviceHeartbeat.findUnique({where:{id:animationWorkerId},select:{updatedAt:true}});
  return !!beat && Date.now()-beat.updatedAt.getTime()<90000;
}
