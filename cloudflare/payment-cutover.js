// Fail closed until the legacy database is fenced and its final ledger reconciled.
export async function paymentCutoverVerified(db){
 if(!db?.prepare)return false;
 try{
  const row=await db.prepare("SELECT legacy_fenced_at,verified_at,source_digest FROM mm_payment_cutover WHERE id=1").bind().first();
  if(!row||!/^([0-9a-f]{64})$/.test(row.source_digest||''))return false;
  const fence=Date.parse(row.legacy_fenced_at),verified=Date.parse(row.verified_at);
  return Number.isFinite(fence)&&Number.isFinite(verified)&&fence<=verified&&verified<=Date.now();
 }catch{return false;}
}
