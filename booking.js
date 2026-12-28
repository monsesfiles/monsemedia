/* ==========================================
   MONSE MEDIA | BOOKING.JS
   Public Inquiries & Client Bookings
   Email Notification Preferences
   Requires: supabase.js
   ========================================== */

"use strict";

document.addEventListener("DOMContentLoaded", () => {

    const API = window.MonseAPI;
    const $ = id => document.getElementById(id);

    const form = $("booking-form") || $("inquiry-form");

    const status = $("booking-status") ||
        $("contact-form-status");

    if (!form || !status) return;

    const accountBooking = form.id === "booking-form";

    const button = form.querySelector('[type="submit"]');

    const preferenceUpdate = $("updateEmailPreferences");

    const reminderChoices = $("bookingEmailChoices");

    const reminderKeys = [
        "week_before",
        "day_before",
        "morning_of"
    ];

    const acknowledgment = $("bookingAcknowledgment") ||
        form.querySelector('[name="booking_acknowledgment"]');

    const controller = new AbortController();

    let sending = false;
    let leaving = false;
    let locked = false;
    let publicAttempt = null;


    /* ==========================================
       01 | FORM MESSAGES
       ========================================== */

    function message(value, type = "") {

        status.classList.remove(
            "success",
            "error",
            "is-error"
        );

        if (type) status.classList.add(type);

        if (type === "error") {

            status.classList.add("is-error");

        }

        status.textContent = value;

    }


    /* CREATE CLIENT PORTAL LINKS */

    function addLink(address, label) {

        const link = document.createElement("a");

        link.href = address;

        link.textContent = label;

        link.style.cssText =
            "display:block;" +
            "margin-top:15px;" +
            "color:inherit;" +
            "text-decoration:underline";

        status.append(link);

    }


    /* ==========================================
       02 | OPTIONAL EMAIL REMINDERS
       ========================================== */

    /* DISABLE ANY REMAINING SMS CHECKBOXES */

    for (const input of form.querySelectorAll(
        '[name="sms_consent"]'
    )) {

        input.checked = false;

        input.disabled = true;

        const label = input.closest("label") ||
            input.labels?.[0];

        if (label) label.hidden = true;

        input.hidden = true;

    }


    /* ENABLE EMAIL PREFERENCES WHEN REQUESTED */

    function syncReminders() {

        if (reminderChoices) {

            reminderChoices.disabled =

                !accountBooking ||

                preferenceUpdate?.checked !== true;

        }

    }

    preferenceUpdate?.addEventListener(
        "change",
        syncReminders
    );

    form.addEventListener("reset", () => {

        queueMicrotask(syncReminders);

    });

    syncReminders();


    /* ==========================================
       03 | VALIDATE BOOKING DETAILS
       ========================================== */

    function collectInquiry() {

        const data = new FormData(form);

        const read = key =>
            String(data.get(key) || "").trim();


        /* PROJECT INFORMATION */

        const inquiry = {

            service: read("service"),

            event_type:
                read("event_type") || "Custom project",

            event_date: read("event_date"),

            event_location: read("event_location"),

            message: read("message")

        };


        /* PUBLIC CLIENT INFORMATION */

        if (!accountBooking) {

            inquiry.name = read("name");

            inquiry.email = read("email");

            if (

                !inquiry.name ||

                inquiry.name.length > 120 ||

                inquiry.email.length > 254 ||

                !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/
                    .test(inquiry.email)

            ) {

                throw new Error(
                    "Enter a valid name and email address."
                );

            }

            inquiry.website = read("website");

        }


        /* VALIDATE REQUIRED INFORMATION */

        if (!inquiry.service || !inquiry.message) {

            throw new Error(
                "Please complete all required fields."
            );

        }


        /* VALIDATE FIELD LENGTHS */

        if (

            inquiry.service.length > 80 ||

            inquiry.event_type.length > 100 ||

            inquiry.event_location.length > 200 ||

            inquiry.message.length > 5000

        ) {

            throw new Error(
                "Some booking details are too long. Please shorten them."
            );

        }


        /* VALIDATE REQUESTED DATE */

        if (inquiry.event_date) {

            const date = new Date(
                inquiry.event_date + "T00:00:00Z"
            );

            if (

                !/^\d{4}-\d{2}-\d{2}$/
                    .test(inquiry.event_date) ||

                Number.isNaN(date.getTime()) ||

                date.toISOString().slice(0, 10) !==
                    inquiry.event_date

            ) {

                throw new Error(
                    "Choose a valid date."
                );

            }

        }


        /* ==========================================
           RETURNING CLIENT INFORMATION
           ========================================== */

        if (accountBooking) {

            inquiry.event_date_end = read("event_date_end");
            if(inquiry.event_date_end && (!inquiry.event_date || inquiry.event_date_end < inquiry.event_date || (Date.parse(inquiry.event_date_end)-Date.parse(inquiry.event_date))/86400000>366))throw new Error("Choose an end date within one year of your preferred date.");
            inquiry.event_time = read("event_time");
            inquiry.event_address = read("event_address");
            inquiry.pinterest = read("pinterest");
            inquiry.reference_files = data.getAll("reference_files").filter(file => file instanceof File && file.name);
            if(inquiry.event_address.length>250)throw new Error("Please shorten the address.");
            if(inquiry.pinterest){
                let url;
                try{url=new URL(inquiry.pinterest);}catch{throw new Error("Enter a valid Pinterest link.");}
                const host=url.hostname.toLowerCase();
                if(url.protocol!=="https:"||url.username||url.password||inquiry.pinterest.length>2048||
                  !(host==="pin.it"||host==="pinterest.com"||host.endsWith(".pinterest.com")||
                  host==="pinterest.co.uk"||host.endsWith(".pinterest.co.uk")))
                    throw new Error("Enter an HTTPS Pinterest or pin.it link.");
                inquiry.pinterest=url.href;
            }
            const allowed=new Set(["image/jpeg","image/png","image/webp","image/heic","image/heif"]);
            const typeFor=file=>file.type||({jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",heic:"image/heic",heif:"image/heif"}[file.name.split(".").pop().toLowerCase()]||"");
            if(inquiry.reference_files.length>10)throw new Error("Please select no more than 10 inspiration images.");
            for(const file of inquiry.reference_files){
                if(!allowed.has(typeFor(file))||file.size>10485760||file.size===0)
                    throw new Error("Each inspiration image must be JPEG, PNG, WebP, HEIC or HEIF and no larger than 10 MB.");
            }

            inquiry.timezone =
                read("timezone") || "America/Chicago";


            /* VALIDATE SESSION TIME */

            if (

                inquiry.event_time &&

                !/^([01]\d|2[0-3]):[0-5]\d$/
                    .test(inquiry.event_time)

            ) {

                throw new Error(
                    "Choose a valid session time."
                );

            }

            if (

                inquiry.event_time &&
                !inquiry.event_date

            ) {

                throw new Error(
                    "Choose a date for your requested time."
                );

            }


            /* VALIDATE TIME ZONE */

            try {

                new Intl.DateTimeFormat("en-US", {

                    timeZone: inquiry.timezone

                });

            } catch {

                throw new Error(
                    "Choose a valid time zone."
                );

            }


            /* BOOKING ACKNOWLEDGMENT */

            if (!acknowledgment?.checked) {

                throw new Error(
                    "Please acknowledge that this is a request, not a confirmed booking."
                );

            }

            inquiry.booking_acknowledgment =
                acknowledgment?.checked === true;


            /* ==========================================
               EMAIL NOTIFICATION PREFERENCES
               ========================================== */

            /*
                Only update account preferences when
                the client explicitly requests a change.

                Otherwise, preserve existing preferences.
            */

            if (preferenceUpdate?.checked === true) {

                if (

                    !reminderChoices ||

                    reminderChoices.matches(":disabled")

                ) {

                    throw new Error(
                        "Email reminder choices are unavailable."
                    );

                }

                inquiry.email_preferences = {};

                for (const key of reminderKeys) {

                    const input =
                        reminderChoices.querySelector(
                            `[name="${key}"]`
                        );

                    if (

                        !input ||

                        input.type !== "checkbox"

                    ) {

                        throw new Error(
                            "Email reminder choices are incomplete."
                        );

                    }

                    inquiry.email_preferences[key] =
                        input.checked;

                }

            }

        }

        return inquiry;

    }


    /* ==========================================
       04 | SUBMIT TO SUPABASE DATABASE
       ========================================== */

    async function sendToDatabase(inquiry) {

        if (!API?.isConfigured()) {

            throw new Error(
                "Secure account services are unavailable. Open Monse Media over HTTPS."
            );

        }

        const options = {

            signal: controller.signal

        };


        /* RETURNING CLIENT REQUEST */

        if (accountBooking) {

            const session = await API.account(

                "/session",

                "GET",

                undefined,

                options

            );


            /* VERIFY SIGNED-IN ACCOUNT */

            if (

                session?.authenticated !== true ||

                !session.profile?.id

            ) {

                throw new Error(
                    "Please sign in again before booking."
                );

            }


            /* SAVE REQUEST TO CLIENT ACCOUNT */

            const result = await API.account(

                "/inquiries",

                "POST",

                inquiry,

                options

            );

            if (result?.ok !== true) {

                throw new Error(
                    "Booking could not be confirmed."
                );

            }

            return result;

        }


        /* PUBLIC BOOKING REQUEST */

        const result = await API.request(

            "/api/inquiries",

            "POST",

            inquiry,

            {

                ...options,

                public: true

            }

        );

        if (result?.ok !== true) {

            throw new Error(
                "Inquiry could not be confirmed."
            );

        }

        return result;

    }


    /* ==========================================
       05 | PUBLIC CONTACT INQUIRIES VIA FORMSPREE
       ========================================== */

    /*
        Public contact inquiries use the verified Formspree
        endpoint on any hosting provider, including Cloudflare Pages.

        Private account requests must use the
        authenticated Supabase backend.
    */

    async function sendToFormspree(inquiry) {

        const endpoint = new URL(

            form.getAttribute("action") || "",

            location.href

        );


        /* VALIDATE FORMSPREE ADDRESS */

        if (

            endpoint.origin !== "https://formspree.io" ||

            !/^\/f\/[A-Za-z0-9_-]+\/?$/
                .test(endpoint.pathname) ||

            endpoint.username ||

            endpoint.password ||

            endpoint.search ||

            endpoint.hash

        ) {

            throw new Error(
                "The public contact form is not configured."
            );

        }


        /* ONLY SEND PUBLIC INQUIRY INFORMATION */

        const data = new FormData();
        const subject = form.querySelector('[name="_subject"]')?.value;
        if (subject) data.append("_subject", subject);
        if(inquiry.submission_id)data.append("submission_id",inquiry.submission_id);

        for (const key of [

            "name",

            "email",

            "service",

            "event_type",

            "event_date",

            "event_location",

            "message",

            "website"

        ]) {

            data.append(

                key,

                inquiry[key] || ""

            );

        }


        /* SUBMIT PUBLIC EMAIL REQUEST */

        const response = await fetch(endpoint, {

            method: "POST",

            headers: {

                Accept: "application/json"

            },

            credentials: "omit",

            redirect: "error",

            referrerPolicy: "no-referrer",

            signal: controller.signal,

            body: data

        });

        const result = await response.json()
            .catch(() => ({}));

        if (!response.ok || result.ok !== true) {

            throw new Error(
                "Email submission could not be confirmed."
            );

        }

    }


    /* ==========================================
       06 | PRIVATE CLIENT PORTAL LINK
       ========================================== */

    function showPortalLink(address) {

        if (

            typeof address !== "string" ||

            !address

        ) return;

        try {

            const url = new URL(
                address,
                location.href
            );

            const expected = new URL(
                "client.html",
                location.href
            );

            const token = new URLSearchParams(

                url.hash.slice(1)

            ).get("token") || "";


            /* VERIFY PRIVATE PORTAL LINK */

            if (

                url.origin !== expected.origin ||

                url.username ||

                url.password ||

                ![
                    expected.pathname,
                    "/client.html"
                ].includes(url.pathname) ||

                url.search ||

                !/^[A-Za-z0-9_-]{40,100}$/
                    .test(token)

            ) return;


            /* CREATE VERIFIED PORTAL URL */

            expected.hash = new URLSearchParams({

                token

            }).toString();

            addLink(

                expected.href,

                "OPEN YOUR PRIVATE CLIENT PORTAL ↗"

            );


            /* CLIENT PRIVACY NOTICE */

            const note =
                document.createElement("small");

            note.textContent =
                "Save this confidential link. Do not share it.";

            status.append(note);

        } catch {

            // Do not display unverified links.

        }

    }


    /* ==========================================
       07 | HANDLE BOOKING SUBMISSION
       ========================================== */

    form.addEventListener("submit", async event => {

        event.preventDefault();


        /* PREVENT DUPLICATE REQUESTS */

        if (

            sending ||

            leaving ||

            locked ||

            button?.matches(":disabled") ||

            !form.reportValidity()

        ) return;


        /* COLLECT AND VALIDATE INFORMATION */

        let inquiry;

        try {

            inquiry = collectInquiry();

        } catch (error) {

            return message(

                error.message,

                "error"

            );

        }


        /* DISPLAY SENDING STATUS */

        sending = true;

        const original = button?.textContent;

        if (button) {

            button.disabled = true;

            button.textContent =
                "SENDING REQUEST...";

        }

        message(inquiry.reference_files?.length ? "Submitting your request and uploading inspiration images…" : "Submitting your request...");


        try {


            /* PUBLIC CONTACT INQUIRIES — FORMSPREE */

            if (!accountBooking) {

                // Preserve Formspree email delivery; mirror into the write-only Studio intake.
                // If one destination succeeds, never ask the client to resubmit the same request.
                if(inquiry.website)throw new Error("Please leave the website field blank.");
                const signature=JSON.stringify(inquiry);
                if(!publicAttempt||publicAttempt.signature!==signature)publicAttempt={signature,id:crypto.randomUUID()};
                inquiry.submission_id=publicAttempt.id;
                const [emailResult,studioResult]=await Promise.allSettled([
                    sendToFormspree(inquiry),
                    API?.publicInquiry ? API.publicInquiry(inquiry,controller.signal) : Promise.reject(new Error("Studio intake unavailable."))
                ]);
                if (leaving) return;
                const emailOK=emailResult.status==="fulfilled",studioOK=studioResult.status==="fulfilled";
                if(!emailOK&&!studioOK)throw new Error("Your request could not be confirmed. Please retry or contact Monse Media directly.");
                publicAttempt=null;
                form.reset();

                message(
                    "Thank you! Your message was received. Monse Media will be in touch soon.",
                    "success"
                );

                if (!matchMedia("(prefers-reduced-motion: reduce)").matches &&
                    typeof window.launchFireworks === "function") {
                    try { window.launchFireworks(); } catch { /* Inquiry already accepted. */ }
                }

                return;

            }


            /* SAVE AUTHENTICATED BOOKING TO PRIVATE DATABASE */

            if(window.MonseBookingDraft) inquiry.reference_files=await window.MonseBookingDraft.beforeSubmit(inquiry);
            const result =
                await sendToDatabase(inquiry);

            if (leaving) return;
            await window.MonseBookingDraft?.finishSubmit();
            if (leaving) return;
            form.reset();


            /* SUCCESS MESSAGE */

            message(

                "Your request was received! It is awaiting review, not confirmed.",

                "success"

            );


            /* RETURNING CLIENT CONFIRMATION */

            if (accountBooking) {


                if(inquiry.reference_files?.length){
                    const note=document.createElement("p");
                    const uploaded=result.referenceUploads?.uploaded||0;
                    const failed=result.referenceUploads?.failed||0;
                    note.textContent=failed
                      ? uploaded+" inspiration image(s) uploaded; "+failed+" could not be uploaded. Your request is saved. Please contact Monse Media with any missing references."
                      : uploaded+" inspiration image(s) uploaded successfully.";
                    status.append(note);
                }

                /* EMAIL REMINDER CONFIRMATION */

                if (inquiry.email_preferences) {

                    const note =
                        document.createElement("p");

                    note.textContent =

                        result.emailPreferencesSaved === true

                            ? "Your account-wide email reminder preferences were saved. Reminders require a confirmed appointment and an active email service."

                            : "Your booking was received, but your reminder preference update was not confirmed. Check your account settings.";

                    status.append(note);

                }


                /* RETURN TO CLIENT DASHBOARD */

                addLink(

                    "dashboard.html",

                    "RETURN TO MY DASHBOARD ↗"

                );

            } else {


                /* NEW CLIENT PRIVATE PORTAL */

                showPortalLink(result.portalUrl);

            }


            /* SUCCESS ANIMATION */

            if (

                !matchMedia(
                    "(prefers-reduced-motion: reduce)"
                ).matches &&

                typeof window.launchFireworks === "function"

            ) {

                try {

                    window.launchFireworks();

                } catch {

                    // Request already saved.

                }

            }


        } catch (error) {

            if (leaving) return;


            /* ACCOUNT SESSION EXPIRED */

            if (

                accountBooking &&

                [401, 403].includes(error.status)

            ) {

                locked = true;

                message(

                    "Please sign in again before submitting a request.",

                    "error"

                );

                addLink(

                    "client.html",

                    "SIGN IN ↗"

                );


            /* BACKEND NOT CONNECTED */

            } else if (

                accountBooking &&

                error.status === 404

            ) {

                message(

                    "The returning-client booking service is not connected yet.",

                    "error"

                );


            /* GENERAL SUBMISSION ERROR */

            } else {

                message(

                    (

                        error.message ||

                        "Submission could not be confirmed."

                    ) +

                    " If the submission may have reached the server, contact Monse Media before retrying.",

                    "error"

                );

            }

        } finally {


            /* RESTORE SUBMIT BUTTON */

            sending = false;
            if(accountBooking)window.MonseBookingDraft?.resumeAfterError();

            if (button) {

                button.textContent = original;

                button.disabled =
                    leaving || locked;

            }

        }

    });


    /* ==========================================
       08 | PAGE PRIVACY
       ========================================== */

    window.addEventListener("pagehide", () => {

        leaving = true;

        controller.abort();

        if (accountBooking) {

            form.reset();

        }

        message("");

        if (button) {

            button.disabled = true;

        }

    });


    /* REVERIFY ACCESS ON BACK NAVIGATION */

    window.addEventListener("pageshow", event => {

        if (event.persisted) {

            location.reload();

        }

    });

});


/* ==========================================
   END OF MONSE MEDIA BOOKING.JS
   ========================================== */