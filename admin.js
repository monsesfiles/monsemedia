/* ==========================================
   MONSE MEDIA | ADMIN.JS
   Private Studio Dashboard
   Email Reminder Management
   ========================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {

    const controller = new AbortController();

    const $ = id => document.getElementById(id);

    const login = $("loginForm");
    const list = $("projectList");

    const terms = [
        "quote",
        "duration",
        "deliverables",
        "turnaround",
        "cancellation",
        "usage_rights"
    ];

    const appointmentFields = [
        "sessionDate",
        "sessionTime",
        "sessionTimezone",
        "sessionLocation"
    ];

    let base;
    let selectedId = null;
    let project = null;
    let version = 0;

    let signedIn = false;
    let nativeMode = false;
    let openSecurityWhenSignedIn = new URLSearchParams(location.search).get("security") === "1";
    let passkeyBusy = false;
    let revokeKey = null;
    let sessionTimer;
    let loginGeneration = 0;
    let busy = false;
    let leaving = false;
    let appointmentEnabled = false;
    let appointmentRecord = null;
    const inquiryOrigin = row => row?.inquiry_origin === 'studio' ? 'Started by you' : row?.inquiry_origin === 'customer' ? 'Started by customer' : 'Origin not recorded';
    const cancelMode = () => !project || project.status === 'cancelled' ? null : appointmentRecord?.status === 'confirmed' ? 'session' : (!appointmentRecord || appointmentRecord.status === 'cancelled') && !project.signed_at && !project.published && ['pending','more_info','approved'].includes(project.status) ? 'inquiry' : null;
    let overviewRows=[], overviewStatus="checking", upcomingRequest=0, projectRefresh=0;
    let ashRecordIndex={};
    const ashList=(status,rows)=>Object.freeze({status,rows:Object.freeze(rows.map(row=>Object.freeze({...row,types:Object.freeze(row.types)})))});
    window.MonseStudioRecords=Object.freeze({snapshot(){
        return signedIn&&!leaving&&$('workspace')?.hidden===false?Object.freeze({...ashRecordIndex}):null;
    },selectedProjectId(){
        return signedIn&&!leaving&&$('workspace')?.hidden===false&&$('projectPanel')?.hidden===false&&project?.id!=null&&String(project.id)===String(selectedId)?String(project.id):null;
    }});



    /* ==========================================
       01 | DISPLAY HELPERS
       ========================================== */

    function text(id, value = "—") {

        if ($(id)) {

            $(id).textContent =
                value == null || value === ""
                    ? "—"
                    : String(value);

        }

    }

    function message(id, value = "", error = false) {

        if (!$(id)) return;

        $(id).textContent = value;

        $(id).classList.toggle("is-error", error);

    }

    function show(id, visible) {

        if (!$(id)) return;

        $(id).hidden = !visible;

        $(id).classList.toggle("hidden", !visible);

        $(id).style.display = visible ? "" : "none";

    }

    function fill(id, value = "") {

        if ($(id)) {

            $(id).value = value ?? "";

        }

    }

    function disable(id, state) {

        if ($(id)) {

            $(id).disabled = state;

        }

    }


    /* ==========================================
       02 | CLEAR PRIVATE PROJECT INFORMATION
       ========================================== */

    function resetProject() {
        window.MonseProduction?.resetAdmin();
        window.MonseWorkflow?.resetReview();
        window.MonseFollowUp?.reset();

        project = null;
        show("projectPortfolioLink", false);

        appointmentEnabled = false;
        appointmentRecord = null;

        show("projectPanel", false);
        window.dispatchEvent(new Event("monse-selected-project-change"));

        show("emptySelection", true);

        [...terms, ...appointmentFields]
            .forEach(id => fill(id));

        fill("sessionTimezone", "America/Chicago");

        const privateFields = [

            "projectTitle",
            "projectStatus",
            "detailName",
            "detailEmail",
            "detailService",
            "detailEvent",
            "detailOrigin",
            "detailDate",
            "detailLocation",
            "detailAddress",
            "detailMessage",
            "detailInspiration",
            "signatureStatus",
            "galleryStatus",
            "detailReminderEmail",
            "emailConsentStatus",
            "emailWeekStatus",
            "emailDayStatus",
            "emailMorningStatus",
            "emailServiceStatus"

        ];

        privateFields.forEach(id => {

            text(id);

            $(id)?.removeAttribute("data-status");

        });

        [

            "detailEmail",
            "detailPinterest",
            "contractLink"

        ].forEach(id => {

            $(id)?.removeAttribute("href");

        });

        show("detailPinterest", false);

        show("contractLink", false);

        for (

            const c of Array.from(
                $("projectStatus")?.classList || []
            )

        ) {

            if (c.startsWith("status-")) {

                $("projectStatus").classList.remove(c);

            }

        }

        $("projectFiles")?.replaceChildren();

        $("clientHistoryList")?.replaceChildren();

        $("uploadForm")?.reset();

        disable("appointmentFields", true);

        message("appointmentStatus");

        text(
            "clientHistoryStatus",
            "Client history is not connected yet."
        );

    }


    /* ==========================================
       03 | ADMINISTRATOR SESSION
       ========================================== */

    function setSignedIn(active) {

        if (active && leaving) return;

        signedIn = active;
        if (!active) { clearInterval(sessionTimer); sessionTimer=undefined; loginGeneration++; show("studioDataConnection",false); }
        else if (nativeMode && !sessionTimer) {
            const generation=loginGeneration;
            sessionTimer=setInterval(async()=>{
                if(!signedIn||leaving||generation!==loginGeneration)return;
                try {const state=await window.MonseStudioAuth.status();if(state.mode!=="independent"||!state.authenticated)throw Error("Studio session expired.");}
                catch {if(generation===loginGeneration&&signedIn&&!leaving){setSignedIn(false);message("loginStatus","Studio session ended. Please sign in again.",true);}}
            },60000);
        }

        show("loginView", !active);

        show("workspace", active);
        syncPasskeyEntry();
        if(!active){
            if($("studioSettingsDialog")?.open)$("studioSettingsDialog").close();
            if($("studioPasskeyDialog")?.open)$("studioPasskeyDialog").close();
        }
        if(active&&nativeMode&&openSecurityWhenSignedIn){
            openSecurityWhenSignedIn=false;
            queueMicrotask(()=>{if(signedIn&&!leaving)openPasskeyDialog();});
        }
        show("studioPublicTitle", !active);
        show("studioWelcome", active);

        if (!active) {

            version++;

            selectedId = null;

            resetProject();

            closeArchiveDialog();
            list?.replaceChildren();

            text("projectCount", "0 PROJECTS");
            overviewRows=[];overviewStatus="checking";ashRecordIndex={};upcomingRequest++;
            for(const id of ["studioInquiryCount","studioUpcomingCount","studioActiveCount","studioGalleryCount"])setCommandCount(id,null);
            $("studioProjectOverview")?.replaceChildren();text("studioOverviewResult","—");
            for(const id of ["commandInquiryRecords","commandUpcomingRecords","commandActiveRecords","commandGalleryRecords"])commandEmpty(id,"Checking Studio records…");
            if($("studioProjectSearch"))$("studioProjectSearch").value="";
            if($("studioProjectFilter"))$("studioProjectFilter").value="all";

            show("listEmpty", false);

            fill("adminPassword");

            message("adminMessage");

        }

    }


    /* ==========================================
       04 | SECURE BACKEND CONNECTION
       ========================================== */

    async function api(path,method="GET",data) {
        if (!base || leaving || !path.startsWith("/api/admin/")) throw new Error("Admin access unavailable.");
        try { return await window.MonseAPI.request(path,method,data); }
        catch(error){ if ([401,403].includes(error.status) && signedIn && !nativeMode) setSignedIn(false); else if(nativeMode&&signedIn)show("studioDataConnection",true); throw error; }
    }

    const pathFor = (id, suffix = "") =>

        `/api/admin/projects/${encodeURIComponent(id)}${suffix}`;


    /* VERIFY PROJECT ACCESS */

    const ready = () =>

        !leaving &&

        signedIn &&

        !busy &&

        selectedId !== null &&

        !!project;


    /* ==========================================
       05 | PREVENT DUPLICATE ACTIONS
       ========================================== */

    async function run(

        buttonId,

        label,

        task,

        errorId = "adminMessage"

    ) {

        if (busy || leaving) return;

        busy = true;

        const button = $(buttonId);

        const original = button?.textContent;

        if (button) {

            button.disabled = true;

            button.textContent = label;

        }

        try {

            await task();

        } catch (error) {

            if (

                !leaving &&

                (signedIn || errorId === "loginStatus")

            ) {

                message(

                    errorId,

                    error.message,

                    true

                );

            }

        } finally {

            busy = false;

            if (button) {

                button.textContent = original;

                button.disabled = leaving;

            }

            if (!leaving && signedIn && project) {

                syncControls();

            }

        }

    }


    /* ==========================================
       06 | LOAD CLIENT PROJECTS
       ========================================== */

    async function getProjects() {

        const projects = await api(

            "/api/admin/projects"

        );

        if (!Array.isArray(projects)) {

            throw new Error("Unexpected project list.");

        }

        return projects;

    }


    /* ==========================================
       CLIENT ARCHIVE | COMPLETED PROJECTS
       ========================================== */

    function isArchived(row) {

        return !!row && (

            row.published === 1 ||

            row.published === true ||

            ["delivered", "completed"].includes(row.status)

        );

    }


    /* FORMAT FOLDER NAMES */

    function folderLabel(value, fallback) {

        const label = String(value || "")
            .trim()
            .replace(/[-_]+/g, " ");

        return (label || fallback)
            .replace(/\b\w/g, letter => letter.toUpperCase());

    }


    /* ==========================================
       CREATE INTERACTIVE ARCHIVE FOLDERS
       ========================================== */

    let folderDialog = null;
    let folderStack = [], activeFolderView = null, folderReturnFocus = null;

    function restoreFolderView() {
        if (!activeFolderView) return;
        activeFolderView.contents.hidden = true;
        activeFolderView.folder.append(activeFolderView.contents);
        activeFolderView = null;
    }

    function clearFolderView() {
        restoreFolderView();
        folderStack = [];
        if (folderReturnFocus?.isConnected) folderReturnFocus.focus({preventScroll:true});
        folderReturnFocus = null;
    }

    function closeArchiveDialog() {
        if (!folderDialog) return;
        if (folderDialog.open) folderDialog.close();
        clearFolderView();
    }

    function ensureFolderDialog() {
        if (folderDialog) return folderDialog;
        const dialog = document.createElement("dialog");
        dialog.className = "studio-folder-dialog";
        dialog.setAttribute("aria-labelledby", "studioFolderTitle");
        const paper = document.createElement("div");
        paper.className = "studio-folder-paper";
        const bar = document.createElement("div");
        bar.className = "studio-folder-bar";
        const back = document.createElement("button");
        back.type = "button";
        back.className = "studio-folder-back";
        back.textContent = "← Back";
        const close = document.createElement("button");
        close.type = "button";
        close.className = "studio-folder-close";
        close.setAttribute("aria-label", "Close folder");
        close.textContent = "×";
        bar.append(back, close);
        const title = document.createElement("h2");
        title.id = "studioFolderTitle";
        const count = document.createElement("p");
        count.className = "studio-folder-count";
        const body = document.createElement("div");
        body.className = "studio-folder-body";
        paper.append(bar, title, count, body);
        dialog.append(paper);
        document.body.append(dialog);
        dialog.parts = {back,close,title,count,body};
        back.onclick = () => {if(folderStack.length > 1){folderStack.pop();renderFolderView(folderStack.at(-1));}};
        close.onclick = closeArchiveDialog;
        dialog.addEventListener("cancel", event => {event.preventDefault();closeArchiveDialog();});
        dialog.addEventListener("close", clearFolderView);
        dialog.addEventListener("click", event => {if(event.target === dialog)closeArchiveDialog();});
        folderDialog = dialog;
        return dialog;
    }

    function renderFolderView(entry) {
        const dialog = ensureFolderDialog();
        restoreFolderView();
        activeFolderView = entry;
        dialog.parts.title.textContent = entry.title;
        dialog.parts.count.textContent = entry.count + (entry.count === 1 ? " record" : " records");
        dialog.parts.back.hidden = folderStack.length < 2;
        entry.contents.hidden = false;
        dialog.parts.body.replaceChildren(entry.contents);
        dialog.parts.body.scrollTop = 0;
        if (!dialog.open) dialog.showModal();
        dialog.parts.close.focus({preventScroll:true});
    }

    function archiveFolder(title, count, key) {
        const folder = document.createElement("div");
        folder.className = "studio-folder";
        folder.dataset.archiveKey = key;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "studio-folder-cover";
        button.setAttribute("aria-haspopup","dialog");
        const name = document.createElement("strong");
        name.textContent = title;
        const meta = document.createElement("span");
        meta.textContent = count + (count === 1 ? " record" : " records");
        const arrow = document.createElement("span");
        arrow.className = "studio-folder-arrow";
        arrow.setAttribute("aria-hidden","true");
        arrow.textContent = "↗";
        button.append(name, meta, arrow);
        const contents = document.createElement("div");
        contents.className = "studio-folder-records";
        contents.hidden = true;
        const entry = {folder, contents, title, count};
        button.onclick = () => {
            if (!folderStack.length) folderReturnFocus = button;
            folderStack.push(entry);
            renderFolderView(entry);
        };
        folder.append(button, contents);
        return entry;
    }


    /* ==========================================
       INDIVIDUAL CLIENT RECORD
       ========================================== */

    function projectCard(row) {

        const button = document.createElement("button");

        button.type = "button";

        button.className = "admin-project-item";

        button.dataset.projectId = String(row.id);

        button.setAttribute("aria-pressed", "false");

        const name = document.createElement("strong");

        name.textContent = row.name || "Unnamed client";

        const info = document.createElement("div");

        info.textContent = [

            folderLabel(row.event_type, "Custom project"),

            row.event_date,

            row.status || "pending", inquiryOrigin(row)

        ].filter(Boolean).join(" · ");

        button.append(name, info);

        button.addEventListener("click", () => {

            if (!busy) {

                closeArchiveDialog();
                void selectProject(row.id);

            }

        });

        return button;

    }


    /* ==========================================
       ORGANIZE CURRENT AND PAST CLIENTS
       ========================================== */

    async function getArchivedPrivateGalleries() {
        try {
            if (typeof window.MonseAPI?.deliveryClient !== "function") throw Error("Gallery service unavailable.");
            const client = await window.MonseAPI.deliveryClient();
            const all = [];
            for (let offset = 0; ; offset += 200) {
                const {data, error} = await client.from("delivery_galleries")
                    .select("id,title,session_date,created_at")
                    .eq("published", true).order("created_at", {ascending:false}).order("id")
                    .range(offset, offset + 199);
                if (error) throw error;
                all.push(...(data || []));
                if (!data || data.length < 200) break;
            }
            return {rows:all, failed:false};
        } catch { return {rows:[], failed:true}; }
    }


    const overviewStage=row=>isArchived(row)?"delivered":row.status==="declined"?"declined":row.signed_at||row.status==="signed"?"signed":row.status||"pending";
    const countLabel=n=>Number.isInteger(n)?String(n).padStart(2,"0"):"—";
    const stageLabel={pending:"Inquiry",more_info:"More info",approved:"Approved",signed:"Signed",delivered:"Delivered",declined:"Declined",cancelled:"Cancelled"};
    const contactProjectId=id=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    async function loadContactSheetRecord(id,recovered){
        if(!signedIn||leaving||!contactProjectId(id))return null;
        const generation=loginGeneration;
        if(recovered){
            const response=await fetch("/api/client-records",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"owner-project-contact-sheet",project:id})});
            const value=await response.json();
            if(!signedIn||leaving||generation!==loginGeneration||!response.ok||value?.id!==id||value.ok!==true)return null;
            return {notes:value.notes,signed:value.signed===true,hasAgreement:value.hasAgreement===true};
        }
        if(window.MonseStudioRecords.selectedProjectId()!==id&&!(await selectProject(id)))return null;
        if(window.MonseStudioRecords.selectedProjectId()!==id||generation!==loginGeneration)return null;
        return {notes:project.message,signed:!!project.signed_at,hasAgreement:!!project.contract_text};
    }
    function openContactSheet(r,recovered,b,title,badge){
        const id=r.id;
        if(!contactProjectId(id)||!window.MonseContactSheet||!signedIn||busy||leaving)return false;
        const exact=()=>window.MonseStudioRecords.selectedProjectId()===id;
        return window.MonseContactSheet.open({
            id,recovered,title,stage:badge,date:r.event_date,service:r.service,signed:!!r.signed_at,
            load:()=>loadContactSheetRecord(id,recovered),exact,
            openAgreement:()=>{if(exact()&&ready())$("contractLink")?.click();},
            review:async()=>exact()||!!(await selectProject(id))
        },b);
    }
    function renderStudioOverview(){
        const box=$("studioProjectOverview"),recovered=overviewStatus==="recovered";if(!box||(!recovered&&overviewStatus!=="ready"))return;
        const q=($("studioProjectSearch")?.value||"").trim().toLowerCase(),filter=$("studioProjectFilter")?.value||"all";
        const rows=overviewRows.filter(r=>{const stage=overviewStage(r);return (filter==="all"||filter==="active"&&["approved","signed"].includes(stage)||filter==="inquiry"&&["pending","more_info"].includes(stage)||stage===filter)&&(!q||[r.name,r.service,r.event_type,r.event_date,recovered?r.location:inquiryOrigin(r)].some(v=>String(v||"").toLowerCase().includes(q)));});
        box.replaceChildren();const frag=document.createDocumentFragment();
        for(const r of rows){
            const canOpen=!recovered||contactProjectId(r.id)&&!!window.MonseContactSheet;
            const b=document.createElement(canOpen?"button":"div");if(canOpen)b.type="button";b.className="noir-project-row";
            const name=document.createElement("span"),initial=document.createElement("span"),info=document.createElement("span"),title=document.createElement("strong"),service=document.createElement("small");
            name.className="noir-project-name";initial.className="noir-initials";initial.setAttribute("aria-hidden","true");initial.textContent=String(r.name||"Client").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase();
            title.textContent=r.name||"Unnamed client";service.textContent=[r.service,r.event_type,recovered?r.location:inquiryOrigin(r)].filter(Boolean).join(" · ")||"Project";info.append(title,service);name.append(initial,info);
            const date=document.createElement("span");date.className="noir-project-date";date.textContent=r.event_date||"No date";
            const badge=document.createElement("span");const stage=overviewStage(r);badge.className="noir-project-status";badge.dataset.stage=stage;badge.textContent=stageLabel[stage]||folderLabel(stage,"Project");
            const next=document.createElement("span");
            next.className="contact-sheet-next";
            next.textContent=recovered?"View record":stage==="signed"?"Progress & payments":stage==="delivered"?"Delivery details":stage==="pending"||stage==="more_info"?"Review inquiry":"Review project";
            b.append(name,date,badge,next);if(!canOpen){frag.append(b);continue;}
            b.setAttribute("aria-label","Review "+title.textContent+" — "+badge.textContent);
            b.addEventListener("click",()=>{
                if(!signedIn||busy||leaving)return;
                closeArchiveDialog();
                if((recovered||window.MonseContactSheet?.isStrip())&&openContactSheet(r,recovered,b,title.textContent,badge.textContent))return;
                if(recovered)return;
                void selectProject(r.id);$("studioProjectReview")?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
            });frag.append(b);
        }
        if(!rows.length){const p=document.createElement("p");p.className="noir-empty";p.textContent=overviewRows.length?"No matching projects. Try another search or status.":recovered?"No recovered project records yet.":"No project requests yet.";frag.append(p);}
        if(recovered){
            const hint=document.createElement("p"),link=document.createElement("a");
            hint.className="command-empty studio-ux-state";hint.textContent="Recovered from Cloudflare · View only. ";
            link.href="client-records.html#projectCards";link.textContent="Open agreements and service details";hint.append(link);box.append(hint);
        }
        box.append(frag);text("studioOverviewResult",rows.length+" of "+overviewRows.length+(recovered?" recovered projects":" projects"));
    }
    $("studioProjectSearch")?.addEventListener("input",renderStudioOverview);
    $("studioProjectFilter")?.addEventListener("change",renderStudioOverview);
    const commandDate = value => {
        const date = new Date(value);
        return Number.isFinite(date.valueOf()) ? new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(date)+" CT" : "Date unavailable";
    };
    function setCommandCount(id,value){
        const el=$(id);if(!el)return;
        el.hidden=!Number.isInteger(value);
        text(id,el.hidden?"—":countLabel(value));
    }
    function commandEmpty(id, message, action) {
        const el=$(id); if(!el)return;
        const empty=document.createElement("p");empty.className="command-empty studio-ux-state";empty.textContent=message;
        if(action){const a=document.createElement("a");a.href=action.href;a.textContent=action.label;empty.append(a);}
        el.replaceChildren(empty);
    }
    function commandRecords(id, records, emptyMessage) {
        const el=$(id);if(!el)return;
        if(!records.length){commandEmpty(id,emptyMessage);return;}
        const frag=document.createDocumentFragment();
        for(const item of records.slice(0,3)){
            const row=document.createElement(item.open?"button":item.href?"a":"div");
            row.className="command-record";
            if(item.open){row.type="button";row.addEventListener("click",item.open);}
            else if(item.href)row.href=item.href;
            const copy=document.createElement("span"), title=document.createElement("strong"), sub=document.createElement("small");
            title.textContent=item.title||"Untitled";sub.textContent=item.sub||"";
            copy.append(title,sub);row.append(copy);
            if(item.status){const status=document.createElement("span");status.className="command-record-status";status.textContent=item.status;row.append(status);}
            frag.append(row);
        }
        el.replaceChildren(frag);
    }
    function commandProject(row) {
        return {title:row.name||"Unnamed client",sub:[row.service,row.event_type,inquiryOrigin(row)].filter(Boolean).join(" · ")||"Project",status:stageLabel[overviewStage(row)]||"Project",
            open:()=>{if(!signedIn||busy||leaving)return;closeArchiveDialog();void selectProject(row.id);$("studioProjectReview")?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});}};
    }
    async function refreshStudioUpcoming(){
        const token=++upcomingRequest;
        try{
            const s=await window.MonseAPI.deliveryClient();
            const r=await s.from("appointments").select("starts_at,projects(name,service)",{count:"exact"}).eq("status","confirmed").gt("starts_at",new Date().toISOString()).order("starts_at").limit(3);
            if(r.error)throw r.error;
            if(signedIn&&!leaving&&token===upcomingRequest){
                setCommandCount("studioUpcomingCount",r.count);
                const summaries=(r.data||[]).map(row=>{
                    const project=Array.isArray(row.projects)?row.projects[0]:row.projects;
                    return {title:project?.name||"Confirmed session",types:[project?.service].filter(Boolean),date:commandDate(row.starts_at),status:"Confirmed"};
                });
                ashRecordIndex.sessions=ashList(Number.isInteger(r.count)&&r.count===summaries.length?"ready":"partial",summaries);
                commandRecords("commandUpcomingRecords",summaries.map(row=>({title:row.title,sub:[...row.types,row.date].join(" · "),href:"#studioPlanner"})),"No upcoming sessions.");
            }
        }
        catch{if(signedIn&&!leaving&&token===upcomingRequest){ashRecordIndex.sessions=ashList("unavailable",[]);setCommandCount("studioUpcomingCount",null);commandEmpty("commandUpcomingRecords","Couldn’t check upcoming sessions.",{href:"admin.html?section=calendar#studioPlanner",label:"Open calendar"});}}
        finally{if(signedIn&&!leaving&&token===upcomingRequest)window.dispatchEvent(new Event("monse:studio-schedule-updated"));}
    }
    function updateStudioOverview(rows,archive){
        overviewRows=rows.slice();overviewStatus="ready";
        const inquiries=rows.filter(r=>["pending","more_info"].includes(overviewStage(r))),active=rows.filter(r=>["approved","signed"].includes(overviewStage(r))),delivered=rows.filter(r=>!!r.published);
        const ashProject=row=>({id:String(row.id||""),title:row.name||"Unnamed client",types:[row.service,row.event_type].filter(Boolean),
            date:row.event_date||"",status:stageLabel[overviewStage(row)]||"Project"});
        ashRecordIndex.projects=ashList("ready",rows.map(ashProject));
        ashRecordIndex.inquiries=ashList("ready",inquiries.map(ashProject));
        const galleryRows=[
            ...archive.rows.map(row=>({id:String(row.id||""),target:"delivery",title:row.title||"Untitled gallery",types:[],date:row.session_date||"",status:"Published"})),
            ...delivered.map(ashProject)
        ];
        ashRecordIndex.galleries=ashList(archive.failed?"partial":"ready",galleryRows);
        setCommandCount("studioInquiryCount",inquiries.length);
        setCommandCount("studioActiveCount",active.length);
        setCommandCount("studioGalleryCount",archive.failed?null:delivered.length+archive.rows.length);
        commandRecords("commandInquiryRecords",inquiries.map(commandProject),"No new inquiries.");
        commandRecords("commandActiveRecords",active.map(commandProject),"No active projects.");
        commandRecords("commandGalleryRecords",[
            ...archive.rows.map(g=>({title:g.title||"Untitled gallery",sub:[g.session_date,"Published"].filter(Boolean).join(" · "),href:"admin-deliveries.html?gallery="+encodeURIComponent(g.id)})),
            ...delivered.map(commandProject)
        ],"No delivered galleries.");
        if(archive.failed){
            const host=$("commandGalleryRecords");
            if(!archive.rows.length&&!delivered.length)commandEmpty("commandGalleryRecords","Couldn’t check gallery history.",{href:"admin-deliveries.html",label:"Open galleries"});
            else if(host){const hint=document.createElement("p");hint.className="command-empty";hint.textContent="Partial history. Some galleries couldn’t be checked.";host.prepend(hint);}
        }
        renderStudioOverview();void refreshStudioUpcoming();void window.MonseWorkflow?.refreshStudio();
    }
    document.querySelectorAll("[data-command-filter]").forEach(link=>link.addEventListener("click",()=>{
        const filter=$("studioProjectFilter"),search=$("studioProjectSearch");
        if(filter){filter.value=link.dataset.commandFilter;if(search)search.value="";renderStudioOverview();}
    }));
    async function loadProjects(projects) {

        message(

            "adminMessage",

            "Loading studio records..."

        );

        const rows = projects ?? await getProjects();
        const privateArchive = await getArchivedPrivateGalleries();

        if (!signedIn || leaving) return;
        updateStudioOverview(rows,privateArchive);

        /* REMEMBER OPEN FOLDERS */

        const expanded = new Set(

            Array.from(

                list?.querySelectorAll("details[open]") || [],

                folder => folder.dataset.archiveKey

            )

        );

        closeArchiveDialog();
        list?.replaceChildren();


        /* SEPARATE ACTIVE AND COMPLETED PROJECTS */

        const current = rows.filter(

            row => !isArchived(row) && row.status !== "cancelled"

        );
        const cancelled = rows.filter(row => row.status === "cancelled");

        const past = rows.filter(isArchived);

        text(

            "projectCount",

            `${current.length} CURRENT · ${cancelled.length} CANCELLED · ${past.length + privateArchive.rows.length} ARCHIVED`

        );

        show("listEmpty", false);

        text("inquiriesHeading", "STUDIO FILES");

        const description = list

            ?.closest("aside")

            ?.querySelector(".admin-muted");

        if (description) {

            description.textContent =

                "Open a current inquiry or browse your completed projects by service and event.";

        }


        /* An exact shortcut must never fall back to a different client's file. */

        const shortcut = new URLSearchParams(location.search).getAll("project");
        const explicit = shortcut.length > 0;
        const previouslySelected = selectedId === null ? null :
            rows.find(row => String(row.id) === String(selectedId));
        const fromShortcut = shortcut.length === 1 && /^[A-Za-z0-9_-]{1,100}$/.test(shortcut[0]) ?
            rows.find(row => String(row.id) === shortcut[0]) : null;
        const next = previouslySelected || (explicit ? fromShortcut : current[0] || past[0] || cancelled[0]);

        const includesNext = group => group.some(

            row => String(row.id) === String(next?.id)

        );


        /* CURRENT INQUIRIES FOLDER */

        const activeFolder = archiveFolder(

            "Current inquiries",

            current.length,

            "current",

            true

        );

        for (const row of current) {

            activeFolder.contents.append(

                projectCard(row)

            );

        }

        if (current.length) {

            list?.append(activeFolder.folder);

        }


        if (cancelled.length) {
            const folder = archiveFolder("Cancelled inquiries", cancelled.length, "cancelled", expanded.has("cancelled") || includesNext(cancelled));
            for (const row of cancelled) folder.contents.append(projectCard(row));
            list?.append(folder.folder);
        }

        /* ==========================================
           PAST CLIENTS FOLDER
           ========================================== */

        const archive = archiveFolder(

            "Archived galleries",

            past.length + privateArchive.rows.length,

            "archive",

            expanded.has("archive") || includesNext(past)

        );


        /* GROUP CLIENTS BY SERVICE AND EVENT TYPE */

        const groups = new Map();

        for (const row of past) {

            const service = folderLabel(

                row.service,

                "Other services"

            );

            const event = folderLabel(

                row.event_type,

                "Custom projects"

            );

            if (!groups.has(service)) {

                groups.set(service, new Map());

            }

            const events = groups.get(service);

            if (!events.has(event)) {

                events.set(event, []);

            }

            events.get(event).push(row);

        }


        /* CREATE SERVICE FOLDERS */

        for (

            const [service, events]

            of [...groups].sort(

                ([a], [b]) => a.localeCompare(b)

            )

        ) {

            const serviceRows = [...events.values()].flat();

            const serviceKey = JSON.stringify([service]);

            const section = archiveFolder(

                service,

                serviceRows.length,

                serviceKey,

                expanded.has(serviceKey) ||

                includesNext(serviceRows)

            );


            /* CREATE EVENT TYPE SUBFOLDERS */

            for (

                const [event, records]

                of [...events].sort(

                    ([a], [b]) => a.localeCompare(b)

                )

            ) {

                const eventKey = JSON.stringify([

                    service,

                    event

                ]);

                const category = archiveFolder(

                    event,

                    records.length,

                    eventKey,

                    expanded.has(eventKey) ||

                    includesNext(records)

                );


                /* ADD CLIENT RECORDS */

                for (const row of records) {

                    category.contents.append(

                        projectCard(row)

                    );

                }

                section.contents.append(

                    category.folder

                );

            }

            archive.contents.append(

                section.folder

            );

        }


        /* EMPTY ARCHIVE MESSAGE */

        if (!past.length && !privateArchive.rows.length && !privateArchive.failed) {

            const empty = document.createElement("p");

            empty.className = "admin-muted";

            empty.textContent = "No completed projects yet.";

            archive.contents.append(empty);

        }

        const privateFolder = archiveFolder(
            "Private galleries", privateArchive.rows.length, "archive-private",
            expanded.has("archive-private")
        );
        for (const gallery of privateArchive.rows) {
            const link = document.createElement("a");
            link.className = "admin-private-gallery";
            link.href = "admin-deliveries.html?gallery=" + encodeURIComponent(gallery.id);
            const title = document.createElement("strong");
            title.textContent = gallery.title || "Untitled gallery";
            const date = document.createElement("span");
            date.textContent = [gallery.session_date, "Published · Manage ↗"].filter(Boolean).join(" · ");
            link.append(title,date);
            privateFolder.contents.append(link);
        }
        if (privateArchive.failed || !privateArchive.rows.length) {
            const empty = document.createElement("p");
            empty.className = "admin-muted";
            empty.textContent = privateArchive.failed ? "Private galleries could not load. Open gallery management or refresh." : "No published private galleries yet.";
            privateFolder.contents.append(empty);
        }
        const manage = document.createElement("a");
        manage.className = "admin-private-gallery admin-private-gallery-all";
        manage.href = "admin-deliveries.html";
        manage.textContent = "Manage all private galleries ↗";
        privateFolder.contents.append(manage);
        archive.contents.append(privateFolder.folder);
        list?.append(archive.folder);


        /* DISPLAY ACTIVE CLIENT INFORMATION */

        if (next) {

            await selectProject(next.id);

        } else {

            version++;

            selectedId = null;

            resetProject();

            message("adminMessage", explicit ?
                "That project couldn’t be opened from this shortcut. Choose a project from the list or refresh Studio and try again." : "");

        }

    }


    /* ==========================================
       07 | PROJECT CONTROL AVAILABILITY
       ========================================== */

    function syncControls() {

        // Project shredding is not available on the current backend.

        const locked =

            !project || !!project.signed_at || project.status === "cancelled";

        $("approvalForm")

            ?.querySelectorAll(

                "input, textarea, select, button"

            )

            .forEach(el => {

                el.disabled = locked;

            });

        disable("requestInfoButton", locked);

        disable("declineButton", locked);

        disable(

            "appointmentFields",

            !appointmentEnabled || project?.status === "cancelled"

        );
        const mode = cancelMode();
        disable("cancelAppointment", !appointmentEnabled || !mode);
        text("cancelAppointment", mode === "inquiry" ? "CANCEL INQUIRY" : mode === "session" ? "CANCEL SESSION" : "NO ACTIVE SESSION");

        disable(

            "publishButton",

            !project?.signed_at ||

            !!project?.published

        );

    }


    /* ==========================================
       08 | EMAIL REMINDER STATUS
       ========================================== */

    function status(id, state, label) {

        text(

            id,

            label || state || "Not available"

        );

        if ($(id)) {

            $(id).dataset.status =

                state || "unknown";

        }

    }


    /* EMAIL REMINDER TYPES */

    const reminderFields = [

        [

            "emailWeekStatus",

            "week",

            "week_before"

        ],

        [

            "emailDayStatus",

            "day",

            "day_before"

        ],

        [

            "emailMorningStatus",

            "morning",

            "morning_of"

        ]

    ];


    /* REMINDER DELIVERY LABELS */

    const reminderLabels = {

        pending: "Pending",

        processing: "Sending",

        sent: "Accepted by mail server",

        failed: "Failed",

        skipped: "Skipped",

        cancelled: "Cancelled",

        unknown: "Send outcome unknown"

    };


    /* FORMAT REMINDER DATE AND TIME */

    function reminderDate(value, timezone) {

        if (!value) return "";

        const d = new Date(value);

        if (Number.isNaN(d.getTime())) {

            return "";

        }

        try {

            return d.toLocaleString("en-US", {

                timeZone:

                    timezone || "America/Chicago",

                month: "short",

                day: "numeric",

                year: "numeric",

                hour: "numeric",

                minute: "2-digit",

                timeZoneName: "short"

            });

        } catch {

            return "";

        }

    }


    /* ==========================================
       09 | APPOINTMENT AND EMAIL INFORMATION
       ========================================== */

    function renderSession(details) {

        appointmentRecord = details.appointment || null;
        const a = appointmentRecord || {};

        const prefs = details.email_preferences;

        const reminders = details.email_reminders;

        appointmentEnabled =

            details.capabilities?.appointments === true;


        /* CONFIRMED APPOINTMENT DETAILS */

        fill("sessionDate", a.date);

        fill("sessionTime", a.time);

        fill(

            "sessionTimezone",

            a.timezone || "America/Chicago"

        );

        fill("sessionLocation", a.location);


        /* VERIFY CLIENT EMAIL PREFERENCES */

        const known = reminderFields.every(

            ([, , key]) =>

                typeof prefs?.[key] === "boolean"

        );

        const count = known

            ? reminderFields.filter(

                ([, , key]) => prefs[key]

            ).length

            : 0;


        /* VERIFIED CLIENT EMAIL */

        text(

            "detailReminderEmail",

            details.reminder_email ? `${details.reminder_email} (booking email; reminders use current verified account email)` : "No booking email available"

        );


        /* CLIENT NOTIFICATION PREFERENCES */

        status(

            "emailConsentStatus",

            !known

                ? "unknown"

                : count

                ? "opted-in"

                : "opted-out",

            !known

                ? "Preferences unavailable"

                : `${count} of 3 reminders enabled`

        );


        /* EMAIL SERVICE AVAILABILITY */

        message(

            "emailServiceStatus",

            details.capabilities?.emailReminders === true

                ? "Automatic reminder checks configured. Live delivery and timing are not guaranteed."

                : "Automatic email service is not confirmed available."

        );


        /* INDIVIDUAL REMINDER DELIVERY STATUS */

        for (

            const [id, kind, key]

            of reminderFields

        ) {

            const r = reminders?.[kind];

            const state =

                r &&

                Object.hasOwn(

                    reminderLabels,

                    r.status

                )

                    ? r.status

                    : "unknown";

            const preference =

                !known

                    ? "Preference unavailable"

                    : prefs[key]

                    ? "Enabled"

                    : "Off";


            /* DISPLAY REMINDER STATUS */

            const label =

                r &&

                Object.hasOwn(

                    reminderLabels,

                    r.status

                )

                    ? reminderLabels[state]

                    : reminders &&

                      typeof reminders === "object"

                    ? "No delivery attempt yet"

                    : "Schedule unavailable";


            /* DISPLAY SCHEDULED OR SENT TIME */

            const when = reminderDate(

                state === "sent"

                    ? r?.sent_at

                    : r?.due_at,

                a.timezone

            );

            status(

                id,

                state,

                [

                    preference,

                    label,

                    when

                ].filter(Boolean).join(" · ")

            );

        }


        /* APPOINTMENT SERVICE AVAILABILITY */

        message(

            "appointmentStatus",

            appointmentEnabled

                ? (project?.status === "cancelled" ? "Inquiry cancelled. The record is retained." : a.status === "cancelled" ? "Session cancelled. Reschedule if needed, or cancel the unsigned inquiry." : !a.id ? "No confirmed session yet." : "")

                : "Scheduling is not connected yet."

        );


        /* ==========================================
           RETURNING CLIENT HISTORY
           ========================================== */

        const history = details.clientHistory;

        const container = $("clientHistoryList");

        container?.replaceChildren();

        text(

            "clientHistoryStatus",

            Array.isArray(history)

                ? history.length

                    ? `${history.length} previous session(s)`

                    : "No previous sessions."

                : "Client history is not connected yet."

        );

        if (Array.isArray(history)) {

            for (const session of history) {

                const item =

                    document.createElement("div");

                item.className =

                    "admin-file-item";

                item.textContent = [

                    session.service || "Session",

                    session.event_date,

                    session.status

                ].filter(Boolean).join(" · ");

                container?.append(item);

            }

        }

    }


    /* ==========================================
       10 | OPEN INDIVIDUAL CLIENT PROJECT
       ========================================== */

    function describeSelectedProject(row){
        const stage=row.status==="cancelled"?"cancelled":overviewStage(row),closed=["delivered","declined","cancelled"].includes(stage);
        const heading=$("studioCurrentProjectTitle"),next=$("studioCurrentProjectNext");
        if(heading)heading.textContent=row.name||"Selected project";
        text("studioCurrentProjectState",[stageLabel[stage]||"Project",row.service].filter(Boolean).join(" · "));
        if(next){
            next.href=stage==="delivered"?"#deliveryHeading":stage==="signed"?"#productionAdmin":"#projectTitle";
            next.textContent=closed?(stage==="delivered"?"Review delivery":"Review project"):
              stage==="signed"?"Review progress and payments":stage==="approved"?"Review agreement and session":"Review inquiry";
        }
    }
    $("studioCurrentProjectNext")?.addEventListener("click",event=>{
        const button=event.currentTarget;
        const target=$(button.getAttribute("href").slice(1));
        if(target&&!target.closest("[hidden]"))return;
        event.preventDefault();const details=$("projectTitle");
        if(details){details.tabIndex=-1;details.focus({preventScroll:true});details.scrollIntoView({block:"start",behavior:"instant"});}
    });

    async function selectProject(id) {

        if (!signedIn || leaving) return;

        const request = ++version;

        selectedId = id;

        resetProject();

        message(

            "adminMessage",

            "Loading project details..."

        );

        try {

            const details = await api(pathFor(id));

            if (

                !signedIn ||

                leaving ||

                request !== version

            ) return false;

            if (

                !details.project ||

                String(details.project.id) !== String(id)

            ) {

                throw new Error(

                    "Project details are unavailable."

                );

            }

            project = details.project;
            text("detailOrigin", inquiryOrigin(project));
            const serviceCategory=service=>{const value=String(service||"").toLowerCase();return /video|film/.test(value)?"videography":/graphic|brand/.test(value)?"graphic-design":/web/.test(value)?"web-design":"photography";};
            fill("projectPublishCategory",project.portfolio_category||serviceCategory(project.service));
            disable("projectPublishCategory",!!project.published);
            const portfolioLink = $("projectPortfolioLink");
            if (portfolioLink) {
                portfolioLink.href = "portfolio-admin.html?source=project&gallery=" + encodeURIComponent(id);
                show("projectPortfolioLink", !!(project.published && project.signed_at));
            }


            /* CLIENT INFORMATION */

            const fields = {

                detailName: "name",

                detailEmail: "email",

                detailService: "service",

                detailEvent: "event_type",

                detailDate: "event_date",

                detailLocation: "event_location",
                detailAddress: "event_address",

                detailMessage: "message",

                detailInspiration: "inspiration"

            };

            for (

                const [key, field]

                of Object.entries(fields)

            ) {

                text(key, field==="event_date" && project.event_date_end ? project.event_date+" to "+project.event_date_end : project[field]);

            }

            text(

                "projectTitle",

                project.name || "PROJECT REVIEW"

            );


            /* PROJECT STATUS */

            const state = String(

                project.status || "pending"

            );

            text(

                "projectStatus",

                state.toUpperCase()

            );

            if (/^[a-z_]+$/.test(state)) {

                $("projectStatus")

                    ?.classList.add(`status-${state}`);

            }


            /* CLIENT EMAIL LINK */

            if (

                /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/

                    .test(project.email || "") &&

                $("detailEmail")

            ) {

                $("detailEmail").href =

                    `mailto:${project.email}`;

            }


            /* PINTEREST INSPIRATION */

            try {

                const url =

                    new URL(project.pinterest);

                if (

                    url.protocol === "https:" &&

                    !url.username &&

                    !url.password &&

                    $("detailPinterest")

                ) {

                    $("detailPinterest").href =

                        url.href;

                    show("detailPinterest", true);

                }

            } catch {

                // No valid inspiration link.

            }


            /* CONTRACT INFORMATION */

            terms.forEach(id => {

                fill(id, project[id]);

            });

            if (project.contract_text && $("contractLink")) {
                $("contractLink").href = "#";
                show("contractLink", true);
            }


            /* ELECTRONIC SIGNATURE */

            const date = new Date(project.signed_at);

            text(

                "signatureStatus",

                project.signed_at

                    ? `Signed by ${

                        project.signed_name || "client"

                    } on ${

                        Number.isNaN(date.getTime())

                            ? "recorded date"

                            : date.toLocaleString()

                    }`

                    : "Awaiting signature"

            );


            /* CLIENT GALLERY STATUS */

            text(

                "galleryStatus",

                project.published

                    ? "Published"

                    : "Not published"

            );


            /* DISPLAY SESSION AND EMAIL INFORMATION */

            renderSession(details);

            renderFiles(

                Array.isArray(details.files)

                    ? details.files

                    : [],

                id

            );

            syncControls();


            /* HIGHLIGHT ACTIVE PROJECT */

            list?.querySelectorAll(

                ".admin-project-item"

            ).forEach(button => {

                const active =

                    button.dataset.projectId === String(id);

                button.classList.toggle(

                    "active",

                    active

                );

                button.setAttribute(

                    "aria-pressed",

                    String(active)

                );


                /* AUTOMATICALLY OPEN ACTIVE PROJECT FOLDERS */

                if (active) {

                    let folder = button.closest("details");

                    while (folder) {

                        folder.open = true;

                        folder = folder.parentElement

                            ?.closest("details");

                    }

                }

            });

            show("emptySelection", false);

            show("projectPanel", true);
            describeSelectedProject(project);
            window.dispatchEvent(new Event("monse-selected-project-change"));
            window.MonseFollowUp?.setProject(project);
            window.MonseProduction?.loadAdmin(id);
            window.MonseWorkflow?.review(id);

            message("adminMessage");

            return true;

        } catch (error) {

            if (

                signedIn &&

                !leaving &&

                request === version

            ) {

                resetProject();

                message(

                    "adminMessage",

                    error.message,

                    true

                );

            }

            return false;

        }

    }


    function saveAgreement(record) {
        if (!record?.contract_text) return;
        const agreement = record.signed_at && record.signature_contract_text
            ? record.signature_contract_text : record.contract_text;
        const signature = record.signed_at
            ? "\n\nSIGNATURE RECORD\nSigned by: " + (record.signed_name || "Client") + "\nSigned at: " + record.signed_at
            : "\n\nSignature status: Awaiting signature";
        const content = agreement + signature;
        const view = window.open("", "_blank");
        if (!view) {
            // Preserve an accessible text export if the browser blocks the print window.
            const url = URL.createObjectURL(new Blob([content], {type:"text/plain;charset=utf-8"}));
            const link = document.createElement("a");
            link.href = url;
            link.download = "Monse-Media-Agreement.txt";
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            return;
        }
        view.opener = null;
        const doc = view.document;
        doc.title = "Monse Media Agreement";
        const style = doc.createElement("style");
        style.textContent = "@page{size:letter;margin:0.8in}body{margin:32px auto;max-width:720px;padding:0 24px;color:#191817;font:14px/1.65 Georgia,serif}h1{font-size:26px;color:#852a32;border-bottom:1px solid #852a32;padding-bottom:14px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}button{font:inherit;padding:10px 16px;background:#852a32;color:white;border:0;cursor:pointer}@media print{body{margin:0;max-width:none;padding:0}button,p.print-hint{display:none}}";
        doc.head.append(style);
        const heading = doc.createElement("h1");
        heading.textContent = "Monse Media | Project Agreement";
        const button = doc.createElement("button");
        button.type = "button";
        button.textContent = "Print / Save as PDF";
        button.addEventListener("click", () => view.print());
        const hint = doc.createElement("p");
        hint.className = "print-hint";
        hint.textContent = "Choose Save as PDF in your browser's print dialog. Close this private document when finished.";
        const terms = doc.createElement("pre");
        terms.textContent = content;
        doc.body.replaceChildren(heading, button, hint, terms);
        view.focus();
    }

    $("contractLink")?.addEventListener("click", event => {
        event.preventDefault();
        if (ready() && project?.contract_text) saveAgreement(project);
    });

    /* ==========================================
       11 | PROJECT APPROVAL AND CONTRACTS
       ========================================== */

    async function decide(decision, buttonId) {

        if (!ready() || project.signed_at) return;

        const id = selectedId;

        const payload = { decision };


        /* COLLECT CONTRACT TERMS */

        if (decision === "approved") {

            for (const field of terms) {

                payload[field] =

                    $(field)?.value.trim() || "";

                if (payload[field].length > 2000) {

                    return message(

                        "adminMessage",

                        "Each contract field must be 2,000 characters or fewer.",

                        true

                    );

                }

                if (!payload[field]) {

                    return message(

                        "adminMessage",

                        `Complete ${field.replaceAll("_", " ")} first.`,

                        true

                    );

                }

            }

        }


        /* SUBMIT PROJECT DECISION */

        await run(

            buttonId,

            "SAVING...",

            async () => {

                const result = await api(

                    pathFor(id, "/decision"),

                    "POST",

                    payload

                );

                if (

                    String(result?.project?.id) !== String(id) ||

                    result.project.status !== decision

                ) {

                    throw new Error(

                        "Project update could not be confirmed."

                    );

                }

                await loadProjects();

                if (signedIn && project) {

                    message(

                        "adminMessage",

                        "Project updated successfully."

                    );

                }

            }

        );

    }


    /* ACCEPT PROJECT */

    $("approvalForm")?.addEventListener(

        "submit",

        event => {

            event.preventDefault();

            void decide(

                "approved",

                "approveButton"

            );

        }

    );


    /* REQUEST MORE INFORMATION */

    $("requestInfoButton")?.addEventListener(

        "click",

        () => {

            void decide(

                "more_info",

                "requestInfoButton"

            );

        }

    );


    /* DECLINE PROJECT */

    $("declineButton")?.addEventListener(

        "click",

        () => {

            if (

                ready() &&

                confirm("Decline this project?")

            ) {

                void decide(

                    "declined",

                    "declineButton"

                );

            }

        }

    );


    /* ==========================================
       12 | CONFIRM OR RESCHEDULE APPOINTMENT
       ========================================== */

    $("appointmentForm")?.addEventListener(

        "submit",

        event => {

            event.preventDefault();

            if (

                !ready() ||

                !appointmentEnabled || project?.status === "cancelled"

            ) return;

            const [

                date,

                time,

                timezone,

                location

            ] = appointmentFields.map(id =>

                $(id)?.value.trim()

            );


            /* VALIDATE SESSION DETAILS */

            if (

                !date ||

                !time ||

                !timezone ||

                !location

            ) {

                return message(

                    "appointmentStatus",

                    "Complete all session fields.",

                    true

                );

            }


            /* VALIDATE TIME ZONE */

            try {

                new Intl.DateTimeFormat(

                    "en-US",

                    { timeZone: timezone }

                );

            } catch {

                return message(

                    "appointmentStatus",

                    "Enter a valid time zone, e.g. America/Chicago.",

                    true

                );

            }

            const id = selectedId;


            /* SAVE APPOINTMENT */

            void run(

                "saveAppointment",

                "SAVING...",

                async () => {

                    const result = await api(

                        pathFor(id, "/appointment"),

                        "POST",

                        {

                            date,

                            time,

                            timezone,

                            location

                        }

                    );

                    if (result?.ok !== true) {

                        throw new Error(

                            "Appointment update could not be confirmed."

                        );

                    }

                    if (await selectProject(id)) {
                        void refreshStudioUpcoming();

                        message(

                            "appointmentStatus",

                            "Session details saved."

                        );

                    }

                },

                "appointmentStatus"

            );

        }

    );


    /* ==========================================
       13 | CANCEL APPOINTMENT
       ========================================== */

    $("cancelAppointment")?.addEventListener(

        "click",

        () => {

            const mode = cancelMode();
            if (

                !ready() ||

                !appointmentEnabled || !mode ||

                !confirm(

                    mode === "inquiry" ? "Cancel this inquiry? Its quote and payment history will be retained; no refunds are issued automatically." : "Cancel this session and its pending reminders? The inquiry and agreement remain available for rescheduling."

                )

            ) return;

            const id = selectedId;

            void run(

                "cancelAppointment",

                "CANCELLING...",

                async () => {

                    const result = await api(

                        pathFor(id, "/appointment/cancel"),

                        "POST",

                        {mode}

                    );

                    if (result?.ok !== true) {

                        throw new Error(

                            "Cancellation could not be confirmed."

                        );

                    }

                    await loadProjects();
                    if (String(selectedId) === String(id) && project) {
                        void refreshStudioUpcoming();

                        message(

                            "appointmentStatus",

                            mode === "inquiry" ? "Inquiry cancelled. Records retained." : "Session cancelled."

                        );

                    }

                },

                "appointmentStatus"

            );

        }

    );


    /* ==========================================
       14 | PRIVATE CLIENT FILES
       ========================================== */

    function renderFiles(files, id) {

        const container = $("projectFiles");

        if (!container) return;

        container.replaceChildren();

        if (!files.length) {

            container.textContent =

                "No uploaded files yet.";

            return;

        }


        /* DISPLAY UPLOADED FILES */

        for (const file of files) {

            const button =

                document.createElement("button");

            button.type = "button";

            button.className =

                "admin-button-outline";

            button.textContent =

                `${file.kind==="reference"?"INSPIRATION":"DOWNLOAD"}: ${file.filename || "Untitled file"}`;


            /* PRIVATE FILE DOWNLOAD */

            button.addEventListener(

                "click",

                async () => {

                    if (

                        !ready() ||

                        button.disabled

                    ) return;

                    const currentVersion = version;

                    button.disabled = true;

                    try {

                        const result = await api(

                            pathFor(id, "/download-link"),

                            "POST",

                            {

                                fileId: file.id

                            }

                        );

                        if (

                            !signedIn ||

                            leaving ||

                            currentVersion !== version

                        ) return;


                        /* VERIFY DOWNLOAD ADDRESS */

                        if (

                            typeof result.url !== "string" ||

                            !result.url

                        ) {

                            throw new Error(

                                "Download unavailable."

                            );

                        }

                        window.location.assign(window.MonseAPI.privateURL(result.url));

                    } catch (error) {

                        if (

                            signedIn &&

                            currentVersion === version

                        ) {

                            message(

                                "adminMessage",

                                error.message,

                                true

                            );

                        }

                    } finally {

                        button.disabled = false;

                    }

                }

            );

            container.append(button);

        }

    }


    /* ==========================================
       15 | UPLOAD CLIENT DELIVERABLES
       ========================================== */

    $("uploadForm")?.addEventListener(

        "submit",

        event => {

            event.preventDefault();

            if (!ready()) return;

            const files = Array.from(

                $("deliveryFiles")?.files || []

            );


            /* VALIDATE NUMBER OF FILES */

            if (

                !files.length ||

                files.length > 12

            ) {

                return message(

                    "adminMessage",

                    "Choose 1–12 files per upload.",

                    true

                );

            }


            /* VALIDATE FILE SIZE AND TYPE */

            if (files.some(file =>

                !file.size ||

                file.size > 50 * 1024 * 1024 ||

                !/\.(jpe?g|png|webp|gif|mp4|mov|pdf)$/i

                    .test(file.name)

            )) {

                return message(

                    "adminMessage",

                    "Remove empty, unsupported or over-50 MB files.",

                    true

                );

            }

            const id = selectedId;

            const data = new FormData();

            files.forEach(file => {

                data.append("files", file);

            });


            /* UPLOAD PRIVATE FILES */

            void run(

                "uploadButton",

                "UPLOADING...",

                async () => {

                    const result = await api(

                        pathFor(id, "/files"),

                        "POST",

                        data

                    );

                    if (

                        result?.ok !== true ||

                        result.count !== files.length

                    ) {

                        throw new Error(

                            "Upload could not be fully confirmed. Refresh before retrying."

                        );

                    }

                    await selectProject(id);

                    if (signedIn && project) {

                        message(

                            "adminMessage",

                            "Upload complete."

                        );

                    }

                }

            );

        }

    );


    /* ==========================================
       16 | PUBLISH PRIVATE CLIENT GALLERY
       ========================================== */

    $("publishButton")?.addEventListener(

        "click",

        () => {

            if (

                !ready() ||

                !project.signed_at ||

                project.published ||

                !confirm(

                    "Publish the finished client gallery?"

                )

            ) return;

            const id = selectedId;

            void run(

                "publishButton",

                "PUBLISHING...",

                async () => {

                    const result = await api(

                        pathFor(id, "/publish"),

                        "POST",

                        {portfolio_category:$("projectPublishCategory").value}

                    );

                    if (result?.ok !== true) {

                        throw new Error(

                            "Publication could not be confirmed."

                        );

                    }


                    /* AUTOMATICALLY MOVE TO PAST CLIENTS */

                    await loadProjects();

                    if (signedIn && project) {

                        message(

                            "adminMessage",

                            "Client gallery published."

                        );

                    }

                }

            );

        }

    );


    /* ==========================================
       17 | REFRESH ADMIN DASHBOARD
       ========================================== */

    $("refreshProjects")?.addEventListener(

        "click",

        () => {

            if (signedIn) {

                void run(

                    "refreshProjects",

                    "REFRESHING...",

                    () => nativeMode ? refreshStudioRecords() : loadProjects()

                );

            }

        }

    );


    /* Independent owner identity never depends on project requests. Existing
       Supabase data login remains a separate, optional migration bridge. */
    async function refreshStudioRecords() {
        const generation=loginGeneration, attempt=++projectRefresh;
        const current=()=>signedIn&&!leaving&&generation===loginGeneration&&attempt===projectRefresh;
        try {
            const rows=await getProjects();
            if(!current())return;
            await loadProjects(rows);
            if(current()){show("studioDataConnection",false);message("studioDataStatus","");}
        } catch {
            if(!current())return;
            version++;selectedId=null;resetProject();closeArchiveDialog();list?.replaceChildren();
            overviewRows=[];overviewStatus="unavailable";ashRecordIndex={};upcomingRequest++;
            text("projectCount","RECORDS UNAVAILABLE");
            for(const id of ["studioInquiryCount","studioUpcomingCount","studioActiveCount","studioGalleryCount"])setCommandCount(id,null);
            commandEmpty("studioProjectOverview","Existing project records aren’t available.",{href:"#studioDataConnection",label:"Check existing records connection"});text("studioOverviewResult","");
            for(const id of ["commandInquiryRecords","commandUpcomingRecords","commandActiveRecords","commandGalleryRecords"])commandEmpty(id,"Existing records aren’t available.",{href:"#studioDataConnection",label:"Check connection"});
            show("listEmpty",false);show("studioDataConnection",true);
            message("studioDataStatus","Your Studio login works. Checking Cloudflare for recovered projects…");
            try{
                const response=await fetch("/api/client-records",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
                    headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"owner-project-summary"}),signal:controller.signal});
                const data=await response.json();
                if(!response.ok||data?.ok!==true||!Array.isArray(data.projects))throw Error("Recovered projects unavailable.");
                if(!current())return;
                overviewRows=data.projects.map(r=>({...r,signed_at:r.signed?"recorded":null}));
                overviewStatus="recovered";
                renderStudioOverview();
                text("projectCount",overviewRows.length+" RECOVERED");
                const recoveredLink={href:"admin.html?section=business#studioProjects",label:"View recovered projects"};
                commandEmpty("commandInquiryRecords","Live inquiry status couldn’t be checked.",recoveredLink);
                commandEmpty("commandActiveRecords","Live project status couldn’t be checked.",recoveredLink);
                commandEmpty("commandUpcomingRecords","The old schedule couldn’t be checked.",{href:"admin.html?section=calendar#studioPlanner",label:"Open calendar"});
                commandEmpty("commandGalleryRecords","Old gallery downloads couldn’t be checked.",{href:"client-records.html",label:"Open recovered records"});
                message("studioDataStatus","Recovered projects are in Projects. Some older editing tools still use the original connection.");
                message("adminMessage","Recovered projects are view only here. No data was changed.");
            }catch{
                if(!current())return;
                message("studioDataStatus","Studio is signed in, but neither project list could be loaded. Try Retry records.");
                message("adminMessage","Project records could not be loaded. No data was changed.",true);
            }
        }
    }
    $("studioDataLogin")?.addEventListener("submit",event=>{
        event.preventDefault();if(!nativeMode||!signedIn||leaving||busy)return;
        const email=$("studioDataEmail")?.value.trim(),password=$("studioDataPassword")?.value;
        fill("studioDataPassword");if(!email||!password)return;
        void run("studioDataConnect","CONNECTING...",async()=>{
            const result=await window.MonseAPI.request("/api/admin/login","POST",{email,password});
            if(!result?.ok)throw Error("Existing owner data connection could not be confirmed.");
            // Reload owner modules so all existing records and rights are reverified.
            location.reload();
        },"studioDataStatus");
    });
    $("studioDataRetry")?.addEventListener("click",()=>{if(nativeMode&&signedIn&&!busy)void run("studioDataRetry","CHECKING...",refreshStudioRecords,"studioDataStatus");});

    /* ==========================================
       18 | ADMINISTRATOR LOGIN
       ========================================== */

    login?.addEventListener(

        "submit",

        event => {

            event.preventDefault();

            if (

                !base ||

                busy ||

                signedIn ||

                $("loginButton")?.disabled

            ) return;

            const email =

                $("adminEmail")?.value.trim();

            const password =

                $("adminPassword")?.value;

            if (!email || !password) {

                return message(

                    "loginStatus",

                    "Enter your email and password.",

                    true

                );

            }


            /* VERIFY ADMIN CREDENTIALS */

            void run(

                "loginButton",

                "SIGNING IN...",

                async () => {

                    fill("adminPassword");

                    if(nativeMode){
                        const result=await window.MonseStudioAuth.login(email,password);
                        if(result.authenticated!==true)throw Error("Studio sign-in could not be confirmed.");
                        setSignedIn(true);message("loginStatus");void refreshStudioRecords();return;
                    }

                    const result = await api(

                        "/api/admin/login",

                        "POST",

                        {

                            email,

                            password

                        }

                    );

                    if (result?.ok !== true) {

                        throw new Error(

                            "Sign-in could not be confirmed."

                        );

                    }


                    /* VERIFY ADMIN SESSION */

                    const rows = await getProjects();

                    setSignedIn(true);

                    message("loginStatus");

                    await loadProjects(rows);

                },

                "loginStatus"

            );

        }

    );



    /* Optional platform passkeys; never silently hide setup when a
       secondary availability request fails. The API still enforces all auth. */
    function syncPasskeyEntry(){
        const supported=!!window.MonsePasskeys?.supported();
        show("studioSettingsOpen",signedIn);
        show("studioPasskeyEntry",signedIn&&nativeMode);
        show("studioPasskeyLoginOptions",!signedIn&&nativeMode);
        show("studioPasskeyLogin",!signedIn&&nativeMode&&supported);
        show("studioPasskeyBrowserHelp",!signedIn&&nativeMode&&!supported);
        if(!supported)text("studioPasskeyBrowserHelp",window.MonsePasskeys?"To create or use a passkey, open Studio directly in Safari or Chrome on your device.":"Passkey controls did not load. Refresh Studio; your password remains available.");
    }
    $("studioPasskeySetup")?.addEventListener("click",()=>{
        if(!nativeMode||signedIn||busy||leaving)return;
        openSecurityWhenSignedIn=true;
        message("loginStatus","Sign in with your Studio password first. Sign-in security will open automatically.");
        ($("adminEmail")?.value.trim()?$("adminPassword"):$("adminEmail"))?.focus();
    });
    $("studioPasskeyLogin")?.addEventListener("click",()=>{
        if(!nativeMode||signedIn||busy||leaving||!window.MonsePasskeys?.supported())return;
        void run("studioPasskeyLogin","VERIFYING DEVICE…",async()=>{
            const r=await window.MonsePasskeys.login();
            if(r.authenticated!==true)throw Error("Passkey sign-in could not be confirmed.");
            fill("adminPassword");setSignedIn(true);message("loginStatus");void refreshStudioRecords();
        },"loginStatus");
    });
    const settingsDialog=$("studioSettingsDialog");
    const passkeyDialog=$("studioPasskeyDialog");
    function openStudioSettings(){
        if(!signedIn||leaving||!settingsDialog||settingsDialog.open||passkeyDialog?.open)return;
        settingsDialog.showModal();
    }
    $("studioSettingsOpen")?.addEventListener("click",openStudioSettings);
    $("studioSettingsClose")?.addEventListener("click",()=>settingsDialog?.close());
    $("studioSettingsDesktop")?.addEventListener("click",e=>{
        if(!signedIn||leaving){e.preventDefault();return;}
        if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
        e.preventDefault();settingsDialog?.close();
        if(location.hash!=="#desktopToolbar")location.hash="desktopToolbar";
        else history.replaceState(null,"","?section=overview#desktopToolbar");
        // Trigger the existing route handler even if the anchor was already selected.
        window.dispatchEvent(new Event("hashchange"));
        if($("desktopCustomize")?.getAttribute("aria-expanded")==="false")$("desktopCustomize").click();
        $("desktopToolbar")?.scrollIntoView({block:"start",behavior:"instant"});
    });
    function keyMessage(value,error=false){
        const el=$("studioPasskeyStatus");if(el){el.textContent=value;el.classList.toggle("passkey-error",error);}
    }
    function clearKeyPassword(){fill("studioPasskeyPassword");fill("studioPasskeyRevokePassword");}
    function cancelRemove(){revokeKey=null;show("studioPasskeyRevoke",false);show("studioPasskeyEnroll",!!window.MonsePasskeys?.supported());fill("studioPasskeyRevokePassword");}
    function renderKeys(keys){
        const root=$("studioPasskeyList");if(!root)return;
        root.replaceChildren();
        if(!keys.length){const p=document.createElement("p");p.textContent="No passkeys registered yet.";root.append(p);}
        for(const k of keys){
            const row=document.createElement("div");row.className="passkey-row";
            const info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("small");
            name.textContent=k.label;meta.textContent="Added "+new Date(k.created_at).toLocaleDateString()+(k.last_used_at?" · Last used "+new Date(k.last_used_at).toLocaleDateString():"");
            info.append(name,meta);const b=document.createElement("button");b.type="button";b.className="admin-button-outline";b.textContent="Remove";
            b.addEventListener("click",()=>{if(passkeyBusy)return;revokeKey=k.id;show("studioPasskeyEnroll",false);show("studioPasskeyRevoke",true);$("studioPasskeyRevokePrompt").textContent="Remove "+k.label+"? All Studio sessions will end. You can sign back in with your password.";fill("studioPasskeyPassword");$("studioPasskeyRevokePassword")?.focus();});
            row.append(info,b);root.append(row);
        }
    }
    async function keyTask(button,work){
        if(!signedIn||!nativeMode||passkeyBusy||leaving)return;
        passkeyBusy=true;button&&(button.disabled=true);keyMessage("");
        try{await work();}catch(e){keyMessage(e.message,true);}
        finally{passkeyBusy=false;button&&(button.disabled=false);clearKeyPassword();}
    }
    function openPasskeyDialog(){
        if(!nativeMode||!signedIn||leaving||!passkeyDialog||passkeyDialog.open)return;
        if(settingsDialog?.open)settingsDialog.close();
        cancelRemove();clearKeyPassword();$("studioPasskeyList")?.replaceChildren();
        passkeyDialog.showModal();
        if(!window.MonsePasskeys){keyMessage("Passkey controls did not load. Refresh Studio to try again.",true);return;}
        void keyTask(null,async()=>{keyMessage("Loading passkeys…");const v=await window.MonsePasskeys.list();renderKeys(v.keys);keyMessage(window.MonsePasskeys.supported()?"":"This browser can manage saved passkeys but cannot create a new one. Open Studio directly in Safari or Chrome.");});
    }
    $("studioPasskeyManage")?.addEventListener("click",openPasskeyDialog);
    $("studioPasskeyClose")?.addEventListener("click",()=>{if(!passkeyBusy)passkeyDialog?.close();});
    passkeyDialog?.addEventListener("cancel",e=>{if(passkeyBusy)e.preventDefault();});
    passkeyDialog?.addEventListener("close",()=>{clearKeyPassword();cancelRemove();});
    $("studioPasskeyCancelRemove")?.addEventListener("click",()=>{if(!passkeyBusy)cancelRemove();});
    $("studioPasskeyEnroll")?.addEventListener("submit",e=>{
        e.preventDefault();if(passkeyBusy)return;
        const password=$("studioPasskeyPassword").value,name=$("studioPasskeyLabel").value;
        fill("studioPasskeyPassword");
        void keyTask($("studioPasskeyAdd"),async()=>{
            const v=await window.MonsePasskeys.register(password,name);renderKeys(v.keys);fill("studioPasskeyLabel");keyMessage("Passkey added. You can use it the next time you sign in.");
        });
    });
    $("studioPasskeyRevoke")?.addEventListener("submit",e=>{
        e.preventDefault();if(!revokeKey||passkeyBusy)return;
        const id=revokeKey,password=$("studioPasskeyRevokePassword").value;fill("studioPasskeyRevokePassword");
        void keyTask($("studioPasskeyRemove"),async()=>{
            const v=await window.MonsePasskeys.revoke(id,password);
            if(!v.signInAgain)throw Error("Removal could not be confirmed.");
            passkeyDialog.close();setSignedIn(false);message("loginStatus","Passkey removed. Sign in again with your password.");
        });
    });

    /* ==========================================
       19 | ADMINISTRATOR LOGOUT
       ========================================== */

    $("logoutButton")?.addEventListener(

        "click",

        () => {

            if (!signedIn || busy) return;

            void run(

                "logoutButton",

                "SIGNING OUT...",

                async () => {

                    try {

                        if(nativeMode){
                            await window.MonseStudioAuth.logout();
                            setSignedIn(false);login?.reset();
                            message("loginStatus","You have signed out of Studio.");
                            // Close the separate existing-data session if it is reachable.
                            void window.MonseAPI.request("/api/admin/logout","POST",{}).catch(()=>{});
                            return;
                        }

                        const result = await api(

                            "/api/admin/logout",

                            "POST",

                            {}

                        );

                        if (result?.ok !== true) {

                            throw new Error(

                                "Logout could not be confirmed."

                            );

                        }

                        setSignedIn(false);

                        login?.reset();

                        message(

                            "loginStatus",

                            "You have signed out."

                        );

                    } catch {

                        setSignedIn(false);

                        message(

                            "loginStatus",

                            "Dashboard closed, but server logout was not confirmed. Reconnect to end your session.",

                            true

                        );

                    }

                }

            );

        }

    );


    /* ==========================================
       20 | INITIALIZE ADMIN DASHBOARD
       ========================================== */

    async function initialize() {

        setSignedIn(false);

        if (

            !login ||

            !$("workspace") ||

            !list

        ) return;


        /* VERIFY BACKEND ADDRESS */

        try {

            base = new URL(window.location.origin);

            const localhost =

                base.protocol === "http:" &&

                [

                    "localhost",

                    "127.0.0.1",

                    "[::1]"

                ].includes(base.hostname);

            if (

                base.protocol !== "https:" &&

                !localhost

            ) {

                throw new Error(

                    "Use an HTTPS backend or a local development server."

                );

            }

            if(!window.MonseStudioAuth) throw new Error("Studio sign-in service unavailable.");
            const auth=await window.MonseStudioAuth.status();
            nativeMode=auth.mode==="independent";
            text("studioLoginMode",nativeMode?"Private Studio sign-in · independent of existing records":"Legacy owner sign-in · independent access is not configured yet");
            if(nativeMode){
                // Show setup once independent password auth is confirmed.
                // Passkey API failures are shown inside the controls, not hidden.
                syncPasskeyEntry();
                if(auth.authenticated){setSignedIn(true);void refreshStudioRecords();}
                else if(openSecurityWhenSignedIn)message("loginStatus","Sign in with your Studio password first. Sign-in security will open automatically.");
                return;
            }
            if (!window.MonseAPI?.isConfigured()) { throw new Error("Existing account connection unavailable."); }

        } catch (error) {

            base = null;

            disable("loginButton", true);

            message(

                "loginStatus",

                error.message,

                true

            );

            return;

        }


        /* CHECK EXISTING ADMIN SESSION */

        await run(

            "loginButton",

            "CHECKING SESSION...",

            async () => {

                try {

                    const rows = await getProjects();

                    setSignedIn(true);

                    await loadProjects(rows);

                } catch (error) {

                    setSignedIn(false);

                    if (error.status !== 401) {

                        message(

                            "loginStatus",

                            error.message,

                            true

                        );

                    }

                }

            },

            "loginStatus"

        );

    }


    /* ==========================================
       21 | PRIVATE DASHBOARD SECURITY
       ========================================== */

    window.addEventListener(

        "pagehide",

        () => {

            leaving = true;

            controller.abort();

            setSignedIn(false);

            login?.reset();

        }

    );


    /* REVERIFY ACCESS AFTER BACK NAVIGATION */

    window.addEventListener(

        "pageshow",

        event => {

            if (event.persisted) {

                window.location.reload();

            }

        }

    );


    /* START ADMIN DASHBOARD */

    void initialize();

});


/* ==========================================
   END OF MONSE MEDIA ADMIN.JS
   ========================================== */

