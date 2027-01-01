"""Monse Media consent-based reminder worker. Runs only in GitHub Actions."""
import hashlib
from html import escape
import json
import os
import re
import smtplib
import ssl
import sys
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from urllib.parse import urlencode, quote
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from zoneinfo import ZoneInfo

BASE = "https://shbecujbizdpikbdgqgb.supabase.co"
SITE = "https://monsemedia.pages.dev/"
SENDER = "mindymonserrath@gmail.com"
KEY = os.environ.get("SUPABASE_REMINDER_KEY", "").strip()
PASSWORD = os.environ.get("MONSE_SMTP_PASSWORD", "").replace(" ", "")
UTC = timezone.utc
APPT = "id,project_id,revision,status,starts_at,date,time,timezone,location"
PREF = {"week": "week_before", "day": "day_before", "morning": "morning_of"}

# Explicit stable IDs only. This is not a generic worker off switch and must never be inferred from an email.
UUID_PATTERN = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", re.ASCII)
SUPPRESSED_PROJECTS = frozenset()
SUPPRESSED_GALLERIES = frozenset()


def dispatch_scope(value):
    if not value:
        return frozenset(), frozenset()
    try:
        if len(value) > 8000:
            raise ValueError()
        def unique(pairs):
            result = dict(pairs)
            if len(result) != len(pairs):
                raise ValueError()
            return result
        document = json.loads(value, object_pairs_hook=unique)
        if type(document) is not dict or set(document) != {"project_ids", "gallery_ids"}:
            raise ValueError()
        def ids(key):
            items = document[key]
            if type(items) is not list or len(items) > 75 or any(type(x) is not str or not UUID_PATTERN.fullmatch(x) for x in items):
                raise ValueError()
            if len(set(items)) != len(items):
                raise ValueError()
            return frozenset(items)
        return ids("project_ids"), ids("gallery_ids")
    except (ValueError, TypeError, RecursionError):
        raise RuntimeError("Invalid exact legacy dispatch suppression configuration.") from None


def project_filter():
    return {"project_id":"not.in.(" + ",".join(sorted(SUPPRESSED_PROJECTS)) + ")"} if SUPPRESSED_PROJECTS else {}


def suppress_project(project_id):
    return isinstance(project_id, str) and project_id in SUPPRESSED_PROJECTS


def suppress_gallery(gallery_id, gallery):
    return gallery_id in SUPPRESSED_GALLERIES or suppress_project(gallery.get("payment_project_id") if gallery else None)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

OPENER = build_opener(NoRedirect())

def now():
    return datetime.now(UTC)

def iso(value):
    return value.isoformat()

def parse(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))

def request(path, params=None, method="GET", data=None, prefer=None):
    headers = {"apikey": KEY, "Accept": "application/json"}
    if not KEY.startswith("sb_secret_"):
        raise RuntimeError("A Supabase secret API key is required.")
    if prefer:
        headers["Prefer"] = prefer
    body = None
    if data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    url = BASE + path + ("?" + urlencode(params) if params else "")
    try:
        with OPENER.open(Request(url, data=body, headers=headers, method=method), timeout=20) as response:
            raw = response.read()
            return json.loads(raw) if raw else None
    except HTTPError as error:
        raise RuntimeError("Supabase request failed (HTTP %s)." % error.code) from None

def rows(table, **params):
    return request("/rest/v1/" + table, params)

def one(table, **params):
    items = rows(table, limit=1, **params)
    return items[0] if items else None

def status(row_id, value):
    data = {"status": value, "updated_at": iso(now())}
    if value == "sent":
        data["sent_at"] = iso(now())
    result = request("/rest/v1/email_reminders", {"id": "eq." + row_id, "status": "eq.processing", "select": "id"}, "PATCH", data, "return=representation")
    if not result:
        raise RuntimeError("Reminder state changed before final update.")

def windows(appointment):
    start = parse(appointment["starts_at"])
    zone = ZoneInfo(appointment["timezone"])
    local = start.astimezone(zone)
    morning = local.replace(hour=8, minute=0, second=0, microsecond=0).astimezone(UTC)
    week = start - timedelta(days=7)
    day = start - timedelta(days=1)
    result = [("week", week, min(week + timedelta(hours=24), day)),
              ("day", day, min(day + timedelta(hours=12), start))]
    if morning < start:
        result.append(("morning", morning, start))
    return result

def eligible(appointment, kind):
    project = one("projects", select="id,account_id,status", id="eq." + appointment["project_id"])
    if not project or not project["account_id"] or project["status"] in ("cancelled", "declined"):
        return None
    account = project["account_id"]
    prefs = one("email_preferences", select="account_id,week_before,day_before,morning_of", account_id="eq." + account)
    if not prefs or prefs.get(PREF[kind]) is not True:
        return None
    user = request("/auth/v1/admin/users/" + quote(account, safe=""))
    if user and "user" in user:
        user = user["user"]
    if not user or not user.get("email_confirmed_at") or not user.get("email") or user.get("deleted_at"):
        return None
    if user.get("banned_until") and parse(user["banned_until"]) > now():
        return None
    return user["email"]

def send(recipient, subject, body, html_body=None, copy_studio=False):
    if any(c in recipient for c in "\r\n,;") or "@" not in recipient:
        raise ValueError("Invalid recipient.")
    message = EmailMessage()
    message["From"] = "Monse Media <" + SENDER + ">"
    message["To"] = recipient
    message["Subject"] = subject
    recipients = [recipient]
    if copy_studio and recipient.strip().lower() != SENDER.lower():
        message["Bcc"] = SENDER
        recipients.append(SENDER)
    message.set_content(body)
    if html_body:
        message.add_alternative(html_body, subtype="html")
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=20, context=ssl.create_default_context()) as smtp:
        smtp.login(SENDER, PASSWORD)
        refused = smtp.send_message(message, from_addr=SENDER, to_addrs=recipients)
        if refused:
            raise RuntimeError("SMTP recipient was refused.")

def process():
    sent = skipped = uncertain = 0
    cursor = 0
    cutoff = now()
    while True:
        batch = rows(
                     "appointments", select=APPT, status="eq.confirmed",
                     **{"and": "(starts_at.gt." + iso(cutoff) + ",starts_at.lte." + iso(cutoff + timedelta(days=8)) + ")"},
                     order="starts_at.asc,id.asc", limit=100, offset=cursor, **project_filter())
        if not batch:
            break
        for appointment in batch:
            if suppress_project(appointment.get("project_id")):
                continue
            for kind, due, expires in windows(appointment):
                if not due <= now() < expires:
                    continue
                recipient = eligible(appointment, kind)
                if not recipient:
                    continue
                claim = {"appointment_id": appointment["id"], "appointment_revision": appointment["revision"],
                         "kind": kind, "due_at": iso(due), "expires_at": iso(expires),
                         "status": "processing", "claimed_at": iso(now()), "updated_at": iso(now())}
                claimed = request("/rest/v1/email_reminders",
                                  {"on_conflict": "appointment_id,appointment_revision,kind", "select": "id"},
                                  "POST", claim, "resolution=ignore-duplicates,return=representation")
                if not claimed:
                    continue
                row_id = claimed[0]["id"]
                try:
                    fresh = one("appointments", select=APPT, id="eq." + appointment["id"])
                    if not fresh or fresh["status"] != "confirmed" or fresh["revision"] != appointment["revision"] or suppress_project(fresh.get("project_id")) or not due <= now() < expires:
                        status(row_id, "cancelled")
                        skipped += 1
                        continue
                    recipient = eligible(fresh, kind)
                    if not recipient:
                        status(row_id, "skipped")
                        skipped += 1
                        continue
                    local = parse(fresh["starts_at"]).astimezone(ZoneInfo(fresh["timezone"]))
                    subject = {"week":"Your Monse Media session is coming up", "day":"Your Monse Media session is tomorrow", "morning":"Your Monse Media session is today"}[kind]
                    body = ("Hello!\n\nThis is your requested appointment reminder from Monse Media.\n\n"
                            + "Date and time: " + local.strftime("%A, %B %d, %Y at %I:%M %p %Z") + "\n"
                            + "Location: " + fresh["location"] + "\n\n"
                            + "Review your session: " + SITE + "dashboard.html\n"
                            + "Manage reminders: " + SITE + "client-settings.html#notifications\n\n"
                            + "Monse Media")
                    send(recipient, subject, body)
                    status(row_id, "sent")
                    sent += 1
                except Exception:
                    # Delivery may have been accepted before a connection failed.
                    # Never auto-resend a claimed item, avoiding duplicate mail.
                    try:
                        status(row_id, "unknown")
                    except Exception:
                        pass
                    uncertain += 1
                if sent + uncertain >= 30:
                    print("Run limit reached. Remaining reminders will be checked on the next run.")
                    return sent, skipped, uncertain
        if len(batch) < 100:
            break
        cursor += 100
    return sent, skipped, uncertain

def process_gallery_invitations():
    """Send expressly queued private gallery invitations; never log recipient or token."""
    request("/rest/v1/delivery_emails", {"status":"eq.processing", "updated_at":"lt." + iso(now()-timedelta(hours=1))},
            "PATCH", {"status":"unknown", "token":None, "updated_at":iso(now())}, "return=minimal")
    batch = rows("delivery_emails", select="id,gallery_id,token", status="eq.pending", order="created_at.asc", limit=30)
    sent = unknown = 0
    for item in batch:
        claimed = request("/rest/v1/delivery_emails", {"id":"eq."+item["id"],"status":"eq.pending","select":"id"},
                          "PATCH", {"status":"processing","updated_at":iso(now())}, "return=representation")
        if not claimed:
            continue
        final = "cancelled"
        try:
            gallery_id = item["gallery_id"]
            if gallery_id in SUPPRESSED_GALLERIES:
                continue
            fields = "id,client_id,title,published,token_hash,invite_expires_at"
            if SUPPRESSED_PROJECTS:
                fields += ",payment_project_id"
            gallery = one("delivery_galleries", select=fields, id="eq."+gallery_id)
            if suppress_gallery(gallery_id, gallery):
                continue
            token = item["token"]
            if (gallery and gallery["published"] and token and gallery["token_hash"] == hashlib.sha256(token.encode()).hexdigest()
                    and gallery["invite_expires_at"] and parse(gallery["invite_expires_at"]) > now()):
                client = one("delivery_clients", select="email,first_name", id="eq."+gallery["client_id"])
                if client:
                    link = SITE + "private-gallery.html#token=" + token
                    body = ("Hi " + client["first_name"] + ",\n\nYour Monse Media photographs are ready!\n\n"
                            + "View and download your private gallery: " + link + "\n\n"
                            + "You can create an account using this same email address to see your past galleries: "
                            + SITE + "client.html\n\nPlease keep this private link confidential.\n\nThank you,\nMonse Media")
                    html_body = ('<!doctype html><html><body style="margin:0;background:#140b10;color:#f0eae2;font-family:Arial,sans-serif;">'
                                 '<table width="100%" cellpadding="0" cellspacing="0" style="background:#140b10"><tr><td align="center" style="padding:28px 12px">'
                                 '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#201216;border:1px solid #63414a">'
                                 '<tr><td style="background:#080607;padding:32px;text-align:center;color:#f0eae2;font-size:22px;letter-spacing:4px">MONSE MEDIA</td></tr>'
                                 '<tr><td style="padding:30px;color:#f0eae2"><h1 style="font-size:26px;color:#f0eae2">Your gallery is ready.</h1>'
                                 '<p>Hi ' + escape(client["first_name"]) + ',</p><p>Your photographs from ' + escape(gallery["title"]) + ' are ready to view and download.</p>'
                                 '<p style="margin:32px 0"><a style="display:inline-block;padding:15px 24px;background:#852a32;color:#ffffff;text-decoration:none" href="' + escape(link, quote=True) + '">VIEW YOUR PRIVATE GALLERY</a></p>'
                                 '<p>Create an account with this same email address to access your past galleries.</p><p><a style="color:#f0eae2" href="' + SITE + 'client.html">Create your account</a></p>'
                                 '<p>Please keep this private link confidential. Thank you for trusting Monse Media.</p></td></tr></table></td></tr></table></body></html>')
                    send(client["email"], "Your Monse Media gallery is ready", body, html_body, copy_studio=True)
                    final = "sent"
                    sent += 1
        except Exception:
            final = "unknown"
            unknown += 1
        finally:
            request("/rest/v1/delivery_emails", {"id":"eq."+item["id"], "status":"eq.processing"},
                    "PATCH", {"status":final,"token":None,"updated_at":iso(now())}, "return=minimal")
    print("Gallery invitation run: sent=%d uncertain=%d" % (sent, unknown))


def notice_mark(row_id, state):
    data = {"email_state": state}
    if state == "sent":
        data["sent_at"] = iso(now())
    result = request("/rest/v1/studio_notifications",
                     {"id": "eq." + row_id, "email_state": "eq.processing", "select": "id"},
                     "PATCH", data, "return=representation")
    if not result:
        raise RuntimeError("Notification state changed before final update.")

def owner_notice_window(current, configured_hour):
    """Return a Central day start when opted in and inside the chosen hour."""
    if not configured_hour or not configured_hour.isascii() or not configured_hour.isdecimal():
        return None
    if not (0 <= int(configured_hour) <= 23):
        return None
    local = current.astimezone(ZoneInfo("America/Chicago"))
    if local.hour != int(configured_hour):
        return None
    return local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(UTC)

def owner_notice_due(current):
    """Digest is optional; unset keeps the existing owner delivery interval."""
    configured = os.environ.get("MONSE_STUDIO_DIGEST_HOUR_CT", "").strip()
    if not configured:
        return True, False
    day_start = owner_notice_window(current, configured)
    if day_start is None:
        return False, True
    # The workflow serializes runs. A claim or an unresolved delivery attempt
    # is enough to defer additional notices until tomorrow; never risk a second
    # owner email if the first SMTP submission's outcome was uncertain.
    attempted = one("studio_notifications", select="id", audience="eq.studio",
                    email_state="in.(processing,sent,unknown)",
                    claimed_at="gte."+iso(day_start))
    return not attempted, True

def process_studio_notifications():
    """Private notifications; emails contain only a sign-in link and generic update."""
    request("/rest/v1/rpc/studio_prepare_payment_notices", method="POST", data={})
    path = "/rest/v1/studio_notifications"
    request(path, {"email_state":"eq.processing", "claimed_at":"lt."+iso(now()-timedelta(hours=1))},
            "PATCH", {"email_state":"unknown"}, "return=minimal")
    request(path, {"email_state":"eq.pending", "email_expires_at":"lte."+iso(now())},
            "PATCH", {"email_state":"skipped"}, "return=minimal")
    groups = {}
    sent = skipped = uncertain = 0
    try:
        owner_due, owner_daily = owner_notice_due(now())
    except Exception:
        owner_due, owner_daily = False, True
        print("Owner digest eligibility could not be verified.", file=sys.stderr)
        uncertain += 1
    # The opt-in owner's schedule never changes when client notices are handled.
    for audience in (("studio", "client") if owner_due else ("client",)):
        pending = rows("studio_notifications", select="id,audience,kind,title" + (",project_id" if SUPPRESSED_PROJECTS else ""), audience="eq."+audience,
                       email_state="eq.pending", email_expires_at="gt."+iso(now()),
                       order="created_at.asc,id.asc", limit=30, **project_filter())
        for row in pending:
            if suppress_project(row.get("project_id")):
                continue
            rid = row["id"]
            claimed = request(path, {"id":"eq."+rid, "email_state":"eq.pending", "select":"id"},
                              "PATCH", {"email_state":"processing","claimed_at":iso(now())}, "return=representation")
            if not claimed:
                continue
            try:
                ctx = request("/rest/v1/rpc/studio_notice_email_context", method="POST", data={"p_id":rid})
                if not ctx or ctx.get("audience") != audience:
                    notice_mark(rid, "skipped")
                    skipped += 1
                    continue
                key = (audience, ctx.get("account_id"))
                groups.setdefault(key, []).append((row,ctx))
            except Exception:
                try:
                    notice_mark(rid, "unknown")
                except Exception:
                    pass
                uncertain += 1
    for (audience, account), batch in groups.items():
        ready = []
        try:
            for row, ctx in batch:
                # The notice context intentionally omits project identity. Freshly verify the
                # persisted association on both client and Studio notice paths when cutover is scoped.
                if SUPPRESSED_PROJECTS:
                    current = one("studio_notifications", select="project_id", id="eq."+row["id"], email_state="eq.processing")
                    if not current or not current.get("project_id") or suppress_project(current["project_id"]):
                        notice_mark(row["id"], "skipped")
                        skipped += 1
                        continue
                fresh = request("/rest/v1/rpc/studio_notice_email_context", method="POST", data={"p_id":row["id"]})
                if fresh and fresh.get("audience") == audience and fresh.get("account_id") == account:
                    ready.append((row,fresh))
                else:
                    notice_mark(row["id"], "skipped")
                    skipped += 1
            if not ready:
                continue
            if audience == "studio":
                recipient = SENDER
                counts = {}
                for row, _ in ready:
                    counts[row["title"]] = counts.get(row["title"],0)+1
                subject = "Monse Media — Daily Studio digest" if owner_daily else "Monse Media — Studio notification"
                body = "You have new studio updates:\n\n" + "\n".join(
                    title + " (" + str(count) + ")" for title,count in counts.items())
                body += "\n\nReview securely in Studio: " + SITE + "admin.html?section=business#studioNotificationInbox"
            else:
                user = request("/auth/v1/admin/users/" + quote(account, safe=""))
                if user and "user" in user:
                    user = user["user"]
                if (not user or not user.get("email_confirmed_at") or not user.get("email")
                    or user.get("deleted_at") or user.get("is_anonymous")
                    or (user.get("banned_until") and parse(user["banned_until"]) > now())):
                    for row,_ in ready:
                        notice_mark(row["id"], "skipped")
                        skipped += 1
                    continue
                recipient = user["email"]
                if ready[-1][1].get("language") == "es":
                    subject = "Monse Media — Actualización de tu servicio"
                    body = ("Tienes una actualización en tu espacio de cliente. Inicia sesión para revisarla:\n"
                            + SITE + "dashboard.html#clientNotificationInbox\n\nPreferencias de correo: "
                            + SITE + "client-settings.html#booking-email-notifications")
                else:
                    subject = "Monse Media — Client Space update"
                    body = ("You have an update to your service. Sign in to review it securely:\n"
                            + SITE + "dashboard.html#clientNotificationInbox\n\nEmail preferences: "
                            + SITE + "client-settings.html#booking-email-notifications")
            send(recipient, subject, body)
            for row,_ in ready:
                notice_mark(row["id"], "sent")
                sent += 1
        except Exception:
            # A connection error may happen after SMTP accepts the message.
            # Never auto-resend uncertain claims.
            for row,_ in batch:
                try:
                    notice_mark(row["id"], "unknown")
                    uncertain += 1
                except Exception:
                    pass
    print("Studio notice run: sent=%d skipped=%d uncertain=%d" % (sent,skipped,uncertain))
    return uncertain

def main():
    global SUPPRESSED_PROJECTS, SUPPRESSED_GALLERIES
    SUPPRESSED_PROJECTS, SUPPRESSED_GALLERIES = dispatch_scope(os.environ.get("MONSE_LEGACY_DISPATCH_SUPPRESSION", ""))
    if not KEY.startswith("sb_secret_") or not PASSWORD:
        raise RuntimeError("Configure SUPABASE_REMINDER_KEY and MONSE_SMTP_PASSWORD in Actions secrets.")
    if os.environ.get("TEST_ONLY") == "true":
        rows("appointments", select="id", limit=1)
        send(SENDER, "Monse Media reminder delivery test",
             "Your scheduled reminder worker can connect to the database and send email. No client reminders were sent.")
        print("Database and self-addressed SMTP test passed.")
        return
    appointment_paused = os.environ.get("MONSE_PAUSE_LEGACY_APPOINTMENT_REMINDERS") == "true"
    if appointment_paused:
        print("Legacy appointment reminders paused.", flush=True)
    process_gallery_invitations()
    if os.environ.get('GALLERY_ONLY') == 'true':
        return
    uncertain = 0
    # Leave pending and uncertain history untouched while paused.
    if not appointment_paused:
        # A stale claim is never retried automatically: delivery is uncertain.
        request("/rest/v1/email_reminders", {"status":"eq.processing", "claimed_at":"lt." + iso(now() - timedelta(hours=1))},
                "PATCH", {"status":"unknown", "updated_at":iso(now())}, "return=minimal")
        sent, skipped, uncertain = process()
        print("Reminder run: sent=%d skipped=%d uncertain=%d" % (sent, skipped, uncertain))
    notice_uncertain = process_studio_notifications()
    if uncertain or notice_uncertain:
        sys.exit(1)

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Never log email addresses, appointment details, secrets, or raw HTTP errors.
        print("Reminder worker failed: " + type(error).__name__, file=sys.stderr)
        sys.exit(1)
