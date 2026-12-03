# EMBER — Production Deployment Guide (Vercel + Managed Supabase)

## 1. Architecture Overview

- **Frontend & API Runtime**: Next.js App Router deployed on **Vercel** (`regions: ["sin1"]` Singapore for low-latency access from `Asia/Dhaka`).
- **Managed Database, Auth & Storage**: **Supabase** PostgreSQL with Row-Level Security (RLS), Phone OTP Auth, Realtime publications, and private Storage bucket `face-captures`.
- **Shop Operating Calendar**: Strictly `Sat–Thu`, `07:00–22:00 Asia/Dhaka` (`UTC+6`), **Fridays closed**.

---

## 2. Supabase Managed Database Setup

1. Create a Supabase project in the **Singapore (`ap-southeast-1`)** region.
2. In **Authentication -> Providers -> Phone**, enable your SMS OTP provider (Twilio / Vonage / MessageBird / Custom Hook) so staff can sign in with phone OTP.
3. Run migrations **in strict order** via **SQL Editor** (or `supabase db push`):
   1. `supabase/migrations/0001_ember_phase2_schema.sql`
   2. `supabase/migrations/0002_ember_phase2_indexes_and_rls_initplan.sql`
   3. `supabase/migrations/0003_ember_phase3_biometrics_and_settings.sql`
   4. `supabase/migrations/0004_ember_phase4_shift_engine.sql`
   5. `supabase/migrations/0005_ember_phase5_staff_portal.sql`
   6. `supabase/migrations/0006_ember_phase6_swaps.sql`
   7. `supabase/migrations/0007_ember_phase7_admin_panel.sql`
   8. `supabase/migrations/0008_ember_phase8_notifications_and_push.sql`
   9. `supabase/migrations/0009_ember_phase9_monthly_reports.sql`
   10. `supabase/migrations/0010_ember_phase11_privacy_and_audit.sql`
4. Verify `face-captures` exists under **Storage -> Buckets** and is set to **Private** (`public = false`).

---

## 3. Environment Variables Reference

Configure these secrets in **Vercel -> Project Settings -> Environment Variables** (never commit `.env.local`):

| Variable                               | Scope             | Purpose                                                                                                       |
| -------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_NAME`                 | Public            | Brand name (`EMBER`)                                                                                          |
| `NEXT_PUBLIC_APP_URL`                  | Public            | Production URL (`https://your-domain.vercel.app`)                                                             |
| `NEXT_PUBLIC_SHOP_NAME`                | Public            | Store display title                                                                                           |
| `NEXT_PUBLIC_SHOP_TIMEZONE`            | Public            | Must remain `Asia/Dhaka`                                                                                      |
| `NEXT_PUBLIC_ENABLE_SPLASH`            | Public            | Enable animated brand ignition splash (`true`)                                                                |
| `NEXT_PUBLIC_DEFAULT_PERFORMANCE_TIER` | Public            | `auto`, `high`, `balanced`, or `low`                                                                          |
| `NEXT_PUBLIC_SUPABASE_URL`             | Public            | Supabase Project URL                                                                                          |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public            | Supabase publishable (`sb_publishable_...`) key                                                               |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`        | Public            | Supabase anon fallback key                                                                                    |
| `SUPABASE_SERVICE_ROLE_KEY`            | **Server Secret** | Service role key for private storage signing, Auth admin, and shift engine writes                             |
| `FACE_EMBEDDING_ENCRYPTION_KEY`        | **Server Secret** | 32+ byte random string for `AES-256-GCM` encryption of `face_embedding` JSON                                  |
| `FACE_MATCH_THRESHOLD`                 | Server            | Cosine threshold (`0.82` recommended baseline)                                                                |
| `CRON_SECRET`                          | **Server Secret** | Shared bearer secret protecting `/api/notifications/scheduler`, `/api/shifts/auto-close`, `/api/swaps/expire` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`         | Public            | Generated via `npx web-push generate-vapid-keys`                                                              |
| `VAPID_PRIVATE_KEY`                    | **Server Secret** | Matching VAPID private key for Web Push alerts                                                                |
| `VAPID_SUBJECT`                        | Server            | `mailto:owner@yourshop.com`                                                                                   |

---

## 4. Generating Required Production Keys

```bash
# 1. AES-256 face embedding encryption key (64 hex chars)
openssl rand -hex 32

# 2. Cron endpoint secret
openssl rand -hex 32

# 3. Web Push VAPID keys
npx web-push generate-vapid-keys
```

---

## 5. Deploying to Vercel & Cron Automation

1. Import the repository into Vercel and link the `main` branch.
2. Add all environment variables listed above across **Production** and **Preview**.
3. Deploy — Vercel reads `vercel.json`, pinning Serverless Functions to `sin1` and scheduling the three cron routes cleanly:
   - `/api/notifications/scheduler` (`45 0 * * *` -> `06:45 BDT` shift reminder check)
   - `/api/swaps/expire` (`0 1 * * *` -> `07:00 BDT` swap expiration cleanup)
   - `/api/shifts/auto-close` (`5 16 * * *` -> `22:05 BDT` automatic Shift C closing cleanup)
4. **High-Frequency Reminder Scheduling**: Because Vercel Hobby limits each cron path to daily schedules, if you want **5-minute pre-shift reminder accuracy** across Shift A (`07:00`), Shift B (`12:00`), and Shift C (`17:00`), either upgrade to Vercel Pro (`*/5 * * * *`) or point an external scheduler (Cloudflare Workers Cron / cron-job.org) at `POST https://your-domain/api/notifications/scheduler` with header `Authorization: Bearer <CRON_SECRET>`.
