/* Private Studio document storage. No document is persisted in the browser. */
(()=>{
 const kinds=new Set(['planner','finance','workspace']);
 async function request(kind,method,body){
  if(!kinds.has(kind))throw Error('Unknown Studio section.');
  const response=await fetch('/api/studio-private?kind='+kind,{
   method,credentials:'same-origin',cache:'no-store',
   ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  });
  let data;
  try{data=await response.json();}catch{throw Error('Could not connect to private Studio storage.');}
  if(method==='GET'&&response.status===503&&data.ready===false)return null;
  if(!response.ok)throw Error(data.error||'Could not access private Studio storage.');
  if(data.ready!==true)throw Error('Private Studio storage is unavailable.');
  return data;
 }
 window.MonseStudioPrivate=Object.freeze({
  load:kind=>request(kind,'GET'),
  save:(kind,document,revision)=>request(kind,'POST',{document,revision})
 });
})();
