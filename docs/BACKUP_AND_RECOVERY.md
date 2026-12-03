# EMBER — Backup, Retention & Recovery Plan

## 1. Automated Database Backups

- **Managed Supabase Backups**:
  - **Free / Pro Tier**: Enable daily automated snapshots inside Supabase Dashboard -> **Database -> Backups**.
  - **Point-in-Time Recovery (PITR)** (Pro add-on recommended for multi-month retail ledgers): Allows recovery to any second prior to accidental data mutation.
- **Logical `pg_dump` Weekly Export** (recommended before monthly close):
  ```bash
  pg_dump "$SUPABASE_DB_URL" \
    --schema=public \
    --no-owner \
    --no-privileges \
    -F c \
    -f "ember-backup-$(date +%Y-%m-%d).dump"
  ```

---

## 2. Monthly Accounting & Ledger Archive

1. At the close of each shop month in **Admin -> Monthly Reports**, generate and export:
   - **CSV Detailed Report** (`ember-report-YYYY-MM.csv`)
   - **PDF Branded Summary** (`ember-report-YYYY-MM.pdf`)
2. Lock completed months via **Close & Lock Month** (`monthly_reports` snapshot table) so historical shift, handover, and duty swap balances remain immutable even if staff later rotate or deactivate.
3. Store exported CSV/PDF archives in off-site encrypted cloud storage for payroll compliance.

---

## 3. Private Face Storage & Biometric Privacy Lifecycle

- All check-in selfies and enrollment frames reside solely in the private Supabase Storage bucket **`face-captures`** (zero public URLs; signed URLs expire after `900s–3600s`).
- Retain check-in attendance photos according to store policy (recommended: export monthly attendance logs and run quarterly cleanup for archived photos).
- **Staff Right to Erasure / Departing Employee**:
  - From **Admin -> Staff -> Delete Biometrics**, purging a staff member removes all encrypted 5-angle embeddings (`face_embedding`), `face_scan_attempts`, `biometric_consent_at`, and files under `face-captures/<staff_id>/` while preserving signed attendance timestamps and payroll swap ledgers.

---

## 4. Key Rotation & Incident Recovery

- **`CRON_SECRET`**: Generate a new secret (`openssl rand -hex 32`), update Vercel env, and redeploy.
- **`SUPABASE_SERVICE_ROLE_KEY`**: Rotate via Supabase Project Settings -> API Keys if suspected exposed, then immediately update Vercel Production env and redeploy.
- **`FACE_EMBEDDING_ENCRYPTION_KEY`**: Stored embeddings are wrapped in versioned `AES-256-GCM` envelopes (`alg: "aes-256-gcm"`). Rotating the key requires re-enrolling existing staff 5-angle templates (or running a decryption/re-encryption migration script before swapping keys).
- **Emergency Rollback**: In Vercel -> Deployments, use **Instant Rollback** to revert to the previous verified production build, and restore the database snapshot if schema rollback is needed.
