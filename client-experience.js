/* Read-only client overview. Existing authenticated dashboard and verified production loads supply state;
   no extra API requests, client data persistence, booking/payment writes, or gallery authorization. */
((root,factory)=>{
    const core=factory();
    if(typeof module==="object"&&module.exports){module.exports=core;return;}
    const doc=root.document, $=id=>doc.getElementById(id);
    let projects=[], selected="", tracking=new Map(), trackingState="loading", detailAccess=false, mounted=false;
    const compact=root.matchMedia?.("(max-width: 760px)");
    function positionPriority(){
        const overview=$("journeyOverview"),slot=$("journeyPriorityMobile"),panel=$("journeyPriority");
        if(!overview||!slot||!panel)return;
        const mobile=mounted&&Boolean(compact?.matches);
        const target=mobile?slot:overview;
        // Move the existing buttons, not copies, so selection and links stay in sync.
        const focused=panel.contains(doc.activeElement)?doc.activeElement:null;
        if(mobile)slot.hidden=false;
        if(panel.parentElement!==target){
            target.prepend(panel);
            if(focused&&mounted)focused.focus({preventScroll:true});
        }
        if(!mobile)slot.hidden=true;
    }
    const tr=(en,es)=>doc.documentElement.lang?.startsWith("es")?es:en;
    const set=(id,value)=>{const el=$(id);if(el)el.textContent=value??"";};
    const show=(id,value)=>{const el=$(id);if(el)el.hidden=!value;};
    const money=c=>Number.isSafeInteger(c)?new Intl.NumberFormat(doc.documentElement.lang?.startsWith("es")?"es-US":"en-US",{style:"currency",currency:"USD"}).format(c/100):"—";
    const label=p=>p?.event_type||p?.service||tr("Creative project","Proyecto creativo");
    const date=value=>{
        if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return "";
        const d=new Date(value+"T12:00:00Z");
        return Number.isNaN(d.getTime())?"":new Intl.DateTimeFormat(tr("en-US","es-US"),{dateStyle:"medium",timeZone:"UTC"}).format(d);
    };
    const time=value=>{
        const match=typeof value==="string"&&value.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
        if(!match)return "";
        return new Intl.DateTimeFormat(tr("en-US","es-US"),{hour:"numeric",minute:"2-digit",timeZone:"UTC"}).format(new Date(Date.UTC(2000,0,1,Number(match[1]),Number(match[2]))));
    };
    const detailLink=(p,hash="")=>detailAccess&&p?"client.html?project="+encodeURIComponent(p.id)+hash:"#agreements";
    const link=(id,to,text)=>{const a=$(id);if(!a)return;a.href=to;if(text!=null)a.textContent=text;};
    const labels={
        inquiry:["Inquiry","Solicitud"],contract:["Contract","Contrato"],deposit:["Deposit","Depósito"],session:["Session","Sesión"],delivery:["Gallery","Galería"]
    };
    const statusLabels={
        pending:["Awaiting review","En revisión"],more_info:["More details requested","Se solicitaron detalles"],approved:["Project accepted","Proyecto aceptado"],signed:["Agreement signed","Contrato firmado"],delivered:["Project delivered","Proyecto entregado"],declined:["Not accepted","No aceptado"],cancelled:["Cancelled","Cancelado"],completed:["Session complete","Sesión completada"]
    };
    const stages={inquiry:["Inquiry","Solicitud"],quoted:["Quote prepared","Cotización preparada"],deposit_pending:["Deposit pending","Depósito pendiente"],booked:["Booked","Reservado"],captured:["Session complete","Sesión completada"],editing:["Editing","Edición"],review:["Client review","Revisión del cliente"],ready:["Ready for delivery","Listo para entregar"],delivered:["Delivered","Entregado"],cancelled:["Cancelled","Cancelado"]};
    const translate=()=>{
        doc.querySelectorAll("[data-journey-en][data-journey-es]").forEach(e=>e.textContent=tr(e.dataset.journeyEn,e.dataset.journeyEs));
        doc.querySelectorAll("[data-journey-label]").forEach(e=>{const s=e.querySelector("span");const t=tr(e.dataset.journeyLabel,e.dataset.journeyEs);if(s)s.textContent=t;e.setAttribute("aria-label",t);});
        $("journeyOverview")?.setAttribute("aria-label",tr("Project overview","Resumen del proyecto"));
        $("journeyAce")?.setAttribute("aria-label",tr("Ask Ace","Pregunta a Ace"));
    };
    function render(){
        if(!mounted||$("dashboardWorkspace")?.hidden)return;
        translate();
        const p=projects.find(row=>String(row.id)===selected),t=tracking.get(selected),s=core.describe(p,t);
        const next={
            new:[tr("Start your next creative project.","Comienza tu próximo proyecto creativo."),tr("Request a session or share your vision with Monse Media.","Solicita una sesión o comparte tu visión con Monse Media."),"booking.html",tr("Start a booking","Iniciar reserva")],
            cancelled:[tr("This project is closed.","Este proyecto está cerrado."),tr("Contact Monsé if you have questions or want to start another request.","Contacta a Monsé si tienes preguntas o quieres iniciar otra solicitud."),"#clientMessages",tr("Contact Monsé","Contacta a Monsé")],
            review:[tr("Waiting for Monsé to review your request.","Esperando que Monsé revise tu solicitud."),tr("We’ll share your next steps when the studio has reviewed your request.","Compartiremos los siguientes pasos cuando el estudio revise tu solicitud."),"#requests",tr("View request","Ver solicitud")],
            details:[tr("We need a few more details.","Necesitamos algunos detalles más."),tr("Check your request and share the requested information.","Consulta tu solicitud y comparte la información solicitada."),"#requests",tr("View request","Ver solicitud")],
            contract:[tr("Your agreement is ready to review.","Tu contrato está listo para revisar."),tr("Read and sign your agreement before completing your booking. Signing alone doesn’t reserve a date.","Lee y firma tu contrato antes de completar la reserva. La firma por sí sola no reserva una fecha."),detailLink(p,"#contractSection"),tr("Review agreement","Revisar contrato")],
            deposit:[tr("Your deposit is the next payment.","Tu depósito es el próximo pago."),tr("Verified amount due: ","Monto verificado pendiente: ")+money(t?.amount), detailAccess?detailLink(p,"#projectPayment"):"#productionClient",tr("View payment instructions","Ver instrucciones de pago")],
            session:[tr("Your session is confirmed.","Tu sesión está confirmada."),[date(p?.appointment?.date),time(p?.appointment?.time),p?.appointment?.timezone,p?.appointment?.location].filter(Boolean).join(" · ")||tr("Check your confirmed session details.","Consulta los detalles de tu sesión confirmada."),detailAccess?detailLink(p):"#upcoming",tr("View session","Ver sesión")],
            balance:[tr("A balance remains on your project.","Tu proyecto tiene un saldo pendiente."),tr("Verified remaining balance: ","Saldo restante verificado: ")+money(t?.remaining),detailAccess?detailLink(p,"#projectPayment"):"#productionClient",tr("View payment instructions","Ver instrucciones de pago")],
            gallery:[tr("Explore your gallery.","Explora tu galería."),tr("Open the collections released to your account to view or download your work.","Abre las colecciones disponibles en tu cuenta para ver o descargar tu trabajo."),detailAccess?detailLink(p,"#gallerySection"):"#deliveredGalleries",tr("Open gallery","Abrir galería")],
            progress:[tr("Waiting on Monsé","En espera de Monsé"),p?.status==="delivered"?tr("Your project is marked delivered, but there are no confirmed downloads here yet.","El proyecto figura como entregado, pero aún no hay descargas confirmadas aquí."):tr("There’s no confirmed action for you right now.","No tienes ninguna acción confirmada por ahora."),detailAccess?detailLink(p):"#upcoming",tr("View project","Ver proyecto")]
        }[s.next];
        set("journeyNextKicker",tr("Next up","Siguiente paso"));
        set("journeyNextHeading",next[0]);set("journeyNextDetail",next[1]);link("journeyNextLink",next[2],next[3]);
        show("journeyTimeline",Boolean(p));set("journeyProjectTitle",p?label(p):"");
        const progress=$("journeySteps");
        if(progress)progress.replaceChildren(...(p?s.steps.map(({key,state})=>{
            const li=doc.createElement("li"),dot=doc.createElement("span"),name=doc.createElement("span");
            li.dataset.state=state;dot.className="journey-step-dot";dot.textContent=state==="done"?"✓":state==="current"||state==="confirmed"?"●":"○";dot.setAttribute("aria-hidden","true");
            name.textContent=tr(...labels[key]);li.append(dot,name);
            li.setAttribute("aria-label",tr(...labels[key])+": "+(state==="done"?tr("Complete","Completado"):state==="current"?tr("Current","Actual"):state==="confirmed"?tr("Confirmed","Confirmado"):tr("Not confirmed","Sin confirmar")));
            if(state==="current")li.setAttribute("aria-current","step");return li;
        }):[]));
        const stage=Object.hasOwn(stages,t?.stage)?stages[t.stage]:Object.hasOwn(statusLabels,p?.status)?statusLabels[p.status]:null;
        set("journeyStageNote",s.closed?tr("This project is closed; check the project status for details.","Este proyecto está cerrado; consulta su estado."):stage?tr("Latest studio status: ","Último estado del estudio: ")+tr(...stage):tr("The studio will confirm each step as it is completed.","El estudio confirmará cada paso al completarlo."));
        const contract=s.contract==="signed"?[tr("Signed","Firmado"),tr("View your agreement","Consulta tu contrato")]:s.contract==="review"?[tr("Ready to review","Listo para revisar"),tr("Review and sign your agreement","Revisa y firma tu contrato")]:[tr("Not available yet","Aún no disponible"),tr("Appears once approved","Aparece cuando se apruebe")];
        set("journeyContractValue",contract[0]);set("journeyContractNote",contract[1]);link("journeyContractLink",p&&detailAccess&&s.contract!=="absent"?detailLink(p,"#contractSection"):"#agreements");
        set("journeyBalanceValue",Number.isSafeInteger(t?.remaining)&&!s.closed?money(t.remaining):tr("Not confirmed","Sin confirmar"));
        set("journeyBalanceNote",s.closed?tr("Contact the studio about payment arrangements","Consulta con el estudio sobre los pagos"):Number.isSafeInteger(t?.remaining)?(t.remaining===0?tr("No remaining balance recorded","Sin saldo restante registrado"):tr("Studio-verified payment records","Pagos verificados por el estudio")):trackingState==="loading"?tr("Checking shared payment details","Consultando los pagos compartidos"):trackingState==="unavailable"?tr("Payment details unavailable","Detalles de pago no disponibles"):tr("No verified total shared yet","Aún no hay un total verificado"));
        set("journeyGalleryValue",s.gallery?tr("Check collection","Consulta tu galería"):tr("View collections","Ver colecciones"));
        set("journeyGalleryNote",t?.remaining>0?tr("Release requires full verified payment","La entrega requiere pago completo verificado"):tr("Only studio-released files appear","Solo se muestran archivos entregados por el estudio"));
        translate();
    }
    function mount(data){
        // renderDashboard verifies authenticated identity and project ownership before calling this.
        if(data?.authenticated!==true||!data.profile?.id||$("dashboardWorkspace")?.hidden)return;
        projects=core.projectList(data);tracking=new Map();trackingState="loading";detailAccess=data.capabilities?.sessionDetails===true;
        selected=projects.length?String(projects[0].id):"";mounted=true;
        const selector=$("journeyProjectSelect");
        selector.replaceChildren(...projects.map((p,i)=>{const o=doc.createElement("option");o.value=String(p.id);o.textContent=label(p)+(p.event_date?" · "+(date(p.event_date)||""):"");o.selected=i===0;return o;}));
        show("journeyProjectPicker",projects.length>1);show("journeyOverview",true);positionPriority();render();
    }
    function clear(){
        mounted=false;projects=[];selected="";tracking.clear();trackingState="loading";detailAccess=false;
        $("journeyProjectSelect")?.replaceChildren();$("journeySteps")?.replaceChildren();
        for(const id of ["journeyNextHeading","journeyNextDetail","journeyProjectTitle","journeyStageNote","journeyContractValue","journeyContractNote","journeyBalanceValue","journeyBalanceNote","journeyGalleryValue","journeyGalleryNote"])set(id,"");
        link("journeyNextLink","booking.html","");link("journeyContractLink","#agreements");show("journeyOverview",false);positionPriority();
    }
    function setTracking(rows,state){
        if(!mounted||$("dashboardWorkspace")?.hidden)return;
        const allowed=new Set(projects.map(p=>String(p.id)));
        tracking=new Map((Array.isArray(rows)?rows:[]).filter(t=>allowed.has(String(t.id))).map(t=>[String(t.id),t]));trackingState=state;render();
    }
    const routes={dashboardOverview:"overview",upcoming:"sessions",requests:"sessions",agreements:"agreements",productionClient:"payments",deliveredGalleries:"galleries",history:"galleries",clientEditRequests:"edits",clientMessages:"messages",clientNotificationInbox:"messages",notifications:"messages"};
    function route(scroll=false){
        const hash=root.location.hash.slice(1),view=Object.hasOwn(routes,hash)?routes[hash]:"overview";
        doc.body.dataset.clientView=view;
        doc.querySelectorAll("[data-journey-view]").forEach(a=>{
            if(a.dataset.journeyView===(view==="edits"?"galleries":view))a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
        });
        if(scroll)root.requestAnimationFrame(()=>{const target=Object.hasOwn(routes,hash)&&$(hash);if(target&&!target.hidden&&["requests","notifications","history"].includes(hash))target.scrollIntoView({block:"start",behavior:"auto"});else root.scrollTo(0,0);});
    }
    doc.addEventListener("DOMContentLoaded",()=>{
        if(!$("dashboardWorkspace"))return;
        $("dashboardWorkspace").addEventListener("monse-dashboard-lock",clear);
        $("journeyProjectSelect")?.addEventListener("change",event=>{selected=event.target.value;render();});
        $("journeyAce")?.addEventListener("click",()=>{
            const host=doc.querySelector('[data-assistant="client-ace"]');
            const launch=host?.querySelector(".client-ash-launch");
            if(host&&!host.hidden&&launch)launch.click();else root.location.hash="clientMessages";
        });
        root.addEventListener("hashchange",()=>route(true));
        if(compact?.addEventListener)compact.addEventListener("change",positionPriority);
        else compact?.addListener?.(positionPriority);
        root.addEventListener("monse-language-change",()=>{translate();if(mounted){
            const selector=$("journeyProjectSelect");projects.forEach((p,i)=>{if(selector.options[i])selector.options[i].textContent=label(p)+(p.event_date?" · "+(date(p.event_date)||""):"");});render();
        }});
        route();translate();
    });
    root.MonseClientExperience=Object.freeze({mount,setTracking});
})(globalThis,()=>{
    "use strict";
    function projectList(data){
        const entries=[...(data?.upcoming||[]),...(data?.requests||[]),...(data?.past||[])];
        const rows=new Map();for(const row of entries)if(row&&row.id!=null&&!rows.has(String(row.id)))rows.set(String(row.id),row);return [...rows.values()];
    }
    function describe(p,t){
        if(!p)return {next:"new",contract:"absent",gallery:false,steps:[],closed:false};
        const closed=["cancelled","declined"].includes(p.status)||t?.stage==="cancelled"||p.appointment?.status==="cancelled";
        const signed=Boolean(p.signed_at);
        const contract=signed?"signed":(p.status==="approved"&&typeof p.contract_text==="string"&&p.contract_text.trim()?"review":"absent");
        const confirmed=p.appointment?.status==="confirmed"&&!closed,complete=p.appointment?.status==="completed"&&!closed;
        // Only owner-verified production data can show deposit and balance completion.
        const deposit=t?.depositStatus==="satisfied"||t?.depositStatus==="waived";
        const balanceKnown=Number.isSafeInteger(t?.remaining);
        const paid=balanceKnown&&t.remaining===0;
        const gallery=!closed&&p.published===true&&signed&&paid&&Number.isSafeInteger(p.fileCount)&&p.fileCount>0;
        let next=closed?"cancelled":contract==="review"?"contract":p.status==="more_info"?"details":p.status==="pending"?"review":t?.paymentAvailable===true&&t.kind==="deposit"&&Number.isSafeInteger(t.amount)&&t.amount>0?"deposit":confirmed?"session":t?.paymentAvailable===true&&balanceKnown&&t.remaining>0?"balance":gallery?"gallery":"progress";
        const steps=[
            {key:"inquiry",state:["review","details"].includes(next)?"current":"done"},
            {key:"contract",state:signed?"done":next==="contract"?"current":"waiting"},
            {key:"deposit",state:deposit?"done":next==="deposit"?"current":"waiting"},
            {key:"session",state:complete?"done":next==="session"?"current":confirmed?"confirmed":"waiting"},
            {key:"delivery",state:gallery?"done":next==="progress"&&["editing","review","ready"].includes(t?.stage)?"current":"waiting"}
        ];
        if(closed)for(const step of steps)if(step.state==="current")step.state="waiting";
        return {next,contract,gallery,steps,closed};
    }
    return Object.freeze({projectList,describe});
});
