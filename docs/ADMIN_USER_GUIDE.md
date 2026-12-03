# EMBER — Shop Owner & Admin Quick Guide

Welcome to **EMBER**, your shop's face-recognition attendance, shift handover, and duty-swap ledger command center (`Sat–Thu`, `07:00–22:00 Asia/Dhaka`, Fridays closed).

---

## 1. Daily Shift Structure (Asia/Dhaka)

- **Shift A (Morning)**: `07:00 – 12:00` (5h)
- **Shift B (Afternoon)**: `12:00 – 17:00` (5h)
- **Shift C (Closing)**: `17:00 – 22:00` (5h) — automatically closes at `22:00 BDT` with no outgoing handover approval needed.
- **Fridays**: Strictly closed across check-ins, scheduling, swaps, and alerts.

---

## 2. Onboarding a New Staff Member

1. Open **Admin Panel -> Staff**.
2. Click **Add Staff**, enter Full Name, E.164 Bangladesh mobile number (`+8801...`), role (`Staff`), and an optional 4–6 digit PIN.
3. Ask the staff member to open **Staff Portal -> Profile** (or tap **Check In Live**) and review & accept the **Biometric Privacy Consent** screen.
4. Tap **Enroll Face** next to their name to capture their **5 face angles** (`center`, `left`, `right`, `up`, `down`) under steady front lighting.

---

## 3. Building Weekly & Monthly Schedules

1. Open **Admin Panel -> Schedule**.
2. Use the weekly planner (Saturday through Thursday; Friday is automatically locked) to assign staff to **Shift A, B, and C**.
3. Use **Copy Previous Week** or quick slot editing to maintain continuous coverage without Friday conflicts.

---

## 4. Handling Exceptions (Check-Ins, Handovers & Swaps)

- **Manual Photo Reviews (`Exceptions` / `Overview`)**: If a staff member fails automated liveness/match `3` times (e.g., harsh backlight or injury) and submits a Manual Review selfie, inspect their live check-in photo and **Approve** or **Reject** with notes.
- **Overdue Handovers**: When an incoming staff member checks in on Shift B or C while the outgoing staff member hasn't tapped **Approve Handover** within the timeout window (default `15m`), an overdue alert appears in **Admin**. Use **Admin Override Handover** if an employee forgot to approve on-screen.
- **Force Swap / Emergency Cover**: If someone cannot work and no peer accepted their cover invite before shift start, assign coverage directly via **Swaps -> Force Assign**; EMBER automatically logs balanced `+5h / -5h` swap hours in `duty_ledger`.

---

## 5. Ledger Balancing & Monthly Close

1. Check **Admin -> Ledger** anytime to review running owed/credit minutes across the team and add manual adjustments with an audit reason if needed.
2. Open **Admin -> Monthly Reports** at month-end to inspect per-staff shift totals, late check-ins, overlap debt, and net duty swap hours.
3. Export **CSV** and **PDF** summaries, then click **Close & Lock Month** to seal historical records from edits.

---

## 6. Offboarding & Deleting Biometric Data

When a staff member leaves or asks for facial data removal:

1. Go to **Admin Panel -> Staff**.
2. Click **Delete Biometrics** on their card and confirm deletion. This permanently erases their encrypted face template, scan history, consent record, and private stored selfies while preserving attendance/payroll records.
3. Click **Deactivate** to lock their login access.
