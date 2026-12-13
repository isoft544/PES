PESNICOM — FRONT-END DEMO (Security & UX overhaul)

Pages
- index.html            Home + prepaid card builder
- cards.html            Purchased cards, balances, flip UI
- cart.html             Cart, summary, PIN-secured checkout
- activity.html         Transaction history
- profile.html          Centered profile, masked account, PIN nav, verify status
- pin-set.html          Set / change 4-digit transaction PIN
- pin-reset.html        Request PIN reset link (email)
- pin-forgot.html       Forgot PIN → contact customer service
- verify-identity.html  Phone + NIN verification (unlocks account number)
- login.html            Bank-grade sign-in (email/phone → password → OTP)
- signup.html           Surname / middle / first → email + strong password → OTP
- forgot-password.html  Email reset with 12h rate limit after 2 attempts

Removed
- browse.html           Search page eliminated (nav links removed)

Assets
- assets/logo.svg       Brand mark (no white background)
- assets/brand-text.svg SVG wordmark (PesniCom)
- assets/favicon.svg
- assets/icons/*.svg

Security behaviours (demo / localStorage)
- 3 failed transaction PIN attempts → account locked until support
- OTP / forgot-password: after 2 requests → 12-hour cooldown
- Account number masked until Phone + NIN verified
- Email only confirmed at signup; phone/NIN verified in-app

Brand
- Name: PesniCom
- Palette: navy (#0a1628) + blue accent (#1560d4)

IMPORTANT
Static front-end prototype. Cart, cards, balances, PIN and locks live in
localStorage. Connect backend, payments, auth and card issuing before production.
