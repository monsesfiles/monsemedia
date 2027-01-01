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

export const NATIVE_LEDGER_ORIGIN='cloudflare-new-project-ledger-v1';
// Only server-created new projects receive this marker. Imported records must still pass the global legacy fence.
export const isNativeLedgerProject=p=>p?.native_payment_origin===NATIVE_LEDGER_ORIGIN&&p?.native_contract_origin==='cloudflare-agreement-v1';
export function projectLedgerWritable(e,project,legacyVerified=false){
 return isNativeLedgerProject(project)?project.status!=='cancelled'&&e.STUDIO_D1_NATIVE_LEDGER_WRITES==='true':e.STUDIO_D1_LEDGER_WRITES==='true'&&legacyVerified===true;
}
