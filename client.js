/* ==========================================
   MONSE MEDIA | CLIENT.JS
   Private Client Portal
   Accounts, Contracts & Creative Galleries
   Requires: supabase.js
   ========================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {

    const API = window.MonseAPI;
    const controller = new AbortController();
    const $ = id => document.getElementById(id);

    const token = new URLSearchParams(
        location.hash.slice(1)
    ).get("token") || "";

    const accountProjectId = new URLSearchParams(
        location.search
    ).get("project") || "";

    const accountMode = !token && !!accountProjectId;

    let base;
    let project = null;
    let busy = false;
    let expired = false;
    let leaving = false;


    /* ==========================================
       01 | PROJECT STATUS LABELS
       ========================================== */

    const labels = {

        pending: "AWAITING REVIEW",

        more_info: "MORE INFORMATION REQUESTED",

        approved: "PROJECT ACCEPTED",

        signed: "CONTRACT SIGNED",

        declined: "PROJECT NOT ACCEPTED",
        cancelled: "INQUIRY CANCELLED",

        delivered: "PROJECT MARKED DELIVERED"

    };

    const descriptions = {

        pending:
            "Your inquiry has been received and is awaiting review. Thank you for considering Monse Media!",

        more_info:
            "I would love to learn more about your project. Please use the contact options below to share further details and inspiration.",

        approved:
            "Your project has been accepted! Please review and sign your personalized agreement.",

        signed:
            "Your agreement has been signed and saved. Payment and date confirmation are tracked separately.",

        declined:
            "Unfortunately, I am unable to accept this project at this time. Thank you for considering Monse Media.",

        cancelled:
            "This inquiry has been cancelled. Contact Monse Media if you would like to start a new request.",

        delivered:
            "Check the next step above to see whether downloads are available for this project."

    };


    /* ==========================================
       02 | DISPLAY HELPERS
       ========================================== */

    function text(id, value = "") {

        if ($(id)) {

            $(id).textContent = value ?? "";

        }

    }

    function feedback(id, value = "", error = false) {

        text(id, value);

        if ($(id)) {

            $(id).style.color =
                error ? "#ff8888" : "#e6c878";

        }

    }

    function show(id, visible) {

        const el = $(id);

        if (!el) return;

        el.hidden = !visible;

        el.classList.toggle("hidden", !visible);

        el.style.display = visible ? "" : "none";

    }


    /* ==========================================
       03 | PRIVATE CLIENT SECURITY
       ========================================== */

    let paymentEpoch = 0, nextInputs = null;
    function paintNext() {
        const inputs = nextInputs, next = window.MonseProjectNext;
        const lang = document.documentElement.lang;
        const key = next && inputs && next.describe(project, inputs.files, inputs.payment, inputs.status, inputs.recovery);
        const view = key && next.message(key, lang);
        show("projectNext", Boolean(view));
        const action = $("projectNextLink");
        const href = view?.href;
        if (href) action?.setAttribute("href", href);
        else action?.removeAttribute("href");
        show("projectNextLink", Boolean(href));
        text("projectNextLink", view?.label);
        text("projectNextKicker", lang?.startsWith("es") ? "Siguiente paso" : "Next up");
        text("projectNextHeading", view?.heading);
        text("projectNextDetail", view?.detail);
        const verified = inputs?.payment;
        const canShowPayment = key === "payment" && verified && window.MonseProduction?.paymentSummary;
        show("projectPayment", Boolean(canShowPayment));
        $("projectPaymentContent")?.replaceChildren();
        text("projectPaymentHeading", lang?.startsWith("es") ? "Instrucciones de pago" : "Payment instructions");
        if (canShowPayment) {
            window.MonseProduction.paymentSummary($("projectPaymentContent"), verified.plan, verified.records, project);
        }
    }
    window.addEventListener("monse-language-change", paintNext);

    function prepareNext(result) {
        const epoch = ++paymentEpoch;
        const requestedPayment = location.hash === "#projectPayment";
        const loaded = project;
        nextInputs = { files: result.files, recovery: result.storageRecovery === true, payment: null, status: "loading" };
        paintNext();
        const read = window.MonseProduction?.loadProjectPayment;
        if (!read) {
            nextInputs.status = "unavailable";
            paintNext();
            return;
        }
        void read(loaded).then(payment => {
            if (epoch !== paymentEpoch || leaving || expired || project !== loaded) return;
            nextInputs.payment = payment;
            nextInputs.status = "ready";
            paintNext();
            if (requestedPayment && location.hash === "#projectPayment" && !$("projectPayment")?.hidden) {
                requestAnimationFrame(() => {
                    if (epoch === paymentEpoch && !leaving && !expired && location.hash === "#projectPayment") {
                        $("projectPayment")?.scrollIntoView({block:"start",behavior:"auto"});
                    }
                });
            }
        }).catch(() => {
            if (epoch !== paymentEpoch || leaving || expired || project !== loaded) return;
            nextInputs.status = "unavailable";
            nextInputs.payment = null;
            paintNext();
        });
    }

    function clearPrivate() {
        show("cancelInquiry", false);
        paymentEpoch++;
        nextInputs = null;
        paintNext();

        window.MonseWorkflow?.resetClient();
        project = null;

        for (const id of [

            "dashboard",
            "contractText",
            "signForm",
            "contractDownload",
            "contractPdfDownload",
            "gallerySection"

        ]) {

            show(id, false);

        }

        for (const id of [

            "status",
            "summary",
            "contractText",
            "contractHint",
            "signStatus"

        ]) {

            text(id);

        }

        for (const id of [

            "signForm"

        ]) {

            $(id)?.reset();

        }

        $("gallery")?.replaceChildren();

    }


    /* ==========================================
       04 | SECURE SERVER CONNECTION
       ========================================== */

    /*
        Account login and registration are managed
        exclusively by auth.js.

        Private booking tokens are never stored
        in localStorage.
    */

    async function api(path,method="GET",data,pdf=false) {
        if (!base || expired || leaving || !accountMode) throw new Error("Sign in to your account to access this project.");
        if (pdf) throw new Error("PDF export is not yet migrated.");
        if(path==="/api/client/sign") data={...data,contractText:project?.contract_text};
        try { return await API.request(path,method,data,{project:accountProjectId}); }
        catch(error){if([401,403].includes(error.status)){expired=true;clearPrivate();}throw error;}
    }

    async function run(
        button,
        label,
        statusId,
        task
    ) {

        if (busy || expired || leaving) return;

        busy = true;

        const original = button?.textContent;

        const wasDisabled = button?.disabled;

        if (button) {

            button.disabled = true;

            button.textContent = label;

        }

        try {

            await task();

        } catch (error) {

            if (!leaving) {

                feedback(

                    expired ? "message" : statusId,

                    error.message,

                    true

                );

            }

        } finally {

            busy = false;

            if (button) {

                button.disabled =

                    leaving ||

                    expired ||

                    Boolean(wasDisabled);

                button.textContent = original;

            }

        }

    }

    const submitButton = form =>

        $(form)?.querySelector('button[type="submit"]');


    /* ==========================================
       06 | PRIVATE GALLERY DOWNLOADS
       ========================================== */

    function privateURL(address) {

        return API.privateURL(address);

    }

    async function download(fileId) {

        if (

            !project?.published ||

            !project?.signed_at

        ) {

            throw new Error(

                "Your gallery is not available yet."

            );

        }

        const result = await api(

            "/api/client/download-link",

            "POST",

            { fileId }

        );

        location.assign(

            privateURL(result.url)

        );

    }


    /* FORMAT FILE SIZE */

    function fileSize(bytes) {

        if (bytes == null || bytes === "") return "";

        const n = Number(bytes);

        if (!Number.isFinite(n) || n < 0) return "";

        if (n < 1024) {

            return `${n} B`;

        }

        if (n < 1024 ** 2) {

            return `${(n / 1024).toFixed(1)} KB`;

        }

        if (n < 1024 ** 3) {

            return `${(n / 1024 ** 2).toFixed(1)} MB`;

        }

        return `${(n / 1024 ** 3).toFixed(2)} GB`;

    }


    /* ==========================================
       07 | DISPLAY PRIVATE CLIENT GALLERY
       ========================================== */

    function renderGallery(files) {

        const ready = Boolean(

            project.published && project.signed_at

        );

        show("gallerySection", ready);

        const gallery = $("gallery");

        gallery?.replaceChildren();

        if ($("downloadAll")) {

            $("downloadAll").disabled =

                !ready || !files.length;

        }

        if (!ready || !gallery) return;

        if (!files.length) {

            gallery.textContent =

                "Your gallery is being prepared.";

            return;

        }


        /* GENERATE INDIVIDUAL FILE CARDS */

        for (const file of files) {

            const card = document.createElement("div");

            card.className = "gallery-item";

            const filename =

                file.filename || "Creative file";


            /* FILE PLACEHOLDER */

            const placeholder =

                document.createElement("div");

            placeholder.className =

                "gallery-file-placeholder";

            placeholder.textContent =

                "MONSE MEDIA / FILE";

            card.append(placeholder);


            /* PRIVATE IMAGE PREVIEW */

            try {

                if (file.previewUrl) {

                    const img =

                        document.createElement("img");

                    img.alt = filename;

                    img.loading = "lazy";

                    img.referrerPolicy = "no-referrer";

                    img.className = "gallery-preview";

                    img.style.cssText =

                        "width:100%;" +

                        "height:220px;" +

                        "object-fit:cover;" +

                        "display:block";

                    img.addEventListener(

                        "error",

                        () => img.replaceWith(placeholder),

                        { once: true }

                    );

                    img.src = privateURL(file.previewUrl);

                    placeholder.replaceWith(img);

                }

            } catch {

                // Keep the placeholder if the preview
                // could not be verified.

            }


            /* FILE NAME */

            const name = document.createElement("p");

            name.className = "gallery-filename";

            name.textContent = filename;

            name.style.overflowWrap = "anywhere";


            /* FILE SIZE */

            const size = document.createElement("p");

            size.className = "muted small";

            size.textContent = fileSize(file.bytes);


            /* INDIVIDUAL DOWNLOAD BUTTON */

            const button =

                document.createElement("button");

            button.type = "button";

            button.className = "secondary";

            button.textContent = "DOWNLOAD FILE ↓";

            button.disabled = file.id == null;

            button.addEventListener(

                "click",

                () => run(

                    button,

                    "PREPARING...",

                    "message",

                    () => download(file.id)

                )

            );

            card.append(name, size, button);

            gallery.append(card);

        }

    }


    /* ==========================================
       08 | DISPLAY CLIENT PROJECT DETAILS
       ========================================== */

    function renderProject(result) {

        if (leaving || expired) return;

        if (

            !result?.project ||

            typeof result.project !== "object"

        ) {

            throw new Error(

                "Your booking could not be found."

            );

        }

        project = result.project;
        if(result.storageRecovery){const host=document.getElementById("gallery");if(host&&!document.getElementById("clientFileRecoveryNotice")){const notice=document.createElement("p");notice.id="clientFileRecoveryNotice";notice.className="muted";notice.textContent="Downloads aren’t available here. Your service details and any shared agreement are separate.";host.before(notice);}}
        if(accountMode)void window.MonseWorkflow?.client(project);

        const status = project.status || "pending";
        show("cancelInquiry", accountMode && project.canCancelInquiry === true);


        /* DISPLAY CURRENT PROJECT STATUS */

        text(

            "status",

            Object.hasOwn(labels, status)

                ? labels[status]

                : String(status).toUpperCase()

        );


        /* DISPLAY PROJECT SUMMARY */

        text(

            "summary",

            [

                Object.hasOwn(descriptions, status)

                    ? descriptions[status]

                    : "Your project information is available.",

                project.inquiry_origin === "studio" ? "Request started by Monse Media." : project.inquiry_origin === "client" ? "Request started by you." : "",

                project.event_type &&

                    `Project: ${project.event_type}`,

                project.event_date &&

                    `Requested date: ${project.event_date}${project.event_date_end ? " to "+project.event_date_end : ""}`,

                project.event_location &&

                    `Location: ${project.event_location}`

            ].filter(Boolean).join("\n")

        );

        if ($("summary")) {

            $("summary").style.whiteSpace = "pre-line";

        }

        if ($("status")) {

            $("status").style.color =

                ["declined","cancelled"].includes(status)

                    ? "#ff8888"

                    : status === "delivered"

                    ? "#e6c878"

                    : "#d79ca6";

        }


        /* ==========================================
           CONTRACT INFORMATION
           ========================================== */

        const hasContract = Boolean(project.contract_text || project.signature_contract_text);

        const signed = Boolean(

            project.signed_at

        );

        text(

            "contractHint",

            !hasContract

                ? "Your personalized agreement will appear once your project is approved."

                : signed

                ? "Your signed agreement is saved to your Client Space. Download a copy below. Deposit and booking status are separate."

                : "Please review your approved agreement. You can sign before paying your deposit."

        );

        text(

            "contractText",

            (signed ? project.signature_contract_text || project.contract_text : project.contract_text) || ""

        );

        show("contractText", hasContract);

        show("contractDownload", hasContract);
        show("contractPdfDownload", hasContract && signed);

        show(

            "signForm",

            hasContract &&

            !signed &&

            status === "approved"

        );


        /* DISPLAY ELECTRONIC SIGNATURE */

        if (signed) {

            const date = new Date(project.signed_at);

            const when = Number.isNaN(date.getTime())

                ? "the recorded signing date"

                : date.toLocaleString();

            feedback(

                "signStatus",

                `Agreement signed by ${
                    project.signed_name || "client"
                } on ${when}.`

            );

            $("signForm")?.reset();

        } else {

            text("signStatus");

        }


        /* DISPLAY COMPLETED GALLERY */

        renderGallery(

            Array.isArray(result.files)

                ? result.files

                : []

        );

        show("dashboard", true);
        prepareNext(result);

        // A link from the account agreement list may open before the private
        // content is visible. Scroll only after the original access checks succeed.
        if (accountMode && ["#contractSection", "#gallerySection"].includes(location.hash)) {
            const id = location.hash.slice(1);
            requestAnimationFrame(() => {
                if (!leaving && !expired && location.hash === "#" + id && !$(id)?.hidden) $(id)?.scrollIntoView({block:"start",behavior:"auto"});
            });
        }

        feedback("message");

    }


    /* LOAD CLIENT PROJECT FROM DATABASE */

    async function loadProject() {
        paymentEpoch++;
        nextInputs = null;
        paintNext();

        feedback(

            "message",

            "Loading your private booking..."

        );

        try {

            renderProject(

                await api("/api/client/project")

            );

        } catch (error) {

            clearPrivate();

            throw error;

        }

    }


    /* ==========================================
       11 | ELECTRONIC CONTRACT SIGNATURE
       ========================================== */

    $("cancelInquiry")?.addEventListener("click", () => {
        if (!project?.canCancelInquiry || busy || expired || leaving) return;
        if (!confirm("Cancel this inquiry? Your inquiry history will remain saved.")) return;
        void run($("cancelInquiry"), "Cancelling…", "message", async () => {
            await api("/api/client/account/cancel-inquiry", "POST", {confirm:true});
            await loadProject();
            feedback("message", "Your inquiry has been cancelled.");
        });
    });

    $("signForm")?.addEventListener(

        "submit",

        event => {

            event.preventDefault();

            if (

                busy ||

                leaving ||

                expired ||

                !project?.contract_text ||

                project.signed_at ||

                project.status !== "approved"

            ) return;

            const signedName =

                $("signed-name").value.trim();

            const agree = event.currentTarget

                .querySelector('[name="agree"]')

                .checked;


            /* VERIFY SIGNATURE CONSENT */

            if (signedName.length < 3 || !agree) {

                return feedback(

                    "signStatus",

                    "Enter your full legal name and accept the agreement.",

                    true

                );

            }


            /* SAVE ELECTRONIC SIGNATURE */

            void run(

                submitButton("signForm"),

                "SIGNING...",

                "signStatus",

                async () => {

                    const result = await api(

                        "/api/client/sign",

                        "POST",

                        {

                            signedName,

                            agree: true

                        }

                    );

                    if (result?.ok !== true) {

                        throw new Error(

                            "Your signature could not be confirmed."

                        );

                    }

                    show("signForm", false);


                    /* REFRESH SIGNED AGREEMENT */

                    try {

                        await loadProject();

                    } catch (error) {

                        feedback(

                            "message",

                            "Signature submitted; unable to refresh your agreement. " +

                            error.message,

                            true

                        );

                    }

                }

            );

        }

    );


    /* ==========================================
       12 | DOWNLOAD PERSONALIZED CONTRACT PDF
       ========================================== */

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

    $("contractPdfDownload")?.addEventListener("click",()=>{if(!leaving&&project?.signed_at){try{window.MonseAgreement.download(project);}catch(e){feedback("signStatus",e.message,true);}}});
    $("contractDownload")?.addEventListener("click", () => {
        if (!leaving && project?.contract_text) saveAgreement(project);
    });


    /* ==========================================
       13 | DOWNLOAD COMPLETE COLLECTION
       ========================================== */

    $("downloadAll")?.addEventListener(

        "click",

        () => run(

            $("downloadAll"),

            "PREPARING COLLECTION...",

            "message",

            () => download("all")

        )

    );


    /* ==========================================
       14 | REFRESH PROJECT STATUS
       ========================================== */

    $("refresh")?.addEventListener(

        "click",

        () => run(

            $("refresh"),

            "REFRESHING...",

            "message",

            loadProject

        )

    );


    /* ==========================================
       15 | PRIVATE CLIENT DATA PROTECTION
       ========================================== */

    window.addEventListener(

        "hashchange",

        () => {

            const next = new URLSearchParams(

                location.hash.slice(1)

            ).get("token") || "";

            if (next !== token) {

                location.reload();

            }

        }

    );


    /* CLEAR PRIVATE DATA WHEN LEAVING */

    window.addEventListener(

        "pagehide",

        () => {

            leaving = true;

            controller.abort();

            clearPrivate();

        }

    );


    /* REVERIFY ACCESS AFTER BACK NAVIGATION */

    window.addEventListener(

        "pageshow",

        event => {

            if (event.persisted) {

                location.reload();

            }

        }

    );


    /* ==========================================
       16 | INITIALIZE PRIVATE CLIENT PORTAL
       ========================================== */

    clearPrivate();


    /* NO ACTIVE PROJECT SELECTED */

    if (!token && !accountMode) {

        feedback(

            "message",

            "For a previous booking, use your original private link or sign in above."

        );

        return;

    }


    /* VERIFY ORIGINAL PRIVATE BOOKING TOKEN */

    if (

        token &&

        !/^[A-Za-z0-9_-]{40,100}$/.test(token)

    ) {

        feedback(

            "message",

            "This booking link is invalid. Please use the original link.",

            true

        );

        return;

    }


    /* VERIFY BACKEND CONFIGURATION */

    try {

        if (!API?.isConfigured()) {

            throw new Error(

                "Supabase connection unavailable."

            );

        }

        base = new URL(location.origin);

    } catch (error) {

        feedback(

            "message",

            error.message,

            true

        );

        return;

    }


    /* LOAD VERIFIED CLIENT PROJECT */

    void run(

        null,

        "",

        "message",

        loadProject

    );

});


/* ==========================================
   END OF MONSE MEDIA CLIENT.JS
   ========================================== */