# Client Space payment options

1. In Studio → Monse Media → Projects, open a client project.
2. Open **Project progress & payments → Production and quote → Payment options & QR codes**.
3. Choose a preferred method and enter the verified business payment link or instructions. Add alternatives if the client can choose more than one way to pay.
4. Check each link and the preview against your business recipient before saving. Select **Share this timeline, quote, payment history and configured payment instructions** for the linked, verified client account.
5. The client sees selectable payment choices, current unpaid balance, and any outstanding deposit. Tap or scan a code to open the provider. A confirmed payment or refund is entered separately in the studio ledger. Paid and cancelled projects do not show payment links.

Supported links:
- Cash App business profile: exact `https://cash.app/$YourBusiness` link.
- PayPal: official PayPal.Me or PayPal payment page; confirm eligibility and business recipient before sharing.
- Zelle: exact URL supplied in a bank-issued Zelle QR code (`https://enroll.zellepay.com/qr-codes/?data=...`) if available. The client's banking app may need to scan the code; tap does not guarantee that the banking app opens.
- Chime and OnePay: eligible business recipient instructions only. Do not paste payer claim links, private account or routing numbers, cards, sign-in links or credentials. Cash/check and other arrangements use instructions.

Official provider guidance: [Cash App payment links](https://cash.app/press/cash-app-launches-payment-links), [PayPal.Me](https://www.paypal.com/us/cshelp/article/paypalme-frequently-asked-questions-help432), [Zelle QR codes](https://enroll.zellepay.com/qr-codes/), [Chime Pay Anyone](https://help.chime.com/hc/en-us/articles/235063248-How-do-I-request-or-pay-money-with-Chime-s-Pay-Anyone-feature), [OnePay One to One](https://www.onepay.com/help-center/articles/one-to-one).

The QR renderer is the local, MIT-licensed Nayuki QR Code Generator, pinned to upstream commit 9a217d443937f60cc56c1458c39a211d7f2d3af5; the license is embedded in `vendor/qrcodegen.js`. It encodes the validated link directly, with a four-module quiet zone. No payment details are transmitted to a remote QR service, and no payment is initiated by the site. App / browser choice is controlled by the client's device and provider. Do not enable a method until you have verified that provider and account can accept business payments. No webhook or other automatic payment verification has been configured.
