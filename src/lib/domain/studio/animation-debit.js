import {AppError} from "../../http.js";
import {reserveCreditLots} from "../billing/ledger.js";

// Callers hold the user lock and own the settlement transaction.
export async function debitAnimation(tx, user, credits, businessKey, reason) {
  const userId = user.id;
  if (!Number.isSafeInteger(credits) || credits < 0) throw new AppError("INVALID_INPUT",422);
  if (credits > 0) {
    const allocations = await reserveCreditLots(tx, user, credits);
    for (const allocation of allocations) await tx.creditLot.update({ where: { id: allocation.lotId }, data: { reserved: { decrement: allocation.amount }, remaining: { decrement: allocation.amount } } });
    const changed = await tx.user.updateMany({ where: { id: userId, credits: { gte: credits } }, data: { credits: { decrement: credits } } });
    if (!changed.count) throw new AppError("INSUFFICIENT_CREDITS", 402);
    await tx.creditTransaction.create({ data: { userId, type: "consume", channel: "credits", amount: -credits, businessKey, reason } });
    return allocations;
  }
  return [];
}
