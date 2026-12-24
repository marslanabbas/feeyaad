# FeeYaad

**Fees ka hisaab, notebook ke baghair.** A free monthly fee tracker for tutors, tuition academies,
Quran classes and gyms in Pakistan.

- Each month: who paid, who is due, who is late, with old dues carried forward (payments clear the oldest month first)
- One-tap polite Roman Urdu WhatsApp reminder with the amount, months and your payment details
- Record a payment (cash, JazzCash, Easypaisa, bank) and send a WhatsApp receipt with a receipt number
- Fee changes from a chosen month, students who leave, advance payments, batches, search
- Backup and restore (JSON), CSV export for Excel
- No signup, no server: data stays in the browser on your device. Messages open in your own WhatsApp; nothing is sent automatically.

## Run locally

Serve the folder (for example `node ../../tools/serve.js . 8086`) and open it.

## Tests

```
node --test tests/core.test.js
```
