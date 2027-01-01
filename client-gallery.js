/* ==========================================
   MONSE MEDIA | PRIVATE CLIENT GALLERY
   Filename: client-gallery.js
   ========================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {

    /* 01 | SERVER CONFIGURATION */

    let zipController = null;

    // Match the API_BASE in dashboard.js.

    const API_BASE = "";

    const $ = id => document.getElementById(id);

    const dialog = $("galleryLightbox");

    let base;
    let active = false;
    let busy = false;
    let generation = 0;

    let collections = [];
    let selected = null;
    let printDraft = null;
    let files = [];
    let visible = [];

    let filter = "all";
    let previewIndex = -1;
    let opener = null;


    /* ==========================================
       02 | DISPLAY HELPERS
       ========================================== */

    function text(id, value = "") {

        $(id).textContent = value ?? "";

    }

    function show(id, state) {

        $(id).hidden = !state;

    }

    function message(id, value = "", error = false) {

        text(id, value);

        $(id).classList.toggle("is-error", error);

    }

    function field(card, key, value) {

        const el = card.querySelector(
            `[data-field="${key}"]`
        );

        el.textContent = value ?? "";

        el.hidden = value == null || value === "";

    }

    const action = (card, key) =>

        card.querySelector(`[data-action="${key}"]`);


    const title = row =>

        row.event_type ||
        row.service ||
        "Creative collection";


    const ready = row =>

        row?.id != null &&

        row.published === true &&

        Boolean(row.signed_at);


    /* ==========================================
       03 | FORMAT SESSION DATES
       ========================================== */

    function formatDate(value) {

        if (!value) return "";

        const day = /^\d{4}-\d{2}-\d{2}$/.test(value);

        const date = new Date(
            day ? `${value}T00:00:00Z` : value
        );

        if (Number.isNaN(date.getTime())) return "";

        return date.toLocaleDateString("en-US", {

            month: "long",
            day: "numeric",
            year: "numeric",

            ...(day ? {timeZone: "UTC"} : {})

        });

    }


    /* ==========================================
       04 | FORMAT FILE SIZES
       ========================================== */

    function formatSize(bytes) {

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
       05 | CLEAR PRIVATE MEDIA
       ========================================== */

    function clearMedia() {

        const video = $("galleryLightboxVideo");

        video.pause();

        video.removeAttribute("src");

        video.load();

        $("galleryLightboxImage")
            .removeAttribute("src");


        for (const id of [

            "galleryLightboxImage",
            "galleryLightboxVideo",
            "galleryLightboxFallback"

        ]) {

            show(id, false);

        }

    }


    /* CLOSE FULL-SIZE PREVIEW */

    function closePreview(restore = true) {

        const previous = opener;

        opener = null;

        previewIndex = -1;

        clearMedia();


        if (dialog.open) {

            dialog.close();

        }


        document.body.classList.remove(

            "gallery-lightbox-open"

        );


        text("lightboxFilename");

        text("galleryLightboxCounter");

        message("galleryLightboxStatus");


        $("galleryLightboxDownload").disabled = true;


        if (restore && previous?.isConnected) {

            previous.focus();

        }

    }


    /* CLEAR SELECTED GALLERY */

    let mirrorHall = null;
    let cameraTransfer = null;
    let accountCamera = null;

    function clearGallery() {
        mirrorHall?.destroy();
        mirrorHall = null;
        cameraTransfer?.abort();
        accountCamera?.clear();
        printDraft?.destroy();
        printDraft = null;
        zipController?.abort();

        closePreview(false);

        selected = null;

        files = [];

        visible = [];

        filter = "all";


        $("galleryFiles").replaceChildren();


        for (const id of [

            "galleryTitle",
            "galleryDate",
            "galleryLocation",
            "galleryPublicationStatus",
            "galleryFileCount",
            "galleryPublishedDate",
            "galleryTotalSize",
            "visibleFileCount"

        ]) {

            text(id);

        }


        message("galleryDownloadStatus");

        $("downloadCollection").disabled = true;

        show("selectedGallery", false);

    }


    /* ==========================================
       06 | LOCK PRIVATE CLIENT WORKSPACE
       ========================================== */

    function lock(reason, error = false) {

        active = false;

        generation++;

        clearGallery();

        collections = [];


        $("collectionList").replaceChildren();

        $("collectionSearch").value = "";

        $("collectionSort").value = "newest";


        text("collectionCount", "— COLLECTIONS");

        text("galleryClientName");

        message("galleryMessage");


        show("galleryWorkspace", false);

        show("galleryAccess", true);


        message(

            "galleryAccessStatus",

            reason,

            error

        );

    }


    /* ==========================================
       07 | SERVER CONNECTION

       Server authorization is required for
       every private gallery and download.
       ========================================== */

    async function api(path,method="GET",data) {
        const started=generation;
        try { const result=await window.MonseAPI.request(path,method,data); if(started!==generation)throw new Error("Access changed."); return result; }
        catch(error){if([401,403].includes(error.status))lock("Please sign in again.",true);throw error;}
    }

    const projectPath = (id, suffix) =>

        `/api/client/account/projects/${encodeURIComponent(id)}${suffix}`;


    /* ==========================================
       08 | VALIDATE PRIVATE FILE ADDRESSES
       ========================================== */

    function privateURL(address){return window.MonseAPI.privateURL(address);}

    async function run(
        button,
        label,
        statusId,
        task
    ) {

        if (busy) return;

        busy = true;


        const original = button?.textContent;

        const disabled = button?.disabled;


        if (button) {

            button.disabled = true;

            button.textContent = label;

        }


        message(statusId);


        try {

            await task();

        } catch (error) {

            if (active) {

                message(

                    statusId,

                    error.message,

                    true

                );

            }

        } finally {

            busy = false;


            if (button) {

                button.textContent = original;

                button.disabled =

                    Boolean(disabled) || !active;

            }

        }

    }


    /* ==========================================
       10 | SECURE FILE DOWNLOADS

       Individual downloads and local ZIP collections.
       ========================================== */

    // Store original files without recompressing the delivered media.
    const ZIP_LIMIT = 100 * 1024 * 1024;
    const ZIP_MAX_FILES = 1000;
    const zipLimitMessage = "ZIP downloads support up to 100 MB and 1,000 files. Please download these files individually.";
    const crcTable = Uint32Array.from({length: 256}, (_, index) => {
        let c = index;
        for (let bit = 0; bit < 8; bit++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
        return c >>> 0;
    });

    function zipName(name, index) {
        const cleaned = Array.from(String(name || "file")
            .replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, "_")
            .replace(/^\.+|[. ]+$/g, "").trim()).slice(0, 150).join("") || "file";
        return String(index + 1).padStart(3, "0") + "-" + cleaned;
    }

    function zipHeader(length, signature) {
        const bytes = new Uint8Array(length);
        const view = new DataView(bytes.buffer);
        view.setUint32(0, signature, true);
        return {bytes, view};
    }

    function makeZip(entries) {
        const localParts = [], centralParts = [];
        let offset = 0, centralSize = 0;
        for (let i = 0; i < entries.length; i++) {
            const {name, chunks, size, crc} = entries[i];
            const filename = new TextEncoder().encode(zipName(name, i));
            const local = zipHeader(30, 0x04034b50);
            const central = zipHeader(46, 0x02014b50);
            const l = local.view, c = central.view;
            l.setUint16(4, 20, true);
            l.setUint16(6, 0x0800, true);
            l.setUint16(12, 33, true);
            l.setUint32(14, crc, true);
            l.setUint32(18, size, true);
            l.setUint32(22, size, true);
            l.setUint16(26, filename.length, true);
            c.setUint16(4, 20, true);
            c.setUint16(6, 20, true);
            c.setUint16(8, 0x0800, true);
            c.setUint16(14, 33, true);
            c.setUint32(16, crc, true);
            c.setUint32(20, size, true);
            c.setUint32(24, size, true);
            c.setUint16(28, filename.length, true);
            c.setUint32(42, offset, true);
            localParts.push(local.bytes, filename);
            for (const chunk of chunks) localParts.push(chunk);
            centralParts.push(central.bytes, filename);
            offset += local.bytes.length + filename.length + size;
            centralSize += central.bytes.length + filename.length;
        }
        const end = zipHeader(22, 0x06054b50);
        end.view.setUint16(8, entries.length, true);
        end.view.setUint16(10, entries.length, true);
        end.view.setUint32(12, centralSize, true);
        end.view.setUint32(16, offset, true);
        return new Blob([...localParts, ...centralParts, end.bytes], {type: "application/zip"});
    }

    async function readZipFile(url, remaining, checkAccess, signal) {
        const response = await fetch(url, {
            cache: "no-store", credentials: "omit", redirect: "error",
            referrerPolicy: "no-referrer", signal
        });
        if (!response.ok || !response.body) throw new Error("A file could not be downloaded. Please try again or download it individually.");
        const length = Number(response.headers.get("content-length"));
        if (length > remaining) {
            await response.body.cancel();
            throw new Error(zipLimitMessage);
        }
        const reader = response.body.getReader();
        const chunks = [];
        let crc = 0xffffffff, size = 0;
        try {
            for (;;) {
                checkAccess();
                const {done, value} = await reader.read();
                if (done) break;
                size += value.byteLength;
                if (size > remaining) throw new Error(zipLimitMessage);
                for (const byte of value) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
                chunks.push(value);
            }
        } catch (error) {
            await reader.cancel().catch(() => {});
            throw error;
        } finally {
            reader.releaseLock();
        }
        return {chunks, size, crc: (crc ^ 0xffffffff) >>> 0};
    }

    const jpegRights=window.MonseGalleryJpegRights;
    const fileMime=file=>file?.mime||file?.mime_type||"";
    async function prepareCopy(file,entry,type=fileMime(file)){
        const blob=new Blob(entry.chunks,{type});
        const copy=await (jpegRights?.copy(blob,file.filename,type)??blob);
        return {blob,copy};
    }
    async function zipDeliveryCopy(file,entry,remaining,checkAccess){
        if(!jpegRights?.isJPEG(fileMime(file),file.filename))return entry;
        if(Number(file.bytes)>0&&entry.size!==Number(file.bytes))throw new Error("The original could not be verified. Try downloading it again.");
        const {blob,copy}=await prepareCopy(file,entry);
        if(copy===blob)return entry;
        if(copy.size>remaining)throw new Error(zipLimitMessage);
        const reader=copy.stream().getReader();
        const chunks=[];
        let crc=0xffffffff;
        try{
            for(;;){
                checkAccess();
                const {done,value}=await reader.read();
                if(done)break;
                for(const byte of value)crc=(crc>>>8)^crcTable[(crc^byte)&255];
                chunks.push(value);
            }
        }catch(err){await reader.cancel().catch(()=>{});throw err;}
        finally{reader.releaseLock();}
        return {chunks,size:copy.size,crc:(crc^0xffffffff)>>>0};
    }
    function downloadBlob(blob,name){
        const objectURL=URL.createObjectURL(blob),link=document.createElement("a");
        link.href=objectURL;link.download=String(name||"Photo");
        document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(objectURL),60000);
    }

    function downloadCollection() {
        if (!active || !ready(selected) || !files.length || busy) return;
        const button = $("downloadCollection");
        const row = selected;
        const snapshot = files.slice();
        const started = generation;
        const checkAccess = () => {
            if (!active || generation !== started || selected !== row) throw new Error("Gallery access changed.");
        };
        void run(button, "PREPARING ZIP...", "galleryDownloadStatus", async () => {
            if (snapshot.length > ZIP_MAX_FILES ||
                snapshot.reduce((sum, f) => sum + Math.max(0, Number(f.bytes) || 0), 0) > ZIP_LIMIT) {
                throw new Error(zipLimitMessage);
            }
            zipController = new AbortController();
            try {
                const entries = [];
                let total = 0;
                for (const [index, file] of snapshot.entries()) {
                    checkAccess();
                    message("galleryDownloadStatus", "Downloading file " + (index + 1) + " of " + snapshot.length + "...");
                    const result = await api(projectPath(row.id, "/download-link"), "POST", {fileId: file.id});
                    checkAccess();
                    const original = await readZipFile(privateURL(result.url), ZIP_LIMIT - total, checkAccess, zipController.signal);
                    const entry = await zipDeliveryCopy(file,original,ZIP_LIMIT-total,checkAccess);
                    total += entry.size;
                    entries.push({name: file.filename, ...entry});
                }
                checkAccess();
                const blob = makeZip(entries);
                const objectURL = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = objectURL;
                link.download = "Monse-Media-" + String(row.id) + ".zip";
                document.body.append(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(objectURL), 60000);
                message("galleryDownloadStatus", "ZIP ready. On iPhone, open Files and look in Downloads.");
            } finally {
                zipController = null;
            }
        });
    }

    function download(
        row,
        fileId,
        button,
        statusId
    ) {

        if (

            !active ||

            !ready(row) ||

            fileId == null

        ) return;


        void run(

            button,

            "PREPARING...",

            statusId,

            async () => {

                const started=generation;
                const current=()=>active&&started===generation&&selected===row;
                const result=await api(projectPath(row.id,"/download-link"),"POST",{fileId});
                if(!current())return;
                const url=privateURL(result.url),file=files.find(f=>f.id===fileId);
                if(!file||!jpegRights?.isJPEG(fileMime(file),file.filename)){
                    location.assign(url);return;
                }
                const response=await fetch(url,{cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"});
                if(!response.ok)throw new Error("This photo could not be downloaded. Try again.");
                const original=await response.blob();
                if(!current())return;
                if(Number(file.bytes)>0&&original.size!==Number(file.bytes))throw new Error("The original could not be verified. Try downloading it again.");
                const copy=await jpegRights.copy(original,file.filename,fileMime(file));
                if(current())downloadBlob(copy,file.filename);

            }

        );

    }


    const photoTypes = new Map(Object.entries({
        jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",
        gif:"image/gif",avif:"image/avif",heic:"image/heic",heif:"image/heif",bmp:"image/bmp"
    }));
    function cameraType(file) {
        const fallback = photoTypes.get(String(file?.filename || "").split(".").pop().toLowerCase());
        const type = String(file?.mime || file?.mime_type || "").toLowerCase();
        return [...photoTypes.values()].includes(type) ? type : fallback;
    }
    function cameraUI() {
        if (accountCamera) return accountCamera;
        const dialog = document.createElement("dialog");
        dialog.className = "mm-account-camera";
        dialog.setAttribute("aria-labelledby","mm-account-camera-heading");
        const add=(tag,copy)=>{const x=document.createElement(tag);x.textContent=copy||"";dialog.append(x);return x;};
        add("h2","Save to Camera Roll").id="mm-account-camera-heading";
        const close=add("button","Close");
        close.type="button";close.onclick=()=>dialog.close();
        const image=add("img");
        image.alt="Photo ready to save";
        const info=add("p");
        info.setAttribute("role","status");
        const share=add("button","Open share menu");share.type="button";
        const original=add("a","Download original");original.className="secondary";
        add("p","AI editing or alteration is not permitted without prior written permission from Monse Media.").className="muted small gallery-ai-usage";
        document.body.append(dialog);
        let objectURL=null,saveFile=null;
        function reset(){
            if(objectURL)URL.revokeObjectURL(objectURL);
            objectURL=null;saveFile=null;image.removeAttribute("src");original.removeAttribute("href");
        }
        share.onclick=async()=>{
            if(!saveFile)return;
            try { await navigator.share({files:[saveFile]}); }
            catch(error) {
                if(error.name!=="AbortError")info.textContent="Touch and hold the photo to save it, or download the original.";
            }
        };
        dialog.addEventListener("close",reset);
        return accountCamera={
            clear(){if(dialog.open)dialog.close();reset();},
            present(file){
                reset();saveFile=file;objectURL=URL.createObjectURL(file);
                image.src=objectURL;original.href=objectURL;original.download=file.name;
                let canShare=false;
                try {canShare=Boolean(navigator.share&&navigator.canShare?.({files:[file]}));}catch{}
                share.hidden=!canShare;
                info.textContent=canShare?"Tap Open share menu, then choose Save Image.":"Touch and hold the photo to save it, or download the original.";
                if(!dialog.open)dialog.showModal();
            }
        };
    }
    async function saveToCamera(file) {
        const row=selected, started=generation, type=cameraType(file);
        if(!active||!ready(row)||!type||!files.includes(file))return;
        if(cameraTransfer)throw new Error("A photo is already being prepared.");
        if(Number(file.bytes)>ZIP_LIMIT)throw new Error("This photo is too large to prepare here. Use Download original.");
        const controller=new AbortController();
        cameraTransfer=controller;
        const stillCurrent=()=>{
            if(controller.signal.aborted||!active||generation!==started||selected!==row)throw new Error("Gallery access changed.");
        };
        try{
            const signed=await api(projectPath(row.id,"/download-link"),"POST",{fileId:file.id});
            stillCurrent();
            const entry=await readZipFile(privateURL(signed.url),ZIP_LIMIT,stillCurrent,controller.signal);
            stillCurrent();
            if(Number(file.bytes)>0&&Number(file.bytes)!==entry.size)throw new Error("The original could not be verified. Try downloading it again.");
            const {copy}=await prepareCopy(file,entry,type);
            stillCurrent();
            cameraUI().present(new File([copy],String(file.filename||"Photo"),{type}));
        }finally{if(cameraTransfer===controller)cameraTransfer=null;}
    }

    /* ==========================================
       11 | PRIVATE IMAGE THUMBNAILS
       ========================================== */

    function thumbnail(
        card,
        key,
        address,
        name
    ) {

        const image = card.querySelector(

            `[data-field="${key}"]`

        );


        const placeholder = card.querySelector(

            '[data-field="placeholder"]'

        );


        try {

            const src = privateURL(address);

            image.alt = name;


            /* RESTORE PLACEHOLDER IF IMAGE FAILS */

            image.addEventListener(

                "error",

                () => {

                    image.hidden = true;

                    image.removeAttribute("src");

                    placeholder.hidden = false;

                },

                {once: true}

            );


            image.hidden = false;

            placeholder.hidden = true;

            image.src = src;


        } catch {

            // Keep the placeholder when no
            // authorized preview exists.

        }

    }


    /* ==========================================
       12 | CREATE CLIENT COLLECTION CARDS
       ========================================== */

    function collectionCard(row) {

        const card = $("collectionCardTemplate")

            .content.cloneNode(true);


        field(card, "status", "PUBLISHED");

        field(card, "title", title(row));


        field(

            card,

            "date",

            formatDate(

                row.appointment?.date ||

                row.event_date

            )

        );


        field(

            card,

            "fileCount",

            Number.isInteger(row.fileCount)

                ? `${row.fileCount} file(s)`

                : ""

        );


        thumbnail(

            card,

            "cover",

            row.coverUrl,

            title(row)

        );


        /* COLLECTION ACTION BUTTONS */

        const open = action(card, "open");

        const zip = action(card, "download");


        open.disabled = false;

        zip.hidden = true;
        zip.disabled = true;


        /* OPEN COLLECTION */

        open.addEventListener("click", () => {

            if (!active || busy) return;


            void run(

                open,

                "OPENING...",

                "galleryMessage",

                () => openGallery(row.id)

            );

        });


        /* DOWNLOAD COLLECTION */

        zip.addEventListener("click", () =>

            download(

                row,

                "all",

                zip,

                "galleryMessage"

            )

        );


        return card;

    }


    /* ==========================================
       13 | SEARCH AND SORT COLLECTIONS
       ========================================== */

    function renderCollections() {

        if (!active) return;


        const query = $("collectionSearch")

            .value.trim().toLowerCase();


        const order = $("collectionSort").value;


        const dateKey = row =>

            row.appointment?.date ||

            row.event_date ||

            "";


        /* SEARCH BY SESSION OR SERVICE */

        const rows = collections.filter(row =>

            `${title(row)} ${row.service || ""}`

                .toLowerCase()

                .includes(query)

        );


        /* SORT BY DATE OR NAME */

        rows.sort((a, b) =>

            order === "name"

                ? title(a).localeCompare(title(b))

                : order === "oldest"

                    ? dateKey(a).localeCompare(dateKey(b))

                    : dateKey(b).localeCompare(dateKey(a))

        );


        /* DISPLAY MATCHING COLLECTIONS */

        $("collectionList").replaceChildren(

            ...rows.map(collectionCard)

        );


        text(

            "collectionCount",

            `${rows.length} OF ${collections.length} COLLECTIONS`

        );


        show(

            "collectionsEmpty",

            collections.length === 0

        );


        show(

            "collectionSearchEmpty",

            collections.length > 0 &&

            rows.length === 0

        );

    }


    /* ==========================================
       14 | LOAD VERIFIED CLIENT COLLECTIONS
       ========================================== */

    async function loadCollections() {

        const data = await api(

            "/api/client/account/galleries"

        );


        /* VERIFY SERVER RESPONSE */

        if (

            data?.authenticated !== true ||

            !data.profile?.id ||

            !Array.isArray(data.collections)

        ) {

            throw new Error(

                "Your account or collections could not be verified."

            );

        }


        /* ONLY DISPLAY PUBLISHED COLLECTIONS */

        collections = data.collections.filter(ready);


        text(

            "galleryClientName",

            data.profile.first_name ||

            data.profile.name ||

            ""

        );


        active = true;

        renderCollections();
        if(data.storageRecovery){const host=document.getElementById("galleryWorkspace");if(host&&!document.getElementById("galleryRecoveryNotice")){const notice=document.createElement("p");notice.id="galleryRecoveryNotice";notice.className="muted";notice.textContent="Private photo files are being restored. Existing gallery records are preserved; contact Monse for delivery access.";host.prepend(notice);}}

        show("galleryAccess", false);

        show("galleryWorkspace", true);

    }


    /* ==========================================
       15 | IDENTIFY MEDIA FILE TYPES
       ========================================== */

    function fileType(file) {

        const mime = String(

            file.mimeType ||

            file.mime_type ||

            ""

        ).toLowerCase();


        const name = String(

            file.filename || ""

        ).toLowerCase();


        /* PHOTOGRAPHY */

        if (

            mime.startsWith("image/") ||

            /\.(jpe?g|png|webp|gif|avif|heic)$/.test(name)

        ) {

            return "image";

        }


        /* VIDEOGRAPHY */

        if (

            mime.startsWith("video/") ||

            /\.(mp4|mov|webm|m4v)$/.test(name)

        ) {

            return "video";

        }


        /* DOCUMENTS */

        if (

            mime === "application/pdf" ||

            /\.(pdf|docx?|txt)$/.test(name)

        ) {

            return "document";

        }


        return "other";

    }


    const typeLabels = {

        image: "PHOTOGRAPHY",

        video: "VIDEOGRAPHY",

        document: "DOCUMENT",

        other: "CREATIVE FILE"

    };


    /* ==========================================
       16 | CREATE INDIVIDUAL GALLERY FILE CARDS
       ========================================== */

    function fileCard(file, index) {

        const card = $("galleryFileTemplate")

            .content.cloneNode(true);


        const name =

            file.filename || "Creative file";


        /* FILE INFORMATION */

        field(card, "filename", name);

        field(card, "type", typeLabels[fileType(file)]);

        field(card, "size", formatSize(file.bytes));


        /* FILE THUMBNAIL */

        thumbnail(

            card,

            "thumbnail",

            file.thumbnailUrl ||

            (

                fileType(file) === "image"

                    ? file.previewUrl

                    : null

            ),

            name

        );


        /* OPEN FULL-SIZE PREVIEW */

        const preview = action(card, "preview");

        preview.disabled = false;


        preview.setAttribute(

            "aria-label",

            `Preview ${name}`

        );


        preview.addEventListener(

            "click",

            () => openPreview(index, preview)

        );


        /* DOWNLOAD INDIVIDUAL FILE */

        const button = action(card, "download");

        button.disabled = false;


        button.addEventListener(

            "click",

            () => download(

                selected,

                file.id,

                button,

                "galleryDownloadStatus"

            )

        );


        if (fileType(file) === 'image') printDraft?.action(file, card.querySelector('.private-file-information'));

        return card;

    }


    /* ==========================================
       17 | RENDER FILTERED GALLERY FILES
       ========================================== */

    function renderFiles() {

        closePreview(false);


        visible = files.filter(file =>

            filter === "all" ||

            fileType(file) === filter

        );


        $("galleryFiles").replaceChildren(

            ...visible.map(fileCard)

        );


        text(

            "visibleFileCount",

            `${visible.length} OF ${files.length} FILES`

        );


        show(

            "galleryFilesEmpty",

            visible.length === 0

        );


        /* UPDATE ACTIVE FILTER */

        document.querySelectorAll(".gallery-filter")

            .forEach(button => {

                const isActive =

                    button.dataset.filter === filter;


                button.classList.toggle(

                    "active",

                    isActive

                );


                button.setAttribute(

                    "aria-pressed",

                    String(isActive)

                );

            });

    }


    /* ==========================================
       18 | COLLECTION URL NAVIGATION

       Allows dashboard gallery links to
       open the correct client collection.
       ========================================== */

    function setProjectQuery(id) {

        const url = new URL(location.href);


        if (id == null) {

            url.searchParams.delete("project");

        } else {

            url.searchParams.set(

                "project",

                String(id)

            );

        }


        history.replaceState(null, "", url);

    }


    /* RETURN TO ALL COLLECTIONS */

    function backToCollections() {

        clearGallery();

        setProjectQuery(null);

        show("collectionsSection", true);


        $("collectionsSection").scrollIntoView({

            block: "start"

        });

    }


    /* ==========================================
       19 | OPEN PRIVATE CLIENT COLLECTION
       ========================================== */

    async function openGallery(id) {

        if (

            !active ||

            !collections.some(row =>

                String(row.id) === String(id)

            )

        ) return;


        const data = await api(

            projectPath(id, "/gallery")

        );


        if (!active) return;


        /* VERIFY REQUESTED COLLECTION */

        if (

            !ready(data?.project) ||

            String(data.project.id) !== String(id) ||

            !Array.isArray(data.files)

        ) {

            throw new Error(

                "This collection is not available."

            );

        }


        clearGallery();

        selected = data.project;


        files = data.files.filter(file =>

            file && file.id != null

        );


        /* COLLECTION TITLE */

        text(

            "galleryTitle",

            title(selected)

        );


        /* SESSION DATE */

        text(

            "galleryDate",

            formatDate(

                selected.appointment?.date ||

                selected.event_date

            )

        );


        /* SESSION LOCATION */

        text(

            "galleryLocation",

            selected.appointment?.location ||

            selected.event_location ||

            ""

        );


        /* PUBLICATION STATUS */

        text(

            "galleryPublicationStatus",

            "PUBLISHED"

        );


        /* FILE COUNT */

        text(

            "galleryFileCount",

            String(files.length)

        );


        /* PUBLICATION DATE */

        text(

            "galleryPublishedDate",

            formatDate(selected.published_at) || "—"

        );


        /* TOTAL COLLECTION SIZE */

        const sizesKnown = files.every(f =>

            f.bytes != null &&

            f.bytes !== "" &&

            Number.isFinite(Number(f.bytes)) &&

            Number(f.bytes) >= 0

        );


        text(

            "galleryTotalSize",

            sizesKnown

                ? formatSize(

                    files.reduce(

                        (sum, f) =>

                            sum + Number(f.bytes),

                        0

                    )

                )

                : "—"

        );


        printDraft = window.MonseGalleryPrints?.mount({
            container: $("galleryPrintSlot"), kind: "project", reference: selected.id,
            files: files.filter(file => fileType(file) === "image"),
            isActive: () => active && selected != null && !$("selectedGallery").hidden
        });

        /* ENABLE COLLECTION DOWNLOAD */

        $("downloadCollection").disabled = files.length === 0;
        $("downloadCollection").hidden = files.length === 0;
        if (!files.length) message("galleryDownloadStatus", "No files are available to download yet.");


        renderFiles();

        // Only use picture URLs from this verified, currently selected collection.
        // Full-size opens and downloads still use the original gallery handlers.
        const urls = new Map();
        for (const f of files) {
            if (fileType(f) !== "image") continue;
            try { urls.set(f, privateURL(f.thumbnailUrl || f.previewUrl)); } catch {}
        }
        const host = document.createElement("div");
        $("galleryTitle").closest(".gallery-title-row").after(host);
        const galleryDownload = $("downloadCollection");
        const downloadProxy = document.createElement("button");
        downloadProxy.type = "button";
        downloadProxy.textContent = "Download all as ZIP";
        downloadProxy.onclick = () => galleryDownload.click();
        const hall = window.MonseMirrorHall?.mount({
            host, files: [...urls.keys()], download: downloadProxy, save: saveToCamera, canSave: cameraType,
            load: (img, file) => new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = reject;
                img.src = urls.get(file);
            }),
            open: (file, opener) => {
                if (!visible.includes(file)) {
                    filter = "all";
                    renderFiles();
                }
                openPreview(visible.indexOf(file), opener);
            },
            grid: () => {
                const target = $("galleryFiles");
                target.setAttribute("tabindex", "-1");
                target.focus({preventScroll: true});
                target.scrollIntoView({block: "start"});
            }
        });
        if (hall) {
            const again=document.createElement("button");
            again.type="button";again.className="secondary mm-mirror-return";
            again.textContent="‹ Back to Mirror Hall";
            again.onclick=()=>hall.focus();
            $("galleryFiles").before(again);
            mirrorHall = {destroy() { hall.destroy(); host.remove(); again.remove(); }};
        }
        else host.remove();

        show("collectionsSection", false);

        show("selectedGallery", true);


        setProjectQuery(id);


        $("selectedGallery").scrollIntoView({

            block: "start"

        });


        $("galleryTitle").tabIndex = -1;


        $("galleryTitle").focus({

            preventScroll: true

        });

    }


    /* ==========================================
       20 | FULL-SIZE PHOTO AND VIDEO LIGHTBOX

       Photographs are centered using
       client-gallery.css.
       ========================================== */

    function renderPreview() {

        const file = visible[previewIndex];

        if (!file) return;


        clearMedia();

        message("galleryLightboxStatus");


        /* DISPLAY FILE NAME */

        text(

            "lightboxFilename",

            file.filename || "Creative file"

        );


        /* DISPLAY IMAGE COUNTER */

        text(

            "galleryLightboxCounter",

            `${previewIndex + 1} / ${visible.length}`

        );


        /* PREVIOUS AND NEXT BUTTONS */

        $("galleryLightboxPrevious").disabled =

            previewIndex === 0;


        $("galleryLightboxNext").disabled =

            previewIndex === visible.length - 1;


        $("galleryLightboxDownload").disabled = false;


        const kind = fileType(file);
        $("galleryLightboxCamera").hidden = !cameraType(file);

        try {

            const src = privateURL(

                file.fullPreviewUrl ||

                file.previewUrl

            );


            /* DISPLAY PHOTOGRAPH */

            if (kind === "image") {

                const image = $("galleryLightboxImage");

                image.alt =

                    file.filename || "Client photograph";


                show("galleryLightboxImage", true);

                image.src = src;

            }


            /* DISPLAY VIDEO */

            else if (kind === "video") {

                show("galleryLightboxVideo", true);

                $("galleryLightboxVideo").src = src;

            }


            /* OTHER FILE TYPES */

            else {

                show("galleryLightboxFallback", true);

            }


        } catch {

            show("galleryLightboxFallback", true);

        }

    }


    /* ==========================================
       21 | OPEN CENTERED MEDIA PREVIEW
       ========================================== */

    function openPreview(index, button) {

        if (

            !active ||

            !selected ||

            !visible[index]

        ) return;


        opener = button;

        previewIndex = index;


        renderPreview();


        if (!dialog.open) {

            dialog.showModal();

        }


        document.body.classList.add(

            "gallery-lightbox-open"

        );


        $("galleryLightboxClose").focus();

    }


    /* PREVIOUS AND NEXT FILES */

    function step(direction) {

        const index = previewIndex + direction;


        if (

            !dialog.open ||

            index < 0 ||

            index >= visible.length

        ) return;


        previewIndex = index;

        renderPreview();

    }


    /* HANDLE UNAVAILABLE MEDIA */

    for (const [id, kind] of [

        ["galleryLightboxImage", "image"],

        ["galleryLightboxVideo", "video"]

    ]) {

        $(id).addEventListener("error", () => {

            if (

                dialog.open &&

                !$(id).hidden &&

                fileType(visible[previewIndex] || {}) === kind

            ) {

                show(id, false);

                show("galleryLightboxFallback", true);

            }

        });

    }


    /* ==========================================
       22 | LIGHTBOX CONTROLS
       ========================================== */

    $("galleryLightboxClose").addEventListener(

        "click",

        () => closePreview()

    );


    $("galleryLightboxPrevious").addEventListener(

        "click",

        () => step(-1)

    );


    $("galleryLightboxNext").addEventListener(

        "click",

        () => step(1)

    );


    /* CLOSE WITH ESCAPE KEY */

    dialog.addEventListener("cancel", event => {

        event.preventDefault();

        closePreview();

    });


    /* CLOSE BY CLICKING OUTSIDE IMAGE FRAME */

    dialog.addEventListener("click", event => {

        if (event.target === dialog) {

            closePreview();

        }

    });


    /* KEYBOARD IMAGE NAVIGATION */

    dialog.addEventListener("keydown", event => {

        // Preserve native video keyboard controls.

        if (event.target.closest("video")) return;


        if (

            event.key === "ArrowLeft" ||

            event.key === "ArrowRight"

        ) {

            event.preventDefault();


            step(

                event.key === "ArrowLeft"

                    ? -1

                    : 1

            );

        }

    });


    /* DOWNLOAD CURRENTLY PREVIEWED FILE */

    $("galleryLightboxDownload").addEventListener(

        "click",

        () => download(

            selected,

            visible[previewIndex]?.id,

            $("galleryLightboxDownload"),

            "galleryLightboxStatus"

        )

    );


    /* ==========================================
       23 | COLLECTION SEARCH AND SORTING
       ========================================== */

    $("collectionSearch").addEventListener(

        "input",

        renderCollections

    );


    $("collectionSort").addEventListener(

        "change",

        renderCollections

    );


    /* RETURN TO COLLECTIONS */

    $("backToCollections").addEventListener(

        "click",

        () => {

            if (active && !busy) {

                backToCollections();

            }

        }

    );


    $("galleryLightboxCamera").addEventListener("click", async event=>{
        const control=event.currentTarget;
        if(control.disabled)return;
        control.disabled=true;
        try{await saveToCamera(visible[previewIndex]);}
        catch(error){if(active)message("galleryLightboxStatus",error.message,true);}
        finally{control.disabled=false;}
    });

    /* ==========================================
       24 | GALLERY CATEGORY FILTERS

       All files
       Photography
       Videography
       Documents
       Other creative files
       ========================================== */

    document.querySelectorAll(".gallery-filter")

        .forEach(button => {

            button.addEventListener("click", () => {

                if (!active || !selected) return;


                filter = button.dataset.filter;

                renderFiles();

            });

        });


    /* ==========================================
       25 | DOWNLOAD ENTIRE COLLECTION
       ========================================== */

    $("downloadCollection").addEventListener(

        "click",

        downloadCollection

    );


    /* ==========================================
       26 | REFRESH CLIENT COLLECTIONS
       ========================================== */

    $("refreshGalleries").addEventListener(

        "click",

        () => {

            if (!active) return;


            void run(

                $("refreshGalleries"),

                "REFRESHING...",

                "galleryMessage",

                async () => {

                    await loadCollections();

                    backToCollections();

                }

            );

        }

    );


    /* ==========================================
       27 | SECURE CLIENT LOGOUT
       ========================================== */

    $("galleryLogout").addEventListener(

        "click",

        async () => {

            if (!active || (busy && !zipController)) return;


            busy = true;


            /* IMMEDIATELY CLEAR PRIVATE INFORMATION */

            lock("Signing out...");


            try {

                await api(

                    "/api/client/account/logout",

                    "POST",

                    {}

                );


                location.replace("client.html");


            } catch {

                lock(

                    "Gallery closed, but server logout could not be confirmed. " +

                    "Sign in again to retry logout.",

                    true

                );


            } finally {

                busy = false;

            }

        }

    );


    /* ==========================================
       28 | BACK-BUTTON PRIVACY PROTECTION
       ========================================== */

    window.addEventListener(

        "pagehide",

        () => lock("Checking account access...")

    );


    window.addEventListener(

        "pageshow",

        event => {

            if (event.persisted) {

                location.reload();

            }

        }

    );


    /* ==========================================
       29 | INITIALIZE PRIVATE CLIENT GALLERY
       ========================================== */

    async function initialize() {

        lock("Checking account access...");


        const started = generation;


        try {

            base = new URL(

                API_BASE || location.origin

            );


            /* ALLOW LOCAL DEVELOPMENT */

            const local =

                base.protocol === "http:" &&

                [

                    "localhost",

                    "127.0.0.1",

                    "[::1]"

                ].includes(base.hostname);


            /* VERIFY BACKEND CONFIGURATION */

            if (

                (base.protocol !== "https:" && !local) ||

                base.username ||

                base.password

            ) {

                throw new Error(

                    "Use an HTTPS backend or local development server."

                );

            }


            /* GITHUB PAGES BACKEND CHECK */

            if (!window.MonseAPI?.isConfigured()) throw new Error("Supabase connection unavailable.");


            /* LOAD AUTHORIZED COLLECTIONS */

            await loadCollections();


            /* CHECK FOR A SPECIFIC GALLERY LINK */

            const id = new URLSearchParams(

                location.search

            ).get("project");


            if (id) {

                if (

                    collections.some(row =>

                        String(row.id) === id

                    )

                ) {

                    await run(

                        null,

                        "",

                        "galleryMessage",

                        () => openGallery(id)

                    );

                } else {

                    message(

                        "galleryMessage",

                        "That collection is not available to this account.",

                        true

                    );

                }

            }


        } catch (error) {

            if (generation === started) {

                lock(error.message, true);

            }

        }

    }


    /* ==========================================
       30 | START PRIVATE CLIENT GALLERY
       ========================================== */

    void initialize();

});


/* ==========================================
   END OF MONSE MEDIA PRIVATE CLIENT GALLERY
   ========================================== */
